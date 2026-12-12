import hashlib
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.audit.services import AuditService
from apps.common.exceptions import InvalidStateTransition
from apps.identity.models import VerifiableCredential
from apps.trust.models import AnchorRecord, TrustAnchorEventType
from apps.trust.services import BlockchainService, REVOCATION_REASON_CODES


class CredentialService:
    @staticmethod
    def list_for_user(user):
        return VerifiableCredential.objects.filter(user=user).order_by("-issued_at")

    @staticmethod
    def create_credential(
        user,
        nid: str,
        source_document=None,
    ) -> VerifiableCredential:
        if source_document is not None and source_document.user_id != user.pk:
            raise ValueError("Source document does not belong to the credential owner.")

        payload = f"{user.id}:{nid}:{timezone.now().isoformat()}"
        credential_hash = hashlib.sha256(payload.encode("utf-8")).hexdigest()

        with transaction.atomic():
            credential = VerifiableCredential.objects.create(
                user=user,
                source_document=source_document,
                credential_hash=credential_hash,
                issuer="Identity Platform",
                expires_at=timezone.now() + timedelta(days=365),
            )
            anchor = BlockchainService.anchor_credential(
                credential,
                TrustAnchorEventType.CREDENTIAL_ISSUED,
            )
            credential.blockchain_reference = anchor.chain_reference
            credential.save(update_fields=["blockchain_reference"])
            AuditService.record_event(
                user=user,
                event_type="CREDENTIAL_ANCHORED",
                entity_type="credential",
                entity_id=credential.id,
                metadata={
                    "anchor_hash": anchor.anchor_hash,
                    "sequence": anchor.sequence,
                    "event_type": anchor.event_type,
                },
            )

        return credential

    @staticmethod
    def revoke_credential(credential, *, reason_code="") -> VerifiableCredential:
        with transaction.atomic():
            locked_credential = VerifiableCredential.objects.select_for_update().get(
                pk=credential.pk
            )
            if (
                locked_credential.status != "ACTIVE"
                or not locked_credential.is_active
            ):
                raise InvalidStateTransition(
                    "Only active credentials can be revoked."
                )

            reason_code = reason_code or "OTHER"
            if reason_code not in REVOCATION_REASON_CODES:
                raise ValueError("Invalid revocation reason code.")

            issued_anchor = AnchorRecord.objects.filter(
                credential_id=locked_credential.pk,
                event_type=TrustAnchorEventType.CREDENTIAL_ISSUED,
            ).first()
            if issued_anchor is None:
                issued_anchor = BlockchainService.anchor_credential(
                    locked_credential,
                    TrustAnchorEventType.CREDENTIAL_ISSUED,
                )
                AuditService.record_event(
                    user=locked_credential.user,
                    event_type="CREDENTIAL_ANCHORED",
                    entity_type="credential",
                    entity_id=locked_credential.id,
                    metadata={
                        "anchor_hash": issued_anchor.anchor_hash,
                        "sequence": issued_anchor.sequence,
                        "event_type": issued_anchor.event_type,
                    },
                )

            locked_credential.status = "REVOKED"
            locked_credential.is_active = False
            locked_credential.save(update_fields=["status", "is_active"])

            anchor = BlockchainService.anchor_credential(
                locked_credential,
                TrustAnchorEventType.CREDENTIAL_REVOKED,
                reason_code=reason_code,
            )
            locked_credential.blockchain_reference = anchor.chain_reference
            locked_credential.save(update_fields=["blockchain_reference"])
            AuditService.record_event(
                user=locked_credential.user,
                event_type="CREDENTIAL_REVOKED",
                entity_type="credential",
                entity_id=locked_credential.id,
                metadata={
                    "anchor_hash": anchor.anchor_hash,
                    "sequence": anchor.sequence,
                    "event_type": anchor.event_type,
                },
            )

        return locked_credential
