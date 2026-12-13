# Trust Anchor Ledger (Blockchain Layer) Design

**Status:** Approved
**Date:** 2026-12-12
**Scope:** Phase 6 credential anchoring and revocation for IdentityAI.

## Intent

Credentials currently live only in the application database. A bank can verify a
proof, but it has no independent way to confirm that the credential existed when
it was issued or that it has not since been revoked. The database row is mutable
and controlled by the same operator that issues credentials.

This design adds a tamper-evident, append-only trust-anchor ledger for credential
lifecycle events. The first implementation is a local SHA-256 hash chain stored
in PostgreSQL/SQLite. It sits behind a `BlockchainService` adapter boundary so a
permissioned chain (Hyperledger Fabric) or an EVM contract can replace the storage
adapter later without changing callers. No personal data goes on the ledger.

The chosen approach is option 1 from the 2026-12-12 discussion: a local
tamper-evident ledger with a replaceable chain adapter. The Solidity/Hardhat and
Hyperledger Fabric options were rejected for this milestone because neither can
be run or tested on the current machine, and both would block credential work on
infrastructure that does not exist yet.

## Goals

- Record credential issuance and revocation as append-only, hash-linked anchors.
- Make `BlockchainService` the only entry point for anchoring and chain checks.
- Anchor inside the same transaction as the credential state change; if
  anchoring fails, the credential change fails.
- Detect tampering by recomputing sequence numbers, previous hashes, payload
  hashes, and anchor hashes.
- Expose a read-only anchor summary and a staff-only chain-integrity endpoint.
- Include the credential's anchor reference in the bank verification result.
- Keep all personal data off the ledger: only opaque hashes and identifiers.
- Test the whole layer without Docker, a chain node, or network access.

## Non-goals

- No public blockchain, token, gas, consensus, or smart contract in this
  iteration.
- No NID, name, date of birth, address, document image, or raw credential data
  in the ledger.
- No Hyperledger Fabric network, MSP identities, or multi-bank channels.
- No anchoring of zero-knowledge proofs; only credential lifecycle events.
- No replacement for `AuditEvent`; the ledger is not an audit log.
- No automatic anchoring of credentials that predate the ledger.

## Anti-goals

- A "blockchain" that is mutable or has no verification path.
- Blocking all identity work on Docker or a chain vendor.
- Treating an unanchored credential as trusted without saying so.
- Hiding adapter failures behind a successful credential issuance.
- Using the existing `VerifiableCredential.blockchain_reference` field as a free
  text placeholder instead of a verifiable reference.

## Constraints

- SQLite is the development database; PostgreSQL is the production target.
- This machine has Node 24 but no Docker, Fabric, Hardhat, Anvil, or GPU.
- Existing append-only pattern: `ConsentDecision` uses model guards, queryset
  guards, and SQLite/PostgreSQL triggers. The ledger should reuse that pattern.
- The Django test suite uses `TestCase`; delete-blocking triggers make
  `TransactionTestCase` teardown and `manage.py flush` incompatible with the
  ledger table, as with `ConsentDecision`.
- `VerifiableCredential` already has an unused `blockchain_reference` field.
- Credentials can be deleted via user cascade; anchors must survive independently.

## Approaches considered

1. **Local hash-chained ledger with an adapter seam (chosen).**
   Append-only `AnchorRecord` rows linked by `previous_hash`/`anchor_hash`, with a
   single mutable `LedgerHead` pointer and a `BlockchainService`. A local adapter
   publishes immediately; Fabric/EVM adapters can replace it. Testable with no
   infrastructure, and it closes credential anchoring/revocation now.
   Trade-off: not decentralized yet. It provides tamper-evidence and the
   integration boundary, not multi-bank consensus.

2. **Solidity registry on a local Hardhat EVM.**
   `CredentialRegistry.sol` with `anchor(bytes32)` / `revoke(bytes32)` and events,
   called from Django over JSON-RPC. Real EVM semantics.
   Trade-off: adds npm/Solidity tooling, signing keys, nonce/gas handling, and a
   second process to operate; still a local chain, not a public trust anchor.

3. **Hyperledger Fabric.**
   Chaincode, MSP identities, and per-bank channels. Strongest long-term fit for
   permissioned multi-bank trust.
   Trade-off: requires Docker/Kubernetes and substantial operational work; cannot
   be run or tested in this environment, so it would stall the milestone.

Option 1 is chosen. The adapter interface is deliberately narrow so option 2 or 3
can be added as `EvmAdapter` / `FabricAdapter` without changing the service, the
ledger model, or callers.

## Design

### New app

Create `apps/trust`, registered in `INSTALLED_APPS` and mounted at
`/api/trust/`. The trust layer is cross-cutting; it should not live inside
`identity` or `verification`.

### Models

`LedgerHead` (singleton, mutable only through the service):

- `id` fixed at `1`
- `latest_sequence` (`PositiveBigIntegerField`, default `0`)
- `latest_hash` (`CharField(64)`, default 64 zeros)
- `updated_at`

The head is the only mutable ledger state. It is locked with `select_for_update`
for every anchor write.

`AnchorRecord` (append-only):

- `id` (`UUIDField`, primary key)
- `sequence` (`PositiveBigIntegerField`, unique) — 1-based position in the chain
- `event_type` (`TextChoices`): `CREDENTIAL_ISSUED`, `CREDENTIAL_REVOKED`
- `source` (`TextChoices`): `LIVE`, `BACKFILL`
- `credential_id` (`UUIDField`, indexed, no foreign key) — survives credential
  deletion; not personal data
- `credential_hash` (`CharField(64)`, indexed) — the opaque credential hash
- `payload` (`JSONField`) — the canonical, non-PII payload that was hashed; stored
  so the chain can be verified after the credential is deleted or revoked
- `payload_hash` (`CharField(64)`)
- `previous_hash` (`CharField(64)`)
- `anchor_hash` (`CharField(64)`, unique)
- `chain_reference` (`CharField(255)`) — adapter-specific reference, e.g.
  `local:<anchor_hash>`
- `reason_code` (`CharField(64)`, blank) — fixed `RevocationReason` choice code
- `created_at`

Ordering is `("sequence",)`. A unique constraint on
`(credential_id, event_type)` enforces at most one `CREDENTIAL_ISSUED` and one
`CREDENTIAL_REVOKED` anchor per credential; duplicate anchors are rejected rather
than silently appended.

Immutability mirrors `ConsentDecision`:

- instance `save()` raises `ValueError` when the row already exists
- instance `delete()` raises `ValueError`
- `AnchorRecordQuerySet.update()`, `delete()`, and `bulk_update()` raise
  `ValueError("Trust anchors are immutable.")`
- SQLite and PostgreSQL `BEFORE UPDATE` / `BEFORE DELETE` triggers abort the
  operation; other vendors warn and no-op
- admin is read-only

`LedgerHead` is not append-only; it is the pointer the service advances.

### Canonical hashes

`created_at` is captured with `timezone.now()` before hashing and stored
explicitly, so the hash is reproducible.

The canonical `payload` JSON is stored on the anchor (JSONField), so
`verify_chain()` can recompute hashes after the credential is revoked or
deleted. It contains no personal data: identifiers are UUIDs/hashes, and
lifecycle values are issuer/timestamps/status/reason.

```
payload = {
    "credential_id": str(credential.id),
    "credential_hash": credential.credential_hash,
    "event_type": event_type,
    "source": source,
    "issuer": credential.issuer,
    "issued_at": credential.issued_at.isoformat(),
    "expires_at": credential.expires_at.isoformat() if ... else None,
    "status": credential.status,
    "reason_code": reason_code,
}
payload_json = canonical_json(payload)
payload_hash = sha256(payload_json)
anchor_hash = sha256(
    f"{sequence}|{event_type}|{credential_hash}|{payload_hash}|"
    f"{previous_hash}|{created_at.isoformat()}"
)
```

`canonical_json` uses `sort_keys=True`, separators `(",", ":")`, and UTF-8.
Hashes are lowercase hex SHA-256. `reason_code` is restricted to the fixed
`RevocationReason` choices (`USER_REQUEST`, `LOST_DEVICE`, `FRAUD`,
`ISSUER_ERROR`, `OTHER`) so callers cannot smuggle personal data into the
ledger through free text.

### Adapter boundary

```python
class BaseLedgerAdapter:
    name: str

    def publish(self, candidate: dict) -> str:
        """Return an adapter-specific chain reference for the candidate record."""

    def verify(self, record) -> bool:
        """Return True when the record is internally consistent for this adapter."""
```

- `LocalHashChainAdapter` validates the candidate's `anchor_hash` and returns
  `f"local:{anchor_hash}"`.
- `get_adapter()` reads `TRUST_LEDGER_ADAPTER` (default `"local"`). Unknown values
  raise `ImproperlyConfigured` so a typo cannot silently disable anchoring.
- A future `FabricAdapter` / `EvmAdapter` publishes synchronously before the row
  is inserted. If publishing fails, the transaction rolls back and credential
  issuance/revocation fails. This is intentionally fail-closed for a trust
  anchor. An outbox/retry design can relax it later if chain outages become a
  concern.

### `BlockchainService`

```python
class BlockchainService:
    @staticmethod
    def anchor_credential(credential, event_type, *, reason_code="", source=LIVE) -> AnchorRecord
    @staticmethod
    def anchor_for_credential(credential_hash) -> AnchorRecord | None
    @staticmethod
    def credential_status(credential_hash) -> str  # ISSUED | REVOKED | UNKNOWN
    @staticmethod
    def verify_chain() -> dict  # {valid, length, latest_hash, errors}
    @staticmethod
    def verify_anchor(record) -> bool
```

`anchor_credential` runs in `transaction.atomic()`:

1. `LedgerHead.objects.get_or_create(pk=1)` outside the lock, then
   `select_for_update().get(pk=1)`.
2. Compute `sequence = latest_sequence + 1` and `previous_hash = latest_hash`.
3. Build the canonical payload and hashes.
4. Call `adapter.publish(candidate)` to get `chain_reference`.
5. Create the `AnchorRecord`.
6. Advance `LedgerHead` under the same lock.
7. Return the record.

`credential_status` is derived from events, not from the latest row:
`REVOKED` if a `CREDENTIAL_REVOKED` anchor exists, otherwise `ISSUED` if a
`CREDENTIAL_ISSUED` anchor exists, otherwise `UNKNOWN`.

The unique `(credential_id, event_type)` constraint makes anchoring idempotent
per credential event. A duplicate `create`/`revoke` attempt is rejected instead
of appending a second event that could flip the derived status.

`verify_chain` walks records in `sequence` order and reports the first mismatch
for: contiguous sequence starting at 1, matching `previous_hash`, recomputed
`payload_hash` (from the stored canonical payload), recomputed `anchor_hash`,
adapter verification, and a final `LedgerHead` consistency check (the head's
`latest_sequence` and `latest_hash` must match the last record).

SQLite treats `select_for_update` as a no-op, so the service wraps the insert in
a small retry loop (up to 3 attempts) for `IntegrityError` on the unique
`sequence`; PostgreSQL's row lock is the production guarantee. This keeps
development/tests safe without pretending SQLite provides row-level locking.

### Credential lifecycle integration

In `apps/identity/services/credential.py`:

- `create_credential(...)` wraps credential creation and
  `BlockchainService.anchor_credential(..., CREDENTIAL_ISSUED)` in one
  transaction, then sets `credential.blockchain_reference` to the anchor's
  `chain_reference` and saves that field.
- Add `revoke_credential(credential, *, reason_code="")`:
  - lock the credential row
  - require `ACTIVE`
  - validate `reason_code` against `RevocationReason` and default to `OTHER`
  - set `status=REVOKED`, `is_active=False`
  - anchor `CREDENTIAL_REVOKED` in the same transaction
  - set `blockchain_reference` to the revocation anchor's `chain_reference`
  - raise `InvalidStateTransition` when already revoked or not active
  - return the credential

Add a staff-only `POST /api/identity/credentials/<uuid>/revoke/` endpoint that
calls `revoke_credential`. Request body: optional `reason_code` validated against
the fixed choice set.

### Read APIs

- `GET /api/trust/anchors/<credential_hash>/` — authenticated; returns the latest
  anchor summary or 404:
  ```json
  {
    "credential_hash": "...",
    "status": "ISSUED | REVOKED",
    "sequence": 4,
    "anchor_hash": "...",
    "chain_reference": "local:...",
    "event_type": "CREDENTIAL_ISSUED",
    "anchored_at": "...",
    "valid": true
  }
  ```
- `GET /api/trust/chain/status/` — staff only; returns
  `{valid, length, latest_hash, errors}` from `verify_chain()`.

In `VerificationService.verify_request`, before the request is marked `VERIFIED`,
compute the credential's anchor summary (`BlockchainService.anchor_summary`):

- If an anchor exists but `verify_anchor()` is false, fail closed with
  `InvalidStateTransition("Credential trust anchor is invalid.")`; the request
  stays `APPROVED` and is not marked verified.
- If no anchor exists (legacy credential), verification may proceed and the API
  returns `anchor: null`; operators close that gap by running the backfill
  command.

`VerifyRequestView` includes the computed anchor summary in the success response
as `"anchor"` (or `null`). Full-chain validation stays an ops/staff operation,
not a per-request cost.

### Backfill

Existing credentials predate the ledger. Add a management command
`anchor_legacy_credentials`:

- iterate credentials with no anchor for their `(credential_id, event_type)`,
  oldest `issued_at` first
- skip any credential that already has a `CREDENTIAL_ISSUED` anchor
- anchor active credentials as `CREDENTIAL_ISSUED` with `source=BACKFILL`
- for a credential whose stored `status` is `REVOKED`, anchor both the historical
  `CREDENTIAL_ISSUED` and the `CREDENTIAL_REVOKED` event (`reason_code=OTHER`,
  `source=BACKFILL`) so the derived status matches the stored lifecycle
- for `EXPIRED` credentials, anchor only `CREDENTIAL_ISSUED`; expiry is time-based
  and is not a ledger event
- anchor the ISSUED event before the REVOKED event so sequence/link order matches
  the credential timeline
- idempotent and safe to rerun: the `(credential_id, event_type)` uniqueness guard
  and the "already anchored" skip mean a rerun appends nothing
- fail closed if any anchor write fails (the command exits non-zero)

A credential revoked after deploy but before backfill is already handled: the
live `revoke_credential` path anchors it, so it is skipped as already anchored and
never gets a spurious later ISSUED event that would flip its status.

Do not run this automatically in a migration. Operators run it once after
deploying the trust app.

### Audit events

Record `CREDENTIAL_ANCHORED` and `CREDENTIAL_REVOKED` audit events with
`anchor_hash`, `sequence`, and `event_type`. Do not include credential hashes,
NIDs, or names in audit metadata beyond the non-PII anchor identifiers already
used by the verification flow.

### Privacy and access

- On-ledger data: UUIDs and SHA-256 hashes only.
- `credential_hash` is already an opaque application hash, not an NID.
- Anchor lookup requires authentication; it does not reveal personal data.
- Chain status is staff-only.
- Admin is read-only.
- No raw document, name, NID, DOB, or address is written to any ledger field.

## Failure and integrity policy

- Anchoring is part of the credential transaction. Adapter or database failure
  rolls back the credential change.
- A missing `LedgerHead` is created once under `get_or_create`, then locked.
- `verify_chain()` is the integrity authority; it must be runnable without the
  originating credential rows.
- The ledger is append-only at the model, queryset, and database levels.

## Testing

- Issuing a credential creates exactly one `CREDENTIAL_ISSUED` anchor and sets
  `blockchain_reference`.
- Anchors link: `sequence` increments by one, `previous_hash` matches the prior
  `anchor_hash`.
- Hashes are reproducible from the canonical payload.
- `verify_chain()` returns valid for a fresh chain and detects a forged row
  inserted via `bulk_create` (wrong link or wrong hash).
- Revocation creates one `CREDENTIAL_REVOKED` anchor, sets status/active flags,
  and cannot be repeated.
- Revoking a non-active credential fails and creates no anchor.
- Model/queryset/raw-SQL update and delete are blocked.
- Unknown `TRUST_LEDGER_ADAPTER` fails closed.
- Anchor endpoint permissions, not-found behavior, and chain-status staff gate.
- The bank verification response includes `anchor`; a tampered anchor fails the
  verification closed and an unanchored credential returns `anchor: null`.
- The backfill command anchors unanchored active and revoked credentials once,
  emits the revoked event for revoked credentials, and is idempotent on rerun.
- `credential_status()` stays `REVOKED` after a subsequent backfill or retry.
- No test data or ledger field contains a raw NID, name, DOB, or address.

## Rollout

1. Add `apps.trust` and its migration.
2. Deploy and run `migrate`.
3. Run `anchor_legacy_credentials` once.
4. Verify with `GET /api/trust/chain/status/` or the management command.
5. Future work: implement `FabricAdapter` or `EvmAdapter` behind the same
   interface; no caller changes required.

## What is left to the builder

- Exact serializer/url names and response shape details.
- Admin list columns and search fields.
- Whether the chain-status endpoint is also exposed as a management command
  (recommended for operations).
- Pagination/limits for anchor lookup if volume grows.
- Migration ordering with the in-flight consent-ledger migrations.
