from datetime import timedelta

from django.db import DatabaseError, connection, transaction
from django.db.models import ProtectedError
from django.test import TestCase
from django.utils import timezone

from apps.accounts.models import User
from apps.banks.services import BankCredentialService
from apps.identity.models import VerifiableCredential
from apps.verification.consent import (
    CONSENT_POLICY_HASH,
    CONSENT_POLICY_VERSION,
    current_policy,
)
from apps.verification.models import ConsentDecision, VerificationRequest, VerificationRequestStatus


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
