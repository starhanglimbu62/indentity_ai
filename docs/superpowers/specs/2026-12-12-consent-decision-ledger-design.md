# Consent Decision Ledger

**Date:** 2026-12-12
**Status:** Proposed
**Size:** Small change (1 migration, 1 service module, 3 enforcement sites, ~8 tests)

## Intent

Consent is currently just `user_consented_at` on a mutable `VerificationRequest` row, and denial leaves only a status change plus a generic audit event. There is no durable record of what the user agreed to, for which bank and claim, or under which policy version. This is the remaining P0-4 gap in `docs/production-readiness-audit.md`: consent must be an append-only, policy-versioned decision before the platform can claim regulated consent handling.

## Goals

- Record every consent decision (approve **and** deny) as an immutable, policy-versioned row.
- Make the ledger, not `user_consented_at`, the authority for proof generation and bank-side proof acceptance.
- Bind each decision to the user, request, bank, claim, decision, timestamp, and policy version/hash.
- Keep the existing lifecycle, audit events, and API response shape working.
- Fail closed for legacy requests that predate the ledger.

## Non-goals

- Client-side signing or a self-sovereign consent receipt.
- A consent-revocation UI or mid-request withdrawal flow.
- Replacing the generic `AuditEvent` table or its metadata schema.
- Changing the AGE_OVER_18 proof pipeline or credential binding.
- A consent policy management UI; policy text stays in code for now.

## Constraints

- Django 4.x + DRF; SQLite in development/tests, PostgreSQL supported by settings.
- Existing state machine: `PENDING -> APPROVED -> VERIFIED` or `PENDING -> DENIED`.
- `approve_request`, `deny_request`, `generate_and_verify_proof`, and `verify_request` already use row locks and transactions; the ledger must be written inside those same transactions.
- Existing tests construct approved requests directly with `user_consented_at`; they must be updated to create real consent decisions.
- No new runtime dependencies.

## Approaches Considered

1. **Dedicated append-only `ConsentDecision` table (selected).** One row per decision, written in the same transaction as the status transition. Immutability enforced by blocking updates/deletes in the model and, where the backend supports it, a database trigger. A service helper gates proof generation and verification on a decision at the current policy version.
2. **Reuse `AuditEvent` as the ledger.** Add consent fields to metadata and query them. No migration, but metadata is untyped, mutable, deletable, and not enforced, so the P0-4 gap stays open.
3. **Consent columns on `VerificationRequest` plus a history table.** Avoids a join on the request row, but duplicates consent state and requires every future path to keep the copies consistent.

Approach 1 was chosen because it is the only option that survives an audit and supports policy versioning without data duplication. The extra model and migration are small.

## Selected Design

### Policy definition — `apps/verification/consent.py`

- `CONSENT_POLICY_VERSION = "consent-v1"`.
- `CONSENT_POLICY_TEXT` describing what the user agrees to: the claim, the bank, the purpose, and that the proof discloses only the claim result.
- `CONSENT_POLICY_HASH = sha256(CONSENT_POLICY_TEXT)` computed at import.
- Helper `current_policy()` returning version and hash. Bumping the text or version makes older decisions stop satisfying current enforcement (intended).

### Model — `ConsentDecision`

- `id` UUID PK.
- `verification_request` FK (`PROTECT`, `related_name="consent_decisions"`).
- `user` FK (`CASCADE`), `bank` FK (`CASCADE`).
- `claim` char field; snapshot of the request claim at decision time.
- `decision` choice: `APPROVED` / `DENIED`.
- `decided_at` datetime (explicit, not `auto_now_add`, so backfills keep original timestamps).
- `policy_version` char field, `policy_hash` char field.
- `source` choice: `USER_PORTAL` / `LEGACY_BACKFILL`.
- `created_at` audit timestamp.
- Ordering newest first; indexes on `(verification_request, decision)` and `(policy_version)`.

### Immutability

- `save()` raises when the instance already exists in the database (only inserts allowed).
- `delete()` always raises.
- Admin registration is read-only (no add/change/delete).
- Migration adds a DB trigger rejecting `UPDATE`/`DELETE` on the table for SQLite and PostgreSQL. If a backend cannot create the trigger, the migration logs and the application-level guards remain the portable baseline; this residual limitation is documented in the docstring.
- `QuerySet.update()` is not exposed through any application path; the trigger covers it at the DB level.

### Service — `apps/verification/consent_service.py`

- `record_decision(*, verification_request, decision, source=USER_PORTAL, decided_at=None)` creates a row from the request (`user`, `bank`, `claim`) and the current policy.
- `latest_decision(verification_request)` returns the newest decision.
- `current_approved_consent(verification_request)` returns the newest `APPROVED` decision where `claim` matches, `policy_version`/`policy_hash` match the current policy, and `decided_at` is before the request expiry. Returns `None` otherwise.
- `require_current_approved_consent(verification_request)` raises `InvalidStateTransition("An explicit user consent record is required.")` when no current decision exists. This keeps the existing error text used by the frontend.
- `consent_summary(verification_request)` returns `{decision, decided_at, policy_version}` for serializers.

### Lifecycle changes — `apps/verification/services.py`

- `approve_request`: inside the existing lock/transaction, insert an `APPROVED` decision, set `user_consented_at` from the decision timestamp, and include `consent_decision_id` and `policy_version` in the audit event metadata.
- `deny_request`: insert a `DENIED` decision in the transaction and include the decision id in the audit event.
- `generate_and_verify_proof`: replace the `user_consented_at is None` checks with `require_current_approved_consent`, including the re-check inside the challenge-regeneration transaction.
- `verify_request`: same replacement inside the existing row lock, before credential/proof checks.
- `user_consented_at` remains in sync for compatibility and display, but is no longer the authority.

### API

- `ConsentView` response adds `consent_decision_id`, `decided_at`, and `policy_version` (existing `status` key unchanged).
- `VerificationRequestSerializer` gains a read-only `consent` field via `consent_summary` so the frontend can show which policy the user accepted. No other response fields change.
- Double consent on an already-decided request keeps the current `InvalidStateTransition` behavior and cannot create duplicate rows.

### Migration and backfill

- Schema migration creates `ConsentDecision` and its triggers.
- Data migration backfills `APPROVED` legacy rows for existing requests with status `APPROVED`/`VERIFIED` and `user_consented_at` set: `decision=APPROVED`, `source=LEGACY_BACKFILL`, `policy_version="legacy-pre-ledger"`, `policy_hash=""`, `decided_at=user_consented_at`.
- Legacy rows are recorded for audit completeness but do **not** satisfy current enforcement, so any in-flight legacy request must be re-consented. This matches the repo's existing fail-closed precedent for historical credentials without provenance.

## Testing

- Approving a pending request creates exactly one `APPROVED` decision at the current policy version; the consent response exposes its id.
- Denying a pending request creates a `DENIED` decision.
- A decision row cannot be updated or deleted (`save`/`delete` raise), and the DB trigger rejects raw `UPDATE`/`DELETE` on supported backends.
- Proof generation and bank verification are rejected when no decision exists, when the only decision is legacy, and when the policy version/hash does not match.
- A valid current decision allows proof generation and verification to proceed to the existing credential/proof checks.
- Double consent is rejected and does not duplicate rows.
- Audit events include `consent_decision_id` and `policy_version`.
- The full Django suite passes with updated test fixtures that record consent through the service.

## Risks

- Legacy approved/verified requests require re-consent after deploy (deliberate, fail-closed).
- DB triggers are vendor-specific; app-level guards remain the portable baseline if a trigger cannot be installed.
- Editing the policy text changes the hash and invalidates older decisions; policy changes must bump `CONSENT_POLICY_VERSION` deliberately.
- The decision is server-recorded, not user-signed; cryptographic consent receipts are future work.
- Keeping `user_consented_at` alongside the ledger is redundancy, retained only for display/compatibility and documented as non-authoritative.

## Open Decisions

None. The approach was selected by the user, and legacy requests fail closed.
