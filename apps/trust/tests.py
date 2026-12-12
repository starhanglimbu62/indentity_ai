import hashlib
import json
import uuid
from unittest.mock import patch

from django.contrib import admin
from django.core.exceptions import ImproperlyConfigured
from django.db import DatabaseError, IntegrityError, connection
from django.test import TestCase, override_settings

from .admin import AnchorRecordAdmin, LedgerHeadAdmin
from .adapters import LocalHashChainAdapter, get_adapter
from .models import AnchorRecord, LedgerHead, TrustAnchorEventType, TrustAnchorSource
from .services import BlockchainService
from apps.accounts.models import User
from apps.identity.models import CredentialStatus, VerifiableCredential


class TrustModelTests(TestCase):
    def create_anchor(self, **overrides):
        values = {
            "sequence": 1,
            "event_type": TrustAnchorEventType.CREDENTIAL_ISSUED,
            "source": TrustAnchorSource.LIVE,
            "credential_id": uuid.uuid4(),
            "credential_hash": "a" * 64,
            "payload": {"event_type": TrustAnchorEventType.CREDENTIAL_ISSUED},
            "payload_hash": "b" * 64,
            "previous_hash": "0" * 64,
            "anchor_hash": "c" * 64,
            "chain_reference": "local:" + "c" * 64,
        }
        values.update(overrides)
        return AnchorRecord.objects.create(**values)

    def test_ledger_head_is_limited_to_the_singleton_id(self):
        head = LedgerHead.objects.create(pk=1)

        self.assertEqual(LedgerHead.objects.count(), 1)
        self.assertEqual(head.pk, 1)
        with self.assertRaises(IntegrityError):
            LedgerHead.objects.create(pk=2)

    def test_anchor_cannot_be_saved_again_or_deleted(self):
        anchor = self.create_anchor()

        with self.assertRaisesRegex(ValueError, "immutable"):
            anchor.save()
        with self.assertRaisesRegex(ValueError, "immutable"):
            anchor.delete()

    def test_anchor_queryset_mutations_are_blocked(self):
        anchor = self.create_anchor()

        with self.assertRaisesRegex(ValueError, "immutable"):
            AnchorRecord.objects.filter(pk=anchor.pk).update(reason_code="OTHER")
        with self.assertRaisesRegex(ValueError, "immutable"):
            AnchorRecord.objects.filter(pk=anchor.pk).delete()
        with self.assertRaisesRegex(ValueError, "immutable"):
            AnchorRecord.objects.bulk_update([anchor], ["reason_code"])

    def test_raw_sql_update_is_blocked_by_database_trigger(self):
        anchor = self.create_anchor()

        with self.assertRaises(DatabaseError):
            with connection.cursor() as cursor:
                cursor.execute(
                    "UPDATE trust_anchorrecord SET reason_code = %s WHERE id = %s",
                    ["OTHER", anchor.pk.hex],
                )

    def test_raw_sql_delete_is_blocked_by_database_trigger(self):
        anchor = self.create_anchor()

        with self.assertRaises(DatabaseError):
            with connection.cursor() as cursor:
                cursor.execute(
                    "DELETE FROM trust_anchorrecord WHERE id = %s",
                    [anchor.pk.hex],
                )

    def test_credential_lifecycle_event_is_unique_per_credential(self):
        credential_id = uuid.uuid4()
        self.create_anchor(credential_id=credential_id)

        with self.assertRaises(IntegrityError):
            self.create_anchor(sequence=2, credential_id=credential_id)

    def test_admin_is_read_only_for_both_ledger_models(self):
        site = admin.site
        anchor_admin = AnchorRecordAdmin(AnchorRecord, site)
        head_admin = LedgerHeadAdmin(LedgerHead, site)

        for model_admin in (anchor_admin, head_admin):
            self.assertFalse(model_admin.has_add_permission(None))
            self.assertFalse(model_admin.has_change_permission(None))
            self.assertFalse(model_admin.has_delete_permission(None))

        self.assertIn(AnchorRecord, site._registry)
        self.assertIn(LedgerHead, site._registry)


class TrustServiceTests(TestCase):
    def create_credential(self, *, status=CredentialStatus.ACTIVE):
        user = User.objects.create_user(
            username=f"trust-user-{uuid.uuid4()}",
            password="test-password",
        )
        return VerifiableCredential.objects.create(
            user=user,
            credential_hash=hashlib.sha256(str(uuid.uuid4()).encode()).hexdigest(),
            issuer="Identity Platform",
            status=status,
            is_active=status == CredentialStatus.ACTIVE,
        )

    def test_local_adapter_publishes_only_a_valid_candidate(self):
        candidate = {
            "sequence": 1,
            "event_type": TrustAnchorEventType.CREDENTIAL_ISSUED,
            "credential_hash": "a" * 64,
            "payload_hash": "b" * 64,
            "previous_hash": "0" * 64,
            "created_at": "2026-12-12T00:00:00+00:00",
        }
        anchor_hash = hashlib.sha256(
            (
                "1|CREDENTIAL_ISSUED|"
                + "a" * 64
                + "|"
                + "b" * 64
                + "|"
                + "0" * 64
                + "|2026-12-12T00:00:00+00:00"
            ).encode("utf-8")
        ).hexdigest()
        candidate["anchor_hash"] = anchor_hash
        adapter = LocalHashChainAdapter()

        self.assertEqual(adapter.publish(candidate), f"local:{anchor_hash}")
        candidate["anchor_hash"] = "f" * 64
        with self.assertRaises(ValueError):
            adapter.publish(candidate)

    def test_get_adapter_defaults_to_local_and_rejects_unknown_names(self):
        with override_settings(TRUST_LEDGER_ADAPTER="local"):
            self.assertIsInstance(get_adapter(), LocalHashChainAdapter)

        with override_settings(TRUST_LEDGER_ADAPTER="missing"):
            with self.assertRaises(ImproperlyConfigured):
                get_adapter()

    def test_anchor_uses_canonical_payload_and_links_to_ledger_head(self):
        credential = self.create_credential()

        anchor = BlockchainService.anchor_credential(
            credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )

        expected_payload = {
            "credential_id": str(credential.id),
            "credential_hash": credential.credential_hash,
            "event_type": TrustAnchorEventType.CREDENTIAL_ISSUED,
            "source": TrustAnchorSource.LIVE,
            "issuer": credential.issuer,
            "issued_at": credential.issued_at.isoformat(),
            "expires_at": None,
            "status": CredentialStatus.ACTIVE,
            "reason_code": "",
        }
        payload_bytes = json.dumps(
            expected_payload,
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
        expected_payload_hash = hashlib.sha256(payload_bytes).hexdigest()
        expected_anchor_hash = hashlib.sha256(
            (
                f"1|{TrustAnchorEventType.CREDENTIAL_ISSUED}|"
                f"{credential.credential_hash}|{expected_payload_hash}|"
                f"{'0' * 64}|{anchor.created_at.isoformat()}"
            ).encode("utf-8")
        ).hexdigest()

        self.assertEqual(anchor.payload, expected_payload)
        self.assertEqual(anchor.payload_hash, expected_payload_hash)
        self.assertEqual(anchor.anchor_hash, expected_anchor_hash)
        self.assertEqual(anchor.chain_reference, f"local:{expected_anchor_hash}")
        self.assertEqual(anchor.sequence, 1)
        self.assertEqual(anchor.previous_hash, "0" * 64)
        head = LedgerHead.objects.get(pk=1)
        self.assertEqual((head.latest_sequence, head.latest_hash), (1, anchor.anchor_hash))

    def test_anchor_retry_recovers_from_sqlite_sequence_collision(self):
        credential = self.create_credential()
        original_create = AnchorRecord.objects.create
        attempts = 0

        def fail_once_then_create(*args, **kwargs):
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                raise IntegrityError(
                    "UNIQUE constraint failed: trust_anchorrecord.sequence"
                )
            return original_create(*args, **kwargs)

        with patch(
            "apps.trust.services.AnchorRecord.objects.create",
            side_effect=fail_once_then_create,
        ) as create:
            anchor = BlockchainService.anchor_credential(
                credential,
                TrustAnchorEventType.CREDENTIAL_ISSUED,
            )

        self.assertEqual(create.call_count, 2)
        self.assertEqual(anchor.sequence, 1)
        self.assertEqual(AnchorRecord.objects.count(), 1)

    def test_duplicate_lifecycle_event_is_rejected_without_advancing_head(self):
        credential = self.create_credential()
        BlockchainService.anchor_credential(
            credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )
        previous_head = LedgerHead.objects.get(pk=1)

        with self.assertRaises(IntegrityError):
            BlockchainService.anchor_credential(
                credential,
                TrustAnchorEventType.CREDENTIAL_ISSUED,
            )

        head = LedgerHead.objects.get(pk=1)
        self.assertEqual(head.latest_sequence, previous_head.latest_sequence)
        self.assertEqual(head.latest_hash, previous_head.latest_hash)
        self.assertEqual(AnchorRecord.objects.count(), 1)

    def test_status_uses_revocation_event_and_unknown_credentials(self):
        credential = self.create_credential()
        self.assertEqual(
            BlockchainService.credential_status(credential.credential_hash),
            "UNKNOWN",
        )
        BlockchainService.anchor_credential(
            credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )
        self.assertEqual(
            BlockchainService.credential_status(credential.credential_hash),
            "ISSUED",
        )
        BlockchainService.anchor_credential(
            credential,
            TrustAnchorEventType.CREDENTIAL_REVOKED,
            reason_code="OTHER",
        )
        self.assertEqual(
            BlockchainService.credential_status(credential.credential_hash),
            "REVOKED",
        )

    def test_chain_verification_accepts_valid_chain_and_detects_tampering(self):
        credential = self.create_credential()
        anchor = BlockchainService.anchor_credential(
            credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )
        self.assertTrue(BlockchainService.verify_chain()["valid"])
        self.assertTrue(BlockchainService.verify_anchor(anchor))

        tampered = AnchorRecord(
            **{
                field.attname: getattr(anchor, field.attname)
                for field in AnchorRecord._meta.concrete_fields
            }
        )
        tampered.payload = {**anchor.payload, "issuer": "tampered"}
        self.assertFalse(BlockchainService.verify_anchor(tampered))

    def test_chain_verification_reports_corrupt_persisted_payload(self):
        credential = self.create_credential()
        anchor = BlockchainService.anchor_credential(
            credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )
        corrupt = AnchorRecord(
            **{
                field.attname: getattr(anchor, field.attname)
                for field in AnchorRecord._meta.concrete_fields
            }
        )
        corrupt.payload = {**anchor.payload, "issuer": "tampered"}

        with patch("apps.trust.services.AnchorRecord.objects.all") as all_records:
            all_records.return_value.order_by.return_value = [corrupt]
            result = BlockchainService.verify_chain()

        self.assertFalse(result["valid"])
        self.assertTrue(result["errors"])

    def test_anchor_lookup_and_summary_report_latest_event_and_validity(self):
        credential = self.create_credential()
        issued = BlockchainService.anchor_credential(
            credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )
        revoked = BlockchainService.anchor_credential(
            credential,
            TrustAnchorEventType.CREDENTIAL_REVOKED,
            reason_code="OTHER",
        )

        self.assertEqual(
            BlockchainService.anchor_for_credential(credential.credential_hash),
            revoked,
        )
        self.assertIsNone(BlockchainService.anchor_for_credential("missing"))
        self.assertEqual(
            BlockchainService.anchor_summary(credential.credential_hash),
            {
                "credential_hash": credential.credential_hash,
                "status": "REVOKED",
                "sequence": revoked.sequence,
                "anchor_hash": revoked.anchor_hash,
                "chain_reference": revoked.chain_reference,
                "event_type": TrustAnchorEventType.CREDENTIAL_REVOKED,
                "anchored_at": revoked.created_at.isoformat(),
                "valid": True,
            },
        )
        self.assertEqual(issued.sequence + 1, revoked.sequence)
