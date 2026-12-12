import importlib
from datetime import timedelta

from django.apps import apps as django_apps
from django.db import DatabaseError, connection, transaction
from django.db.models import ProtectedError
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.banks.services import BankCredentialService
from apps.common.exceptions import InvalidStateTransition
from apps.identity.models import VerifiableCredential
from apps.verification.consent import (
    CONSENT_POLICY_HASH,
    CONSENT_POLICY_VERSION,
    current_policy,
)
from apps.verification.consent_service import ConsentService
from apps.verification.models import ConsentDecision, VerificationRequest, VerificationRequestStatus
from apps.verification.services import VerificationService


class ConsentDecisionModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="consent-user",
            email="consent-user@example.com",
            password="pass",
        )
        self.bank, _ = BankCredentialService.provision_bank(
            name="Consent Bank",
            bank_code="CONSENT",
        )
        self.credential = VerifiableCredential.objects.create(
            user=self.user,
            credential_hash="consent-credential-hash",
            expires_at=timezone.now() + timedelta(days=30),
        )
        self.request = VerificationRequest.objects.create(
            bank=self.bank,
            user=self.user,
            credential=self.credential,
            claim="AGE_OVER_18",
            expires_at=timezone.now() + timedelta(days=7),
        )

    def _decision(self, **overrides):
        data = {
            "verification_request": self.request,
            "user": self.user,
            "bank": self.bank,
            "claim": self.request.claim,
            "decision": ConsentDecision.Decision.APPROVED,
            "decided_at": timezone.now(),
            "policy_version": CONSENT_POLICY_VERSION,
            "policy_hash": CONSENT_POLICY_HASH,
            "source": ConsentDecision.Source.USER_PORTAL,
        }
        data.update(overrides)
        return ConsentDecision.objects.create(**data)

    def test_current_policy_is_stable(self):
        self.assertEqual(current_policy()["version"], CONSENT_POLICY_VERSION)
        self.assertEqual(current_policy()["hash"], CONSENT_POLICY_HASH)
        self.assertEqual(len(CONSENT_POLICY_HASH), 64)

    def test_decision_cannot_be_updated(self):
        decision = self._decision()
        decision.claim = "CHANGED"
        with self.assertRaises(ValueError):
            decision.save()

    def test_decision_cannot_be_deleted(self):
        decision = self._decision()
        with self.assertRaises(ValueError):
            decision.delete()
        self.assertTrue(ConsentDecision.objects.filter(pk=decision.pk).exists())

    def test_user_delete_is_protected(self):
        self._decision()
        with self.assertRaises(ProtectedError) as ctx:
            self.user.delete()
        self.assertTrue(any(isinstance(obj, ConsentDecision) for obj in ctx.exception.protected_objects))

    def test_bank_delete_is_protected(self):
        self._decision()
        with self.assertRaises(ProtectedError) as ctx:
            self.bank.delete()
        self.assertTrue(any(isinstance(obj, ConsentDecision) for obj in ctx.exception.protected_objects))

    def test_queryset_update_is_blocked(self):
        decision = self._decision()
        with self.assertRaises(ValueError):
            ConsentDecision.objects.filter(pk=decision.pk).update(claim="CHANGED")

    def test_queryset_delete_is_blocked(self):
        decision = self._decision()
        with self.assertRaises(ValueError):
            ConsentDecision.objects.filter(pk=decision.pk).delete()

    def test_database_rejects_raw_update(self):
        decision = self._decision()
        with self.assertRaises(DatabaseError):
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute(
                        "UPDATE verification_consentdecision SET claim = 'CHANGED'"
                    )

    def test_database_rejects_raw_delete(self):
        decision = self._decision()
        with self.assertRaises(DatabaseError):
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute(
                        "DELETE FROM verification_consentdecision"
                    )
        self.assertTrue(ConsentDecision.objects.filter(pk=decision.pk).exists())


class ConsentServiceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="consent-service-user",
            email="consent-service-user@example.com",
            password="pass",
        )
        self.bank, _ = BankCredentialService.provision_bank(
            name="Service Bank",
            bank_code="SVBANK",
        )
        self.credential = VerifiableCredential.objects.create(
            user=self.user,
            credential_hash="consent-service-credential-hash",
            expires_at=timezone.now() + timedelta(days=30),
        )
        self.request = VerificationRequest.objects.create(
            bank=self.bank,
            user=self.user,
            credential=self.credential,
            claim="AGE_OVER_18",
            expires_at=timezone.now() + timedelta(days=7),
        )

    def test_approve_request_records_current_decision(self):
        VerificationService.approve_request(self.request)

        decision = ConsentService.latest_decision(self.request)
        self.assertIsNotNone(decision)
        self.assertEqual(decision.decision, ConsentDecision.Decision.APPROVED)
        self.assertEqual(decision.policy_version, CONSENT_POLICY_VERSION)
        self.assertEqual(decision.policy_hash, CONSENT_POLICY_HASH)
        self.request.refresh_from_db()
        self.assertEqual(self.request.status, VerificationRequestStatus.APPROVED)
        self.assertEqual(self.request.user_consented_at, decision.decided_at)

    def test_deny_request_records_denied_decision(self):
        VerificationService.deny_request(self.request)

        decision = ConsentService.latest_decision(self.request)
        self.assertEqual(decision.decision, ConsentDecision.Decision.DENIED)
        self.request.refresh_from_db()
        self.assertEqual(self.request.status, VerificationRequestStatus.DENIED)
        self.assertIsNone(self.request.user_consented_at)

    def test_double_approval_is_rejected_without_duplicate_decision(self):
        VerificationService.approve_request(self.request)

        with self.assertRaises(InvalidStateTransition):
            VerificationService.approve_request(self.request)

        self.assertEqual(
            ConsentDecision.objects.filter(verification_request=self.request).count(),
            1,
        )

    def test_deny_after_approval_is_rejected_without_second_decision(self):
        VerificationService.approve_request(self.request)

        with self.assertRaises(InvalidStateTransition):
            VerificationService.deny_request(self.request)

        self.assertEqual(
            ConsentDecision.objects.filter(verification_request=self.request).count(),
            1,
        )

    def test_decision_after_expiry_is_rejected(self):
        self.request.status = VerificationRequestStatus.APPROVED
        self.request.user_consented_at = timezone.now()
        self.request.save(update_fields=["status", "user_consented_at"])
        ConsentDecision.objects.create(
            verification_request=self.request,
            user=self.user,
            bank=self.bank,
            claim=self.request.claim,
            decision=ConsentDecision.Decision.APPROVED,
            decided_at=self.request.expires_at,
            policy_version=CONSENT_POLICY_VERSION,
            policy_hash=CONSENT_POLICY_HASH,
            source=ConsentDecision.Source.USER_PORTAL,
        )

        self.request.refresh_from_db()
        self.assertIsNone(ConsentService.current_approved_consent(self.request))
        with self.assertRaises(InvalidStateTransition):
            ConsentService.require_current_approved_consent(self.request)

    def test_legacy_decision_does_not_satisfy_current_policy(self):
        ConsentDecision.objects.create(
            verification_request=self.request,
            user=self.user,
            bank=self.bank,
            claim=self.request.claim,
            decision=ConsentDecision.Decision.APPROVED,
            decided_at=timezone.now(),
            policy_version="legacy-pre-ledger",
            policy_hash="",
            source=ConsentDecision.Source.LEGACY_BACKFILL,
        )
        self.request.status = VerificationRequestStatus.APPROVED
        self.request.user_consented_at = timezone.now()
        self.request.save(update_fields=["status", "user_consented_at"])

        with self.assertRaises(InvalidStateTransition):
            ConsentService.require_current_approved_consent(self.request)

    def test_old_policy_decision_is_rejected(self):
        self.request.status = VerificationRequestStatus.APPROVED
        self.request.user_consented_at = timezone.now()
        self.request.save(update_fields=["status", "user_consented_at"])
        ConsentDecision.objects.create(
            verification_request=self.request,
            user=self.user,
            bank=self.bank,
            claim=self.request.claim,
            decision=ConsentDecision.Decision.APPROVED,
            decided_at=timezone.now(),
            policy_version="old-policy",
            policy_hash="",
            source=ConsentDecision.Source.USER_PORTAL,
        )

        with self.assertRaises(InvalidStateTransition):
            ConsentService.require_current_approved_consent(self.request)

    def test_wrong_claim_decision_is_rejected(self):
        self.request.status = VerificationRequestStatus.APPROVED
        self.request.user_consented_at = timezone.now()
        self.request.save(update_fields=["status", "user_consented_at"])
        ConsentDecision.objects.create(
            verification_request=self.request,
            user=self.user,
            bank=self.bank,
            claim="SOMETHING_ELSE",
            decision=ConsentDecision.Decision.APPROVED,
            decided_at=timezone.now(),
            policy_version=CONSENT_POLICY_VERSION,
            policy_hash=CONSENT_POLICY_HASH,
            source=ConsentDecision.Source.USER_PORTAL,
        )

        with self.assertRaises(InvalidStateTransition):
            ConsentService.require_current_approved_consent(self.request)


class ConsentEnforcementTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="enforce-user",
            email="enforce-user@example.com",
            password="pass",
        )
        self.bank, _ = BankCredentialService.provision_bank(
            name="Enforce Bank",
            bank_code="ENFORCE",
        )
        self.credential = VerifiableCredential.objects.create(
            user=self.user,
            credential_hash="enforce-credential-hash",
            expires_at=timezone.now() + timedelta(days=30),
        )
        self.request = VerificationRequest.objects.create(
            bank=self.bank,
            user=self.user,
            credential=self.credential,
            claim="AGE_OVER_18",
            expires_at=timezone.now() + timedelta(days=7),
        )
        self.client = APIClient()

    def _approve_via_api(self):
        self.client.force_authenticate(user=self.user)
        return self.client.post(
            f"/api/verification/{self.request.id}/consent/",
            {"approved": True},
            format="json",
        )

    def test_consent_response_includes_decision_metadata(self):
        response = self._approve_via_api()

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], "approved")
        self.assertIn("consent_decision_id", response.data)
        self.assertEqual(response.data["policy_version"], CONSENT_POLICY_VERSION)
        self.assertIsNotNone(response.data["decided_at"])
        self.assertEqual(
            ConsentDecision.objects.filter(verification_request=self.request).count(),
            1,
        )

    def test_deny_response_records_denied_decision(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            f"/api/verification/{self.request.id}/consent/",
            {"approved": False},
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], "denied")
        decision = ConsentDecision.objects.get(verification_request=self.request)
        self.assertEqual(decision.decision, ConsentDecision.Decision.DENIED)

    def test_double_consent_does_not_duplicate_rows(self):
        self.assertEqual(self._approve_via_api().status_code, 200)
        response = self._approve_via_api()

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            ConsentDecision.objects.filter(verification_request=self.request).count(),
            1,
        )

    def test_request_detail_exposes_consent_summary(self):
        self._approve_via_api()
        response = self.client.get(f"/api/verification/requests/{self.request.id}/")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["consent"]["decision"], "APPROVED")
        self.assertEqual(response.data["consent"]["policy_version"], CONSENT_POLICY_VERSION)

    def test_approved_request_without_decision_is_rejected_for_proof_generation(self):
        self.request.status = VerificationRequestStatus.APPROVED
        self.request.user_consented_at = timezone.now()
        self.request.save(update_fields=["status", "user_consented_at"])

        self.client.force_authenticate(user=self.user)
        response = self.client.post(f"/api/verification/{self.request.id}/prove/")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data["error"],
            "An explicit user consent record is required.",
        )

    def test_verification_without_any_decision_is_rejected(self):
        self.request.status = VerificationRequestStatus.APPROVED
        self.request.user_consented_at = timezone.now()
        self.request.save(update_fields=["status", "user_consented_at"])

        with self.assertRaises(InvalidStateTransition):
            VerificationService.verify_request(self.request, proof={}, public_signals={})

    def test_legacy_decision_is_rejected_for_verification(self):
        ConsentDecision.objects.create(
            verification_request=self.request,
            user=self.user,
            bank=self.bank,
            claim=self.request.claim,
            decision=ConsentDecision.Decision.APPROVED,
            decided_at=timezone.now(),
            policy_version="legacy-pre-ledger",
            policy_hash="",
            source=ConsentDecision.Source.LEGACY_BACKFILL,
        )
        self.request.status = VerificationRequestStatus.APPROVED
        self.request.user_consented_at = timezone.now()
        self.request.save(update_fields=["status", "user_consented_at"])

        with self.assertRaises(InvalidStateTransition):
            VerificationService.verify_request(self.request, proof={}, public_signals={})


class ConsentBackfillTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="backfill-user",
            email="backfill-user@example.com",
            password="pass",
        )
        self.bank, _ = BankCredentialService.provision_bank(
            name="Backfill Bank",
            bank_code="BACKFILL",
        )
        self.credential = VerifiableCredential.objects.create(
            user=self.user,
            credential_hash="backfill-credential-hash",
            expires_at=timezone.now() + timedelta(days=30),
        )

    def _request(self, *, status, consented_at):
        return VerificationRequest.objects.create(
            bank=self.bank,
            user=self.user,
            credential=self.credential,
            claim="AGE_OVER_18",
            status=status,
            user_consented_at=consented_at,
            expires_at=timezone.now() + timedelta(days=7),
        )

    def test_backfill_records_legacy_decision_for_approved_requests(self):
        consented_at = timezone.now() - timedelta(days=1)
        request = self._request(
            status=VerificationRequestStatus.APPROVED,
            consented_at=consented_at,
        )
        migration = importlib.import_module(
            "apps.verification.migrations.0006_backfill_consent_decisions"
        )

        migration.backfill_consent_decisions(django_apps, None)

        decision = ConsentDecision.objects.get(verification_request=request)
        self.assertEqual(decision.decision, ConsentDecision.Decision.APPROVED)
        self.assertEqual(decision.source, ConsentDecision.Source.LEGACY_BACKFILL)
        self.assertEqual(decision.policy_version, "legacy-pre-ledger")
        self.assertEqual(decision.policy_hash, "")
        self.assertEqual(decision.decided_at, consented_at)

    def test_backfill_skips_requests_without_consent_timestamp(self):
        request = self._request(
            status=VerificationRequestStatus.PENDING,
            consented_at=None,
        )
        migration = importlib.import_module(
            "apps.verification.migrations.0006_backfill_consent_decisions"
        )

        migration.backfill_consent_decisions(django_apps, None)

        self.assertFalse(
            ConsentDecision.objects.filter(verification_request=request).exists()
        )

    def test_backfill_is_idempotent(self):
        request = self._request(
            status=VerificationRequestStatus.APPROVED,
            consented_at=timezone.now() - timedelta(days=1),
        )
        migration = importlib.import_module(
            "apps.verification.migrations.0006_backfill_consent_decisions"
        )

        migration.backfill_consent_decisions(django_apps, None)
        migration.backfill_consent_decisions(django_apps, None)

        self.assertEqual(
            ConsentDecision.objects.filter(verification_request=request).count(),
            1,
        )

    def test_backfill_records_verified_request(self):
        request = self._request(
            status=VerificationRequestStatus.VERIFIED,
            consented_at=timezone.now() - timedelta(days=1),
        )
        migration = importlib.import_module(
            "apps.verification.migrations.0006_backfill_consent_decisions"
        )

        migration.backfill_consent_decisions(django_apps, None)

        decision = ConsentDecision.objects.get(verification_request=request)
        self.assertEqual(decision.source, ConsentDecision.Source.LEGACY_BACKFILL)
        self.assertEqual(decision.policy_version, "legacy-pre-ledger")
