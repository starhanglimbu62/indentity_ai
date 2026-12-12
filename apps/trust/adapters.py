import hashlib
import json

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


def canonical_json(payload):
    return json.dumps(payload, sort_keys=True, separators=(",", ":"))


def sha256_hex(value):
    if isinstance(value, str):
        value = value.encode("utf-8")
    return hashlib.sha256(value).hexdigest()


def calculate_anchor_hash(candidate):
    created_at = candidate["created_at"]
    if hasattr(created_at, "isoformat"):
        created_at = created_at.isoformat()
    value = (
        f'{candidate["sequence"]}|{candidate["event_type"]}|'
        f'{candidate["credential_hash"]}|{candidate["payload_hash"]}|'
        f'{candidate["previous_hash"]}|{created_at}'
    )
    return sha256_hex(value)


class BaseLedgerAdapter:
    name = None

    def publish(self, candidate: dict) -> str:
        raise NotImplementedError

    def verify(self, record) -> bool:
        raise NotImplementedError


class LocalHashChainAdapter(BaseLedgerAdapter):
    name = "local"

    def publish(self, candidate: dict) -> str:
        if calculate_anchor_hash(candidate) != candidate.get("anchor_hash"):
            raise ValueError("Candidate anchor hash is invalid.")
        return f'local:{candidate["anchor_hash"]}'

    def verify(self, record) -> bool:
        if not isinstance(record.payload, dict):
            return False
        candidate = {
            "sequence": record.sequence,
            "event_type": record.event_type,
            "credential_hash": record.credential_hash,
            "payload_hash": record.payload_hash,
            "previous_hash": record.previous_hash,
            "created_at": record.created_at,
            "anchor_hash": record.anchor_hash,
        }
        expected_payload_hash = sha256_hex(canonical_json(record.payload))
        return (
            record.payload_hash == expected_payload_hash
            and calculate_anchor_hash(candidate) == record.anchor_hash
            and record.chain_reference == f"local:{record.anchor_hash}"
            and str(record.payload.get("credential_id")) == str(record.credential_id)
            and record.payload.get("credential_hash") == record.credential_hash
            and record.payload.get("event_type") == record.event_type
            and record.payload.get("source") == record.source
            and record.payload.get("reason_code") == record.reason_code
        )


def get_adapter() -> BaseLedgerAdapter:
    adapter_name = getattr(settings, "TRUST_LEDGER_ADAPTER", "local")
    if adapter_name == LocalHashChainAdapter.name:
        return LocalHashChainAdapter()
    raise ImproperlyConfigured(
        f"Unknown TRUST_LEDGER_ADAPTER: {adapter_name!r}"
    )
