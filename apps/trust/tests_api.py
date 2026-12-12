import hashlib
import uuid

from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.identity.models import VerifiableCredential
from apps.trust.models import TrustAnchorEventType
from apps.trust.services import BlockchainService


class TrustReadAPITests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="trust-api-user",
            email="trust-api-user@example.com",
            password="test-password",
        )
        self.credential = VerifiableCredential.objects.create(
            user=self.user,
            credential_hash=hashlib.sha256(str(uuid.uuid4()).encode()).hexdigest(),
        )
        self.anchor = BlockchainService.anchor_credential(
            self.credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )
        self.client = APIClient()

    def test_anchor_lookup_requires_authentication(self):
        response = self.client.get(
            f"/api/trust/anchors/{self.credential.credential_hash}/"
        )

        self.assertIn(response.status_code, (401, 403))

    def test_anchor_lookup_returns_not_found_for_unknown_hash(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.get(f"/api/trust/anchors/{'f' * 64}/")

        self.assertEqual(response.status_code, 404)

    def test_anchor_lookup_returns_latest_summary_shape(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.get(
            f"/api/trust/anchors/{self.credential.credential_hash}/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            set(response.data),
            {
                "credential_hash",
                "status",
                "sequence",
                "anchor_hash",
                "chain_reference",
                "event_type",
                "anchored_at",
                "valid",
            },
        )
        self.assertEqual(response.data["credential_hash"], self.credential.credential_hash)
        self.assertEqual(response.data["status"], "ISSUED")
        self.assertEqual(response.data["sequence"], self.anchor.sequence)
        self.assertEqual(response.data["anchor_hash"], self.anchor.anchor_hash)
        self.assertEqual(response.data["event_type"], TrustAnchorEventType.CREDENTIAL_ISSUED)
        self.assertTrue(response.data["valid"])

    def test_chain_status_is_staff_only(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.get("/api/trust/chain/status/")

        self.assertEqual(response.status_code, 403)

    def test_staff_can_read_chain_status(self):
        staff_user = User.objects.create_user(
            username="trust-api-staff",
            email="trust-api-staff@example.com",
            password="test-password",
            is_staff=True,
        )
        self.client.force_authenticate(user=staff_user)

        response = self.client.get("/api/trust/chain/status/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            set(response.data),
            {"valid", "length", "latest_hash", "errors"},
        )
        self.assertTrue(response.data["valid"])
        self.assertEqual(response.data["length"], 1)
