from datetime import date, datetime, timedelta, timezone as datetime_timezone
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.banks.models import Bank
from apps.banks.services import hash_api_key
from apps.identity.models import (
    IdentityDocument,
    VerificationStatus,
    VerifiableCredential,
)
from apps.identity.services.commitment import credential_commitment, credential_secret
from apps.identity.services.zk_prover import Prover
from apps.identity.services.zk_verifier import Verifier
from apps.verification.models import VerificationRequestStatus


AGE_THRESHOLD_SECONDS = 567648000


class ZKPIntegrationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="proof-user",
            email="proof-user@example.com",
            password="pass",
        )
        self.bank = Bank.objects.create(
            name="Proof Test Bank",
            bank_code="PROOF",
            api_key_hash=hash_api_key("proof-test-api-key"),
        )
        self.credential = VerifiableCredential.objects.create(
            user=self.user,
            credential_hash="proof-credential-hash",
            expires_at=timezone.now() + timedelta(days=30),
        )
        self.client = APIClient()

    def create_request(self):
        self.client.credentials(HTTP_X_BANK_API_KEY="proof-test-api-key")
        response = self.client.post(
            "/api/verification/request/",
            {
                "bank_code": self.bank.bank_code,
                "account_reference": str(self.user.account_reference),
                "claim": "AGE_OVER_18",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        request_id = response.data["id"]

        challenge_response = self.client.post(
            f"/api/verification/{request_id}/challenge/"
        )
        self.assertEqual(challenge_response.status_code, 200)
        return request_id, challenge_response.data["challenge"]

    @staticmethod
    def _dob_ts(dob):
        return int(
            datetime.combine(
                dob,
                datetime.min.time(),
                tzinfo=datetime_timezone.utc,
            ).timestamp()
        )

    def generate_age_proof(self, request_id, challenge, *, dob_ts=None, credential=None):
        current_ts = int(timezone.now().timestamp())
        credential = credential or self.credential
        if dob_ts is None:
            source_document = self.credential.source_document
            if source_document is None or source_document.extracted_dob is None:
                raise AssertionError("A verified source document is required.")
            dob_ts = self._dob_ts(source_document.extracted_dob)

        return Prover.generate_age_proof(
            credential_secret=credential_secret(credential.credential_hash),
            dob_ts=dob_ts,
            verification_request_id=str(request_id),
            challenge=challenge,
            current_ts=current_ts,
        )

    def approve_request(self, request_id):
        self.client.credentials()
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            f"/api/verification/{request_id}/consent/",
            {"approved": True},
            format="json",
        )
        self.assertEqual(response.status_code, 200)

    def attach_verified_source_document(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            status=VerificationStatus.VERIFIED,
            extracted_dob=date(1990, 1, 15),
        )
        self.credential.source_document = document
        self.credential.save(update_fields=["source_document"])
        return document

    def submit_proof(self, request_id, proof):
        self.client.force_authenticate(user=None)
        self.client.credentials(HTTP_X_BANK_API_KEY="proof-test-api-key")
        return self.client.post(
            f"/api/verification/{request_id}/verify/",
            {
                "proof": proof["proof"],
                "publicSignals": proof["publicSignals"],
            },
            format="json",
        )

    def test_prover_exposes_credential_commitment(self):
        self.attach_verified_source_document()
        request_id, challenge = self.create_request()

        proof = self.generate_age_proof(request_id, challenge)

        self.assertEqual(len(proof["publicSignals"]), 5)
        self.assertEqual(
            str(proof["publicSignals"][4]),
            str(
                credential_commitment(
                    self.credential.credential_hash,
                    self._dob_ts(self.credential.source_document.extracted_dob),
                )
            ),
        )

    def test_valid_age_proof_is_cryptographically_verified(self):
        self.attach_verified_source_document()
        request_id, challenge = self.create_request()
        self.approve_request(request_id)
        proof = self.generate_age_proof(request_id, challenge)

        response = self.submit_proof(request_id, proof)

        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["verified"])
        self.assertIsNotNone(response.data["timestamp"])

    def test_wrong_challenge_is_rejected_before_proof_verification(self):
        self.attach_verified_source_document()
        request_id, challenge = self.create_request()
        self.approve_request(request_id)
        proof = self.generate_age_proof(request_id, challenge)
        proof["publicSignals"][3] = "wrong-challenge"

        response = self.submit_proof(request_id, proof)

        self.assertEqual(response.status_code, 400)

    def test_verification_without_consent_is_rejected(self):
        self.attach_verified_source_document()
        request_id, challenge = self.create_request()
        proof = self.generate_age_proof(request_id, challenge)

        response = self.submit_proof(request_id, proof)

        self.assertEqual(response.status_code, 400)

    def test_changed_request_signal_is_rejected(self):
        self.attach_verified_source_document()
        request_id, challenge = self.create_request()
        self.approve_request(request_id)
        proof = self.generate_age_proof(request_id, challenge)
        proof["publicSignals"][1] = "1"

        response = self.submit_proof(request_id, proof)

        self.assertEqual(response.status_code, 400)

    def test_verifier_failure_does_not_use_precomputed_success(self):
        with patch(
            "apps.identity.services.zk_verifier._call_node_verifier",
            side_effect=FileNotFoundError("verifier unavailable"),
        ):
            with self.assertRaises(FileNotFoundError):
                Verifier.verify_age_proof("test-request", {}, [])

    def test_request_transitions_only_after_successful_proof(self):
        self.attach_verified_source_document()
        request_id, challenge = self.create_request()
        self.approve_request(request_id)
        proof = self.generate_age_proof(request_id, challenge)
        self.submit_proof(request_id, proof)

        from apps.verification.models import VerificationRequest

        verification_request = VerificationRequest.objects.get(pk=request_id)
        self.assertEqual(
            verification_request.status,
            VerificationRequestStatus.VERIFIED,
        )
        self.assertIsNone(verification_request.challenge)

    def test_holder_can_generate_and_verify_proof_after_consent(self):
        self.attach_verified_source_document()
        request_id, _ = self.create_request()
        self.approve_request(request_id)

        self.client.credentials()
        self.client.force_authenticate(user=self.user)
        response = self.client.post(f"/api/verification/{request_id}/prove/")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["verified"])
        self.assertEqual(
            set(response.data),
            {"verified", "claim", "timestamp", "verification_id"},
        )

        self.client.force_authenticate(user=None)
        self.client.credentials(HTTP_X_BANK_API_KEY="proof-test-api-key")
        bank_response = self.client.get(
            f"/api/verification/bank-requests/{request_id}/"
        )
        self.assertEqual(bank_response.status_code, 200, bank_response.data)
        self.assertEqual(bank_response.data["status"], "VERIFIED")
        self.assertNotIn("user", bank_response.data)
        self.assertNotIn("credential", bank_response.data)

    def test_holder_cannot_generate_proof_without_consent(self):
        self.attach_verified_source_document()
        request_id, _ = self.create_request()

        self.client.credentials()
        self.client.force_authenticate(user=self.user)
        response = self.client.post(f"/api/verification/{request_id}/prove/")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["error"], "User consent is required before proof generation.")

    def test_holder_proof_generation_fails_without_verified_source_dob(self):
        request_id, _ = self.create_request()
        self.approve_request(request_id)

        self.client.credentials()
        self.client.force_authenticate(user=self.user)
        response = self.client.post(f"/api/verification/{request_id}/prove/")

        self.assertEqual(response.status_code, 400)
        self.assertIn("verified source document", response.data["error"])

    def test_proof_with_different_dob_is_rejected(self):
        self.attach_verified_source_document()
        request_id, challenge = self.create_request()
        self.approve_request(request_id)
        proof = self.generate_age_proof(
            request_id,
            challenge,
            dob_ts=self._dob_ts(date(1991, 1, 15)),
        )

        response = self.submit_proof(request_id, proof)

        self.assertEqual(response.status_code, 400)
        self.assertIn("not bound", response.data["error"].lower())

    def test_proof_from_another_credential_is_rejected(self):
        self.attach_verified_source_document()
        other_credential = VerifiableCredential.objects.create(
            user=self.user,
            credential_hash="other-proof-credential-hash",
            expires_at=timezone.now() + timedelta(days=30),
        )
        # Keep the request bound to self.credential; the request selects the
        # newest active credential by issued_at.
        VerifiableCredential.objects.filter(pk=other_credential.pk).update(
            issued_at=timezone.now() - timedelta(days=1)
        )
        request_id, challenge = self.create_request()
        self.approve_request(request_id)
        proof = self.generate_age_proof(
            request_id,
            challenge,
            credential=other_credential,
        )

        response = self.submit_proof(request_id, proof)

        self.assertEqual(response.status_code, 400)
        self.assertIn("not bound", response.data["error"].lower())

    def test_proof_with_manipulated_commitment_is_rejected(self):
        self.attach_verified_source_document()
        request_id, challenge = self.create_request()
        self.approve_request(request_id)
        proof = self.generate_age_proof(request_id, challenge)
        proof["publicSignals"][4] = "0"

        response = self.submit_proof(request_id, proof)

        self.assertEqual(response.status_code, 400)
        self.assertIn("not bound", response.data["error"].lower())

    def test_bank_verification_requires_verified_source_document(self):
        request_id, challenge = self.create_request()
        self.approve_request(request_id)
        proof = self.generate_age_proof(
            request_id,
            challenge,
            dob_ts=int(timezone.now().timestamp()) - AGE_THRESHOLD_SECONDS - 1000,
        )

        response = self.submit_proof(request_id, proof)

        self.assertEqual(response.status_code, 400)
        self.assertIn("verified source document", response.data["error"])
