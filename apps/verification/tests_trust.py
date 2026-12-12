from datetime import date, datetime, time, timezone as datetime_timezone
import hashlib
import uuid
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.banks.models import Bank
from apps.banks.services import hash_api_key
from apps.common.exceptions import InvalidStateTransition
from apps.identity.models import IdentityDocument, VerificationStatus, VerifiableCredential
from apps.identity.services.commitment import credential_commitment
from apps.identity.services.credential import CredentialService
from apps.trust.models import AnchorRecord, TrustAnchorEventType
from apps.trust.services import BlockchainService
from apps.verification.consent_service import ConsentService
from apps.verification.models import (
    ConsentDecision,
    VerificationRequest,
    VerificationRequestStatus,
)
from apps.verification.services import VerificationService


class VerificationTrustAnchorTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="verification-trust-user",
            email="verification-trust-user@example.com",
            password="test-password",
        )
        self.bank_api_key = "verification-trust-bank-key"
        self.bank = Bank.objects.create(
            name="Verification Trust Bank",
            bank_code="TRUST",
            api_key_hash=hash_api_key(self.bank_api_key),
        )
        self.document = IdentityDocument.objects.create(
            user=self.user,
            status=VerificationStatus.VERIFIED,
            extracted_dob=date(1990, 1, 15),
        )
        self.credential = VerifiableCredential.objects.create(
            user=self.user,
            source_document=self.document,
            credential_hash=hashlib.sha256(str(uuid.uuid4()).encode()).hexdigest(),
        )
        self.request = VerificationRequest.objects.create(
            bank=self.bank,
            user=self.user,
            credential=self.credential,
            claim="AGE_OVER_18",
            status=VerificationRequestStatus.APPROVED,
            challenge="trust-test-challenge",
            challenge_expires_at=timezone.now() + timezone.timedelta(minutes=5),
            user_consented_at=timezone.now(),
        )
        ConsentService.record_decision(
            verification_request=self.request,
            decision=ConsentDecision.Decision.APPROVED,
        )
        self.client = APIClient()
        self.client.credentials(HTTP_X_BANK_API_KEY=self.bank_api_key)

    def valid_public_signals(self):
        dob_ts = int(
            datetime.combine(
                self.document.extracted_dob,
                time.min,
                tzinfo=datetime_timezone.utc,
            ).timestamp()
        )
        return {
            "current_ts": int(timezone.now().timestamp()),
            "verification_request_id": str(self.request.id),
            "claim_id": "1",
            "challenge": self.request.challenge,
            "credential_commitment": credential_commitment(
                self.credential.credential_hash,
                dob_ts,
            ),
        }

    def verify_through_api(self):
        with patch(
            "apps.identity.services.zk_verifier.Verifier.verify_age_proof",
            return_value=True,
        ):
            return self.client.post(
                f"/api/verification/{self.request.id}/verify/",
                {
                    "proof": {"proof": "test-proof"},
                    "publicSignals": self.valid_public_signals(),
                },
                format="json",
            )

    def test_verified_response_includes_valid_anchor_summary(self):
        BlockchainService.anchor_credential(
            self.credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )

        response = self.verify_through_api()

        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["verified"])
        self.assertEqual(response.data["anchor"]["credential_hash"], self.credential.credential_hash)
        self.assertTrue(response.data["anchor"]["valid"])

    def test_legacy_credential_verifies_with_null_anchor(self):
        response = self.verify_through_api()

        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["verified"])
        self.assertIsNone(response.data["anchor"])

    def test_tampered_anchor_fails_closed_without_verifying_request(self):
        anchor = BlockchainService.anchor_credential(
            self.credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )
        tampered_anchor = AnchorRecord(
            **{
                field.attname: getattr(anchor, field.attname)
                for field in AnchorRecord._meta.concrete_fields
            }
        )
        tampered_anchor.anchor_hash = "f" * 64

        with (
            patch.object(
                BlockchainService,
                "anchor_for_credential",
                return_value=tampered_anchor,
            ),
            patch(
                "apps.identity.services.zk_verifier.Verifier.verify_age_proof",
                return_value=True,
            ),
        ):
            with self.assertRaisesMessage(
                InvalidStateTransition,
                "Credential trust anchor is invalid.",
            ):
                VerificationService.verify_request(
                    self.request,
                    proof={"proof": "test-proof"},
                    public_signals=self.valid_public_signals(),
                )

        self.request.refresh_from_db()
        self.assertEqual(self.request.status, VerificationRequestStatus.APPROVED)

    def test_revoked_anchor_fails_closed_even_when_credential_row_is_active(self):
        BlockchainService.anchor_credential(
            self.credential,
            TrustAnchorEventType.CREDENTIAL_ISSUED,
        )
        BlockchainService.anchor_credential(
            self.credential,
            TrustAnchorEventType.CREDENTIAL_REVOKED,
            reason_code="OTHER",
        )

        with (
            patch(
                "apps.identity.services.zk_verifier.Verifier.verify_age_proof",
                return_value=True,
            ),
            self.assertRaisesMessage(
                InvalidStateTransition,
                "Credential trust anchor is invalid.",
            ),
        ):
            VerificationService.verify_request(
                self.request,
                proof={"proof": "test-proof"},
                public_signals=self.valid_public_signals(),
            )

        self.request.refresh_from_db()
        self.assertEqual(self.request.status, VerificationRequestStatus.APPROVED)

    def test_revocation_during_proof_verification_prevents_success(self):
        def revoke_during_verification(*args, **kwargs):
            CredentialService.revoke_credential(
                self.credential,
                reason_code="OTHER",
            )
            return True

        with patch(
            "apps.identity.services.zk_verifier.Verifier.verify_age_proof",
            side_effect=revoke_during_verification,
        ):
            with self.assertRaisesMessage(
                InvalidStateTransition,
                "Credential trust anchor is invalid.",
            ):
                VerificationService.verify_request(
                    self.request,
                    proof={"proof": "test-proof"},
                    public_signals=self.valid_public_signals(),
                )

        self.request.refresh_from_db()
        self.assertEqual(self.request.status, VerificationRequestStatus.APPROVED)
