import hashlib
import uuid

from django.core.exceptions import ImproperlyConfigured
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.audit.models import AuditEvent
from apps.common.exceptions import InvalidStateTransition
from apps.identity.models import CredentialStatus, VerifiableCredential
from apps.identity.services.credential import CredentialService
from apps.trust.models import AnchorRecord, TrustAnchorEventType


class CredentialTrustLifecycleTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="trust-lifecycle-user",
            email="trust-lifecycle@example.com",
            password="test-password",
        )

    def create_credential(self, *, status=CredentialStatus.ACTIVE, is_active=True):
        return VerifiableCredential.objects.create(
            user=self.user,
            credential_hash=hashlib.sha256(str(uuid.uuid4()).encode()).hexdigest(),
            issuer="Identity Platform",
            status=status,
            is_active=is_active,
        )

    def test_issuance_creates_issued_anchor_and_sets_blockchain_reference(self):
        credential = CredentialService.create_credential(self.user, "1234567890")

        anchors = AnchorRecord.objects.filter(credential_id=credential.id)
        self.assertEqual(anchors.count(), 1)
        anchor = anchors.get()
        self.assertEqual(anchor.event_type, TrustAnchorEventType.CREDENTIAL_ISSUED)
        self.assertEqual(credential.blockchain_reference, anchor.chain_reference)

    def test_issuance_rolls_back_when_anchor_creation_fails(self):
        with override_settings(TRUST_LEDGER_ADAPTER="not-configured"):
            with self.assertRaises(ImproperlyConfigured):
                CredentialService.create_credential(self.user, "1234567890")

        self.assertFalse(VerifiableCredential.objects.filter(user=self.user).exists())
        self.assertEqual(AnchorRecord.objects.count(), 0)

    def test_revocation_updates_lifecycle_and_orders_issuance_before_revocation(self):
        credential = self.create_credential()

        revoked = CredentialService.revoke_credential(
            credential,
            reason_code="LOST_DEVICE",
        )

        self.assertEqual(revoked.status, CredentialStatus.REVOKED)
        self.assertFalse(revoked.is_active)
        anchor = AnchorRecord.objects.get(
            credential_id=credential.id,
            event_type=TrustAnchorEventType.CREDENTIAL_REVOKED,
        )
        self.assertEqual(anchor.reason_code, "LOST_DEVICE")
        self.assertEqual(revoked.blockchain_reference, anchor.chain_reference)
        with self.assertRaises(InvalidStateTransition):
            CredentialService.revoke_credential(credential, reason_code="LOST_DEVICE")
        anchors = AnchorRecord.objects.filter(
            credential_id=credential.id
        ).order_by("sequence")
        self.assertEqual(anchors.count(), 2)
        self.assertEqual(
            [item.event_type for item in anchors],
            [
                TrustAnchorEventType.CREDENTIAL_ISSUED,
                TrustAnchorEventType.CREDENTIAL_REVOKED,
            ],
        )

    def test_revocation_rejects_non_active_credentials_without_anchor(self):
        credential = self.create_credential(
            status=CredentialStatus.EXPIRED,
            is_active=False,
        )

        with self.assertRaises(InvalidStateTransition):
            CredentialService.revoke_credential(credential, reason_code="OTHER")

        credential.refresh_from_db()
        self.assertEqual(credential.status, CredentialStatus.EXPIRED)
        self.assertFalse(credential.is_active)
        self.assertFalse(AnchorRecord.objects.filter(credential_id=credential.id).exists())

    def test_invalid_revocation_reason_does_not_change_credential_or_anchor(self):
        credential = self.create_credential()

        with self.assertRaises(ValueError):
            CredentialService.revoke_credential(
                credential,
                reason_code="FREE_TEXT_WITH_PII",
            )

        credential.refresh_from_db()
        self.assertEqual(credential.status, CredentialStatus.ACTIVE)
        self.assertTrue(credential.is_active)
        self.assertFalse(AnchorRecord.objects.filter(credential_id=credential.id).exists())

    def test_revocation_rolls_back_when_anchor_creation_fails(self):
        credential = self.create_credential()

        with override_settings(TRUST_LEDGER_ADAPTER="not-configured"):
            with self.assertRaises(ImproperlyConfigured):
                CredentialService.revoke_credential(credential, reason_code="OTHER")

        credential.refresh_from_db()
        self.assertEqual(credential.status, CredentialStatus.ACTIVE)
        self.assertTrue(credential.is_active)
        self.assertFalse(AnchorRecord.objects.filter(credential_id=credential.id).exists())

    def test_staff_can_revoke_credential(self):
        credential = self.create_credential()
        staff_user = User.objects.create_user(
            username="trust-staff",
            email="trust-staff@example.com",
            password="test-password",
            is_staff=True,
        )
        client = APIClient()
        client.force_authenticate(user=staff_user)

        response = client.post(
            f"/api/identity/credentials/{credential.id}/revoke/",
            {"reason_code": "USER_REQUEST"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        credential.refresh_from_db()
        self.assertEqual(credential.status, CredentialStatus.REVOKED)
        self.assertEqual(
            AnchorRecord.objects.filter(
                credential_id=credential.id,
                event_type=TrustAnchorEventType.CREDENTIAL_REVOKED,
            ).count(),
            1,
        )

    def test_non_staff_cannot_revoke_credential(self):
        credential = self.create_credential()
        client = APIClient()
        client.force_authenticate(user=self.user)

        response = client.post(
            f"/api/identity/credentials/{credential.id}/revoke/",
            {"reason_code": "USER_REQUEST"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)
        credential.refresh_from_db()
        self.assertEqual(credential.status, CredentialStatus.ACTIVE)
        self.assertFalse(AnchorRecord.objects.filter(credential_id=credential.id).exists())

    def test_revoke_endpoint_rejects_invalid_reason(self):
        credential = self.create_credential()
        staff_user = User.objects.create_user(
            username="trust-staff-invalid-reason",
            email="trust-staff-invalid@example.com",
            password="test-password",
            is_staff=True,
        )
        client = APIClient()
        client.force_authenticate(user=staff_user)

        response = client.post(
            f"/api/identity/credentials/{credential.id}/revoke/",
            {"reason_code": "UNRECOGNIZED"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        credential.refresh_from_db()
        self.assertEqual(credential.status, CredentialStatus.ACTIVE)
        self.assertFalse(AnchorRecord.objects.filter(credential_id=credential.id).exists())

    def test_lifecycle_audit_metadata_is_allowlisted(self):
        issued = CredentialService.create_credential(self.user, "1234567890")
        revoked = CredentialService.revoke_credential(issued, reason_code="OTHER")

        events = AuditEvent.objects.filter(
            entity_id=revoked.id,
            event_type__in=["CREDENTIAL_ANCHORED", "CREDENTIAL_REVOKED"],
        )
        self.assertEqual(events.count(), 2)
        for event in events:
            self.assertEqual(
                set(event.metadata),
                {"anchor_hash", "sequence", "event_type"},
            )
            self.assertNotIn("credential_hash", event.metadata)
            self.assertNotIn("1234567890", str(event.metadata))
