import hashlib
import io
import uuid
from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from apps.accounts.models import User
from apps.identity.models import CredentialStatus, VerifiableCredential

from .models import AnchorRecord, TrustAnchorEventType, TrustAnchorSource
from .services import BlockchainService


class LegacyCredentialBackfillTests(TestCase):
    def create_credential(self, *, status=CredentialStatus.ACTIVE):
        user = User.objects.create_user(
            username=f"backfill-user-{uuid.uuid4()}",
            password="test-password",
        )
        return VerifiableCredential.objects.create(
            user=user,
            credential_hash=hashlib.sha256(str(uuid.uuid4()).encode()).hexdigest(),
            issuer="Identity Platform",
            status=status,
            is_active=status == CredentialStatus.ACTIVE,
        )

    def run_backfill(self):
        call_command("anchor_legacy_credentials", stdout=io.StringIO())

    def test_active_credential_gets_only_a_backfill_issued_anchor(self):
        credential = self.create_credential()

        self.run_backfill()

        anchors = AnchorRecord.objects.filter(credential_id=credential.pk)
        self.assertEqual(anchors.count(), 1)
        anchor = anchors.get()
        self.assertEqual(anchor.event_type, TrustAnchorEventType.CREDENTIAL_ISSUED)
        self.assertEqual(anchor.source, TrustAnchorSource.BACKFILL)
        credential.refresh_from_db()
        self.assertEqual(credential.blockchain_reference, anchor.chain_reference)

    def test_revoked_credential_gets_issued_then_other_backfill_revocation(self):
        credential = self.create_credential(status=CredentialStatus.REVOKED)

        self.run_backfill()

        anchors = list(AnchorRecord.objects.filter(credential_id=credential.pk))
        self.assertEqual(
            [anchor.event_type for anchor in anchors],
            [
                TrustAnchorEventType.CREDENTIAL_ISSUED,
                TrustAnchorEventType.CREDENTIAL_REVOKED,
            ],
        )
        self.assertTrue(
            all(anchor.source == TrustAnchorSource.BACKFILL for anchor in anchors)
        )
        self.assertEqual(anchors[1].reason_code, "OTHER")
        credential.refresh_from_db()
        self.assertEqual(
            credential.blockchain_reference,
            anchors[1].chain_reference,
        )

    def test_expired_credential_gets_only_an_issued_anchor(self):
        credential = self.create_credential(status=CredentialStatus.EXPIRED)

        self.run_backfill()

        anchors = AnchorRecord.objects.filter(credential_id=credential.pk)
        self.assertEqual(anchors.count(), 1)
        self.assertEqual(anchors.get().event_type, TrustAnchorEventType.CREDENTIAL_ISSUED)
        credential.refresh_from_db()
        self.assertEqual(
            credential.blockchain_reference,
            anchors.get().chain_reference,
        )

    def test_credential_with_an_existing_issued_anchor_is_skipped(self):
        credential = self.create_credential(status=CredentialStatus.REVOKED)
        existing = BlockchainService.anchor_credential(
            credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )

        self.run_backfill()

        self.assertEqual(
            list(
                AnchorRecord.objects.filter(credential_id=credential.pk).values_list(
                    "event_type", flat=True
                )
            ),
            [
                TrustAnchorEventType.CREDENTIAL_ISSUED,
                TrustAnchorEventType.CREDENTIAL_REVOKED,
            ],
        )
        self.assertEqual(
            AnchorRecord.objects.filter(
                credential_id=credential.pk,
                pk=existing.pk,
            ).count(),
            1,
        )

    def test_revocation_before_backfill_does_not_append_late_issued_anchor(self):
        credential = self.create_credential(status=CredentialStatus.REVOKED)
        revocation = BlockchainService.anchor_credential(
            credential,
            TrustAnchorEventType.CREDENTIAL_REVOKED,
            reason_code="OTHER",
        )

        self.run_backfill()

        self.assertFalse(
            AnchorRecord.objects.filter(
                credential_id=credential.pk,
                event_type=TrustAnchorEventType.CREDENTIAL_ISSUED,
            ).exists()
        )
        self.assertEqual(
            AnchorRecord.objects.filter(
                credential_id=credential.pk,
                event_type=TrustAnchorEventType.CREDENTIAL_REVOKED,
            ).get().pk,
            revocation.pk,
        )

    def test_rerunning_backfill_does_not_append_duplicate_anchors(self):
        credential = self.create_credential(status=CredentialStatus.REVOKED)

        self.run_backfill()
        original_ids = list(
            AnchorRecord.objects.filter(credential_id=credential.pk).values_list(
                "pk", flat=True
            )
        )
        self.run_backfill()

        self.assertEqual(
            list(
                AnchorRecord.objects.filter(credential_id=credential.pk).values_list(
                    "pk", flat=True
                )
            ),
            original_ids,
        )

    def test_failure_returns_nonzero_and_rolls_back_partial_credential_backfill(self):
        credential = self.create_credential(status=CredentialStatus.REVOKED)
        anchor_credential = BlockchainService.anchor_credential

        def fail_on_revocation(*args, **kwargs):
            if args[1] == TrustAnchorEventType.CREDENTIAL_REVOKED:
                raise RuntimeError("ledger unavailable")
            return anchor_credential(*args, **kwargs)

        with patch(
            "apps.trust.services.BlockchainService.anchor_credential",
            side_effect=fail_on_revocation,
        ):
            with self.assertRaises(CommandError):
                self.run_backfill()

        self.assertFalse(
            AnchorRecord.objects.filter(credential_id=credential.pk).exists()
        )
