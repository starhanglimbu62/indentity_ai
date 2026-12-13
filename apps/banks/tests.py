from django.test import TestCase
from django.test import Client
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.banks.models import Bank
from apps.banks.services import BankCredentialService, hash_api_key
from apps.identity.models import VerifiableCredential
from apps.verification.models import Notification, VerificationRequest
from apps.verification.services import VerificationService


class BankAuthAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_superuser(
            username="admin",
            email="admin@example.com",
            password="StrongPassword123!",
        )

    def test_bank_registration_is_privileged_and_key_is_only_returned_once(self):
        response = self.client.post(
            "/api/banks/register/",
            {
                "name": "Untrusted Bank",
                "email": "untrusted@example.com",
                "password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 401)

        self.client.force_authenticate(user=self.admin)
        response = self.client.post(
            "/api/banks/register/",
            {
                "name": "Alpha Bank",
                "email": "bank@example.com",
                "password": "BankPassword123!",
                "webhook_url": "https://example.com/webhook",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        api_key = response.data["api_key"]
        self.assertTrue(api_key)
        self.assertNotIn("bank_code", response.data)
        self.assertNotIn("password", response.data)

        bank = Bank.objects.get(pk=response.data["id"])
        self.assertEqual(bank.api_key_hash, hash_api_key(api_key))
        self.assertNotEqual(bank.api_key_hash, api_key)
        self.assertTrue(bank.bank_code)

        operator = User.objects.get(email="bank@example.com")
        self.assertEqual(operator.bank, bank)
        self.assertTrue(operator.check_password("BankPassword123!"))
        self.assertNotEqual(operator.password, "BankPassword123!")

        login_response = self.client.post(
            "/api/banks/login/",
            {"email": "BANK@example.com", "password": "BankPassword123!"},
            format="json",
        )

        self.assertEqual(login_response.status_code, 200)
        self.assertEqual(
            set(login_response.data),
            {"id", "name", "access", "refresh"},
        )
        self.assertEqual(login_response.data["id"], str(bank.id))
        self.assertEqual(login_response.data["name"], "Alpha Bank")
        self.assertNotIn("api_key", login_response.data)
        self.assertNotIn("bank_code", login_response.data)

        self.client.force_authenticate(user=None)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {login_response.data['access']}"
        )
        jwt_info_response = self.client.get("/api/banks/info/")
        self.assertEqual(jwt_info_response.status_code, 200)
        self.assertEqual(jwt_info_response.data["id"], str(bank.id))

        bad_password_response = self.client.post(
            "/api/banks/login/",
            {"email": "bank@example.com", "password": "WrongPassword123!"},
            format="json",
        )
        self.assertEqual(bad_password_response.status_code, 401)

        self.client.credentials()
        self.client.force_authenticate(user=None)
        info_response = self.client.get(
            "/api/banks/info/",
            HTTP_X_BANK_API_KEY=api_key,
        )
        self.assertEqual(info_response.status_code, 200)
        self.assertNotIn("api_key", info_response.data)

    def test_bank_provisioning_rejects_an_existing_email(self):
        User.objects.create_user(
            username="existing-customer",
            email="duplicate@example.com",
            password="StrongPassword123!",
        )
        self.client.force_authenticate(user=self.admin)

        response = self.client.post(
            "/api/banks/register/",
            {
                "name": "Duplicate Bank",
                "email": "DUPLICATE@example.com",
                "password": "BankPassword123!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Bank.objects.count(), 0)

    def test_bank_login_rejects_unlinked_and_inactive_accounts(self):
        unlinked_user = User.objects.create_user(
            username="ordinary-user",
            email="ordinary@example.com",
            password="StrongPassword123!",
        )
        unlinked_response = self.client.post(
            "/api/banks/login/",
            {"email": unlinked_user.email, "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(unlinked_response.status_code, 401)

        bank, _ = BankCredentialService.provision_bank(
            name="Inactive Bank",
            bank_code="INACTIVE",
        )
        operator = User.objects.create_user(
            username="inactive-operator",
            email="inactive-operator@example.com",
            password="StrongPassword123!",
            bank=bank,
        )
        operator.is_active = False
        operator.save(update_fields=["is_active"])

        inactive_operator_response = self.client.post(
            "/api/banks/login/",
            {"email": operator.email, "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(inactive_operator_response.status_code, 401)

        operator.is_active = True
        operator.save(update_fields=["is_active"])
        bank.is_active = False
        bank.save(update_fields=["is_active"])

        inactive_bank_response = self.client.post(
            "/api/banks/login/",
            {"email": operator.email, "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(inactive_bank_response.status_code, 401)

    def test_provisioned_bank_key_can_create_a_verification_request(self):
        user_with_credential = User.objects.create_user(
            username="verification-user",
            email="verification-user@example.com",
            password="StrongPassword123!",
        )
        user_without_credential = User.objects.create_user(
            username="no-credential",
            email="no-credential@example.com",
            password="StrongPassword123!",
        )
        VerifiableCredential.objects.create(
            user=user_with_credential,
            credential_hash="provisioned-bank-verification-credential",
        )

        self.client.force_authenticate(user=self.admin)
        provision_response = self.client.post(
            "/api/banks/register/",
            {
                "name": "Dummy Bank",
                "email": "dummy-bank@example.com",
                "password": "BankPassword123!",
            },
            format="json",
        )
        self.assertEqual(provision_response.status_code, 201)
        bank = Bank.objects.get(pk=provision_response.data["id"])
        api_key = provision_response.data["api_key"]

        self.client.force_authenticate(user=None)
        payload = {
            "account_reference": str(user_with_credential.account_reference),
            "claim": "AGE_OVER_18",
        }

        self.client.credentials(HTTP_X_BANK_API_KEY="invalid-api-key")
        unauthorized_response = self.client.post(
            "/api/verification/request/",
            payload,
            format="json",
        )
        self.assertEqual(unauthorized_response.status_code, 401)

        self.client.credentials(HTTP_X_BANK_API_KEY=api_key)
        mismatched_bank_response = self.client.post(
            "/api/verification/request/",
            {**payload, "bank_code": "OTHER"},
            format="json",
        )
        self.assertEqual(mismatched_bank_response.status_code, 403)

        missing_credential_response = self.client.post(
            "/api/verification/request/",
            {**payload, "account_reference": str(user_without_credential.account_reference)},
            format="json",
        )
        self.assertEqual(missing_credential_response.status_code, 404)

        response = self.client.post(
            "/api/verification/request/",
            payload,
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.data)
        verification_request = VerificationRequest.objects.get(pk=response.data["id"])
        self.assertEqual(verification_request.bank, bank)

    def test_bank_jwt_can_create_notify_and_only_list_its_requests(self):
        customer = User.objects.create_user(
            username="bank-jwt-customer",
            email="bank-jwt-customer@example.com",
            password="StrongPassword123!",
        )
        credential = VerifiableCredential.objects.create(
            user=customer,
            credential_hash="bank-jwt-customer-credential",
        )

        self.client.force_authenticate(user=self.admin)
        provision_response = self.client.post(
            "/api/banks/register/",
            {
                "name": "JWT Bank",
                "email": "jwt-bank@example.com",
                "password": "BankPassword123!",
            },
            format="json",
        )
        self.assertEqual(provision_response.status_code, 201)
        bank = Bank.objects.get(pk=provision_response.data["id"])

        login_response = self.client.post(
            "/api/banks/login/",
            {"email": "jwt-bank@example.com", "password": "BankPassword123!"},
            format="json",
        )
        self.assertEqual(login_response.status_code, 200)
        self.client.force_authenticate(user=None)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {login_response.data['access']}"
        )

        request_response = self.client.post(
            "/api/verification/request/",
            {"account_reference": str(customer.account_reference), "claim": "AGE_OVER_18"},
            format="json",
        )
        self.assertEqual(request_response.status_code, 201, request_response.data)
        verification_request = VerificationRequest.objects.get(
            pk=request_response.data["id"]
        )
        self.assertEqual(verification_request.bank, bank)
        self.assertTrue(
            Notification.objects.filter(
                user=customer,
                verification_request=verification_request,
            ).exists()
        )

        other_bank, _ = BankCredentialService.provision_bank(
            name="Other Bank",
            bank_code="OTHER",
        )
        other_request = VerificationService.create_request(
            bank=other_bank,
            user=customer,
            credential=credential,
            claim="AGE_OVER_18",
        )

        list_response = self.client.get("/api/verification/bank-requests/")
        self.assertEqual(list_response.status_code, 200)
        self.assertEqual(
            [item["id"] for item in list_response.data],
            [str(verification_request.id)],
        )
        other_detail_response = self.client.get(
            f"/api/verification/bank-requests/{other_request.id}/"
        )
        self.assertEqual(other_detail_response.status_code, 404)

    def test_bank_api_key_header_is_allowed_by_browser_cors_preflight(self):
        response = Client().options(
            "/api/verification/bank-requests/",
            HTTP_ORIGIN="http://127.0.0.1:3000",
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS="x-bank-api-key",
        )

        self.assertEqual(response.status_code, 200)
        allowed_headers = response["access-control-allow-headers"].lower()
        self.assertIn("x-bank-api-key", allowed_headers)
