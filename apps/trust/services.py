from django.db import IntegrityError, connections, transaction
from django.utils import timezone

from .adapters import (
    calculate_anchor_hash,
    canonical_json,
    get_adapter,
    sha256_hex,
)
from .models import AnchorRecord, LedgerHead, TrustAnchorEventType, TrustAnchorSource


ZERO_HASH = "0" * 64
REVOCATION_REASON_CODES = frozenset(
    {"USER_REQUEST", "LOST_DEVICE", "FRAUD", "ISSUER_ERROR", "OTHER"}
)
MAX_SQLITE_SEQUENCE_ATTEMPTS = 3


class BlockchainService:
    @staticmethod
    def anchor_credential(
        credential,
        event_type,
        *,
        reason_code="",
        source=TrustAnchorSource.LIVE,
    ):
        if event_type not in TrustAnchorEventType.values:
            raise ValueError(f"Unsupported trust anchor event type: {event_type!r}")
        if source not in TrustAnchorSource.values:
            raise ValueError(f"Unsupported trust anchor source: {source!r}")
        if event_type == TrustAnchorEventType.CREDENTIAL_REVOKED:
            if reason_code not in REVOCATION_REASON_CODES:
                raise ValueError("A valid revocation reason code is required.")
        elif reason_code:
            raise ValueError("Issued anchors cannot have a revocation reason code.")

        adapter = get_adapter()
        database = AnchorRecord.objects.db
        attempts = (
            MAX_SQLITE_SEQUENCE_ATTEMPTS
            if connections[database].vendor == "sqlite"
            else 1
        )
        for attempt in range(attempts):
            try:
                with transaction.atomic():
                    LedgerHead.objects.get_or_create(pk=1)
                    head = LedgerHead.objects.select_for_update().get(pk=1)
                    created_at = timezone.now()
                    sequence = head.latest_sequence + 1
                    payload = {
                        "credential_id": str(credential.id),
                        "credential_hash": credential.credential_hash,
                        "event_type": event_type,
                        "source": source,
                        "issuer": credential.issuer,
                        "issued_at": credential.issued_at.isoformat(),
                        "expires_at": (
                            credential.expires_at.isoformat()
                            if credential.expires_at
                            else None
                        ),
                        "status": credential.status,
                        "reason_code": reason_code,
                    }
                    payload_hash = sha256_hex(canonical_json(payload))
                    candidate = {
                        "sequence": sequence,
                        "event_type": event_type,
                        "source": source,
                        "credential_id": credential.id,
                        "credential_hash": credential.credential_hash,
                        "payload": payload,
                        "payload_hash": payload_hash,
                        "previous_hash": head.latest_hash,
                        "created_at": created_at,
                        "reason_code": reason_code,
                    }
                    candidate["anchor_hash"] = calculate_anchor_hash(candidate)
                    candidate["chain_reference"] = adapter.publish(candidate)
                    record = AnchorRecord.objects.create(**candidate)
                    head.latest_sequence = sequence
                    head.latest_hash = record.anchor_hash
                    head.save(update_fields=["latest_sequence", "latest_hash", "updated_at"])
                    return record
            except IntegrityError as error:
                if _is_credential_event_collision(error):
                    raise ValueError(
                        "This credential event is already anchored."
                    ) from error
                if (
                    attempt + 1 == attempts
                    or not _is_sequence_collision(error)
                ):
                    raise

    @staticmethod
    def anchor_for_credential(credential_hash):
        return (
            AnchorRecord.objects.filter(credential_hash=credential_hash)
            .order_by("-sequence")
            .first()
        )

    @staticmethod
    def credential_status(credential_hash):
        anchors = AnchorRecord.objects.filter(credential_hash=credential_hash)
        if anchors.filter(event_type=TrustAnchorEventType.CREDENTIAL_REVOKED).exists():
            return "REVOKED"
        if anchors.filter(event_type=TrustAnchorEventType.CREDENTIAL_ISSUED).exists():
            return "ISSUED"
        return "UNKNOWN"

    @staticmethod
    def verify_chain():
        records = list(AnchorRecord.objects.all().order_by("sequence"))
        errors = []
        previous_hash = ZERO_HASH
        for expected_sequence, record in enumerate(records, start=1):
            if record.sequence != expected_sequence:
                errors.append(
                    f"Sequence mismatch at position {expected_sequence}: "
                    f"found {record.sequence}."
                )
                break
            if record.previous_hash != previous_hash:
                errors.append(f"Previous hash mismatch at sequence {record.sequence}.")
                break
            if not BlockchainService.verify_anchor(record):
                errors.append(f"Anchor verification failed at sequence {record.sequence}.")
                break
            previous_hash = record.anchor_hash

        latest_sequence = records[-1].sequence if records else 0
        latest_hash = records[-1].anchor_hash if records else ZERO_HASH
        head = LedgerHead.objects.filter(pk=1).first()
        head_sequence = head.latest_sequence if head else 0
        head_hash = head.latest_hash if head else ZERO_HASH
        if not errors and (head_sequence != latest_sequence or head_hash != latest_hash):
            errors.append("Ledger head does not match the latest anchor.")

        return {
            "valid": not errors,
            "length": len(records),
            "latest_hash": latest_hash,
            "errors": errors,
        }

    @staticmethod
    def verify_anchor(record):
        return get_adapter().verify(record)

    @staticmethod
    def anchor_summary(credential_hash):
        record = BlockchainService.anchor_for_credential(credential_hash)
        if record is None:
            return None
        return {
            "credential_hash": record.credential_hash,
            "status": BlockchainService.credential_status(credential_hash),
            "sequence": record.sequence,
            "anchor_hash": record.anchor_hash,
            "chain_reference": record.chain_reference,
            "event_type": record.event_type,
            "anchored_at": record.created_at.isoformat(),
            "valid": BlockchainService.verify_anchor(record),
        }


def _is_sequence_collision(error):
    message = str(error).lower()
    return (
        "trust_anchorrecord.sequence" in message
        or "trust_anchorrecord_sequence" in message
        or "anchorrecord_sequence" in message
    )


def _is_credential_event_collision(error):
    message = str(error).lower()
    return "trust_anchor_credential_event_unique" in message or (
        "trust_anchorrecord.credential_id" in message
        and "trust_anchorrecord.event_type" in message
    )
