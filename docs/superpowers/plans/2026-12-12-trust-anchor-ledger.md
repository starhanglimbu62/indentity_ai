# Trust Anchor Ledger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an append-only, tamper-evident credential trust ledger and wire credential lifecycle and verification to it.

**Architecture:** Create a cross-cutting `apps.trust` app with immutable `AnchorRecord` and mutable singleton `LedgerHead` models behind a narrow adapter and `BlockchainService`. Make credential issuance/revocation and anchor writes share transactions, then expose authenticated/staff read APIs and fail closed during bank proof verification.

**Tech Stack:** Django 6.1, Django REST Framework, SQLite/PostgreSQL, Python SHA-256, Django TestCase.

**Spec:** `docs/superpowers/specs/2026-12-12-trust-anchor-ledger-design.md`

## Global Constraints

- SQLite remains the development database; PostgreSQL is the production target.
- Ledger writes are fail-closed and transactionally coupled to credential lifecycle changes.
- No PII or proof witness data belongs in ledger fields or audit metadata.
- `AnchorRecord` is immutable at instance, queryset, and database trigger levels.
- The unique `(credential_id, event_type)` constraint makes each lifecycle event idempotent.
- The existing `TestCase` suite must remain compatible; do not use `TransactionTestCase`.
- Unknown trust adapter names raise `ImproperlyConfigured`.
- `BlockchainService` is the only production entry point for anchoring and chain checks.

## Review Focus

- Concurrent or repeated issuance/revocation: one event per credential, no duplicate chain sequence or lifecycle flip.
- Raw SQL update/delete and migration rollback: immutability remains enforced where supported.
- Adapter failure: issuance/revocation rollback leaves no partial credential or anchor.
- Legacy credentials: backfill anchors active/revoked/expired credentials exactly once and never changes live data.
- Tampered or missing anchors: verification fails closed for tampering and continues only with explicit `anchor: null` for legacy credentials.

---

### Task 1: Add immutable trust models and migration

**Files:**
- Create: `apps/trust/__init__.py`
- Create: `apps/trust/apps.py`
- Create: `apps/trust/models.py`
- Create: `apps/trust/admin.py`
- Create: `apps/trust/migrations/0001_initial.py`
- Test: `apps/trust/tests.py`
- Modify: `config/settings.py`

**Interfaces:**
- Produces: `LedgerHead`, `AnchorRecord`, `TrustAnchorEventType`, `TrustAnchorSource`
- AnchorRecord fields and choices follow the design exactly.

- [ ] **Step 1: Write model and immutability tests**

Create tests that assert:
- `LedgerHead` supports exactly one row at `id=1`.
- `AnchorRecord` rejects instance `save()` after the first save, instance `delete()`, queryset `update()`, `delete()`, and `bulk_update()`.
- Raw SQLite update and delete raise `DatabaseError` or `IntegrityError`.
- `(credential_id, event_type)` uniqueness rejects duplicate events.
- Admin registration is read-only.

- [ ] **Step 2: Run trust model tests and verify they fail because the trust app and models do not exist**

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py test apps.trust.tests.TrustModelTests -v 2`
Expected: import failure or zero tests, then implement.

- [ ] **Step 3: Add `apps.trust` to `INSTALLED_APPS` and create the trust app package**

- [ ] **Step 4: Implement `LedgerHead` and `AnchorRecord` with immutable querysets/model guards**

Use the exact model names and fields from the design. Preserve ordering and constraints.

- [ ] **Step 5: Add SQLite/PostgreSQL append-only triggers**

Use vendor-specific migration functions similar to `ConsentDecision`; warn and no-op unsupported vendors.

- [ ] **Step 6: Register read-only admin models**

- [ ] **Step 7: Run migration and trust model tests**

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py makemigrations --check --dry-run`
Expected: no missing migrations.

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py migrate`
Expected: migrations apply successfully.

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py test apps.trust.tests.TrustModelTests -v 2`
Expected: all model tests pass.

### Task 2: Implement ledger adapters and service

**Files:**
- Create: `apps/trust/adapters.py`
- Create: `apps/trust/services.py`
- Test: `apps/trust/tests.py`
- Modify: `config/settings.py`
- Modify: `.env.example`

**Interfaces:**
- `BaseLedgerAdapter.publish(candidate: dict) -> str`
- `BaseLedgerAdapter.verify(record) -> bool`
- `LocalHashChainAdapter`
- `get_adapter() -> BaseLedgerAdapter`
- `BlockchainService.anchor_credential(...)`
- `BlockchainService.anchor_for_credential(credential_hash)`
- `BlockchainService.credential_status(credential_hash)`
- `BlockchainService.verify_chain()`
- `BlockchainService.verify_anchor(record)`
- `BlockchainService.anchor_summary(credential_hash)`

- [ ] **Step 1: Write adapter and service tests**

Cover canonical payload hashing, issuance/revoke/retry behavior, unknown adapter configuration, chain integrity, tampering detection, status derivation, and anchor summary.

- [ ] **Step 2: Run service tests and verify failure**

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py test apps.trust.tests.TrustServiceTests -v 2`
Expected: FAIL until the adapter/service exists.

- [ ] **Step 3: Add `TRUST_LEDGER_ADAPTER` setting defaulting to `local`**

- [ ] **Step 4: Implement canonical JSON and SHA-256 helpers plus `LocalHashChainAdapter`**

Use `sort_keys=True`, compact separators, UTF-8, lowercase SHA-256 hex, and the exact payload fields from the design.

- [ ] **Step 5: Implement `get_adapter()` with unknown-adapter fail-close**

- [ ] **Step 6: Implement `BlockchainService` transaction, locking, uniqueness retry, status, verification, and summary methods**

Anchor writes must advance `LedgerHead` atomically. SQLite gets at most three retries for sequence `IntegrityError`; PostgreSQL uses `select_for_update`.

- [ ] **Step 7: Run trust service tests**

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py test apps.trust.tests.TrustServiceTests -v 2`
Expected: all service tests pass.

### Task 3: Wire credential issuance and revocation

**Files:**
- Modify: `apps/identity/services/credential.py`
- Create: `apps/identity/tests_trust.py`
- Modify: `apps/identity/views.py`
- Modify: `apps/identity/urls.py`
- Modify: `apps/audit/models.py`

**Interfaces:**
- `CredentialService.revoke_credential(credential, *, reason_code="") -> VerifiableCredential`
- `POST /api/identity/credentials/<uuid>/revoke/`
- Staff-only permission for the revoke endpoint.
- Revocation reasons: `USER_REQUEST`, `LOST_DEVICE`, `FRAUD`, `ISSUER_ERROR`, `OTHER`.

- [ ] **Step 1: Write failing issuance/revocation tests**

Assert issuance creates one anchor and sets `blockchain_reference`; revocation creates one revocation anchor and updates status/active; invalid state and invalid reason create no anchor; staff endpoint works and non-staff is denied.

- [ ] **Step 2: Run lifecycle tests and verify failure**

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py test apps.identity.tests_trust -v 2`
Expected: FAIL until lifecycle integration exists.

- [ ] **Step 3: Wrap credential creation and issued-anchor creation in one transaction**

Set `credential.blockchain_reference` to the issued anchor `chain_reference`.

- [ ] **Step 4: Implement `revoke_credential` with row locking, state validation, fixed reasons, anchor coupling, and audit events**

Audit events are `CREDENTIAL_ANCHORED` and `CREDENTIAL_REVOKED`; metadata contains only `anchor_hash`, `sequence`, and `event_type`.

- [ ] **Step 5: Add staff-only revoke API and serializer/request validation**

- [ ] **Step 6: Run lifecycle tests**

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py test apps.identity.tests_trust -v 2`
Expected: all lifecycle tests pass.

### Task 4: Add trust read APIs and verification fail-close

**Files:**
- Create: `apps/trust/serializers.py`
- Create: `apps/trust/views.py`
- Create: `apps/trust/urls.py`
- Create: `apps/trust/tests_api.py`
- Modify: `config/urls.py`
- Modify: `apps/verification/services.py`
- Modify: `apps/verification/views.py`
- Test: `apps/verification/tests_trust.py`

**Interfaces:**
- `GET /api/trust/anchors/<credential_hash>/` authenticated, returns latest summary or 404.
- `GET /api/trust/chain/status/` staff-only, returns `verify_chain()` output.
- `VerifyRequestView` response includes `anchor` summary or `null`.
- Missing anchor remains legacy-compatible; invalid/tampered existing anchor raises `InvalidStateTransition("Credential trust anchor is invalid.")`.

- [ ] **Step 1: Write failing endpoint and verification tests**

Cover permission gates, 404, summary shape, verification success anchor inclusion, tampered-anchor fail-close, and unanchored legacy `anchor: null`.

- [ ] **Step 2: Run trust API/tests and verify failure**

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py test apps.trust.tests_api apps.verification.tests_trust -v 2`
Expected: FAIL until routes and verification integration exist.

- [ ] **Step 3: Implement trust serializers, views, and URLs**

- [ ] **Step 4: Mount `apps.trust` at `/api/trust/`**

- [ ] **Step 5: Integrate anchor validation into `VerificationService.verify_request` immediately before marking VERIFIED**

Do not modify request state before anchor validation succeeds.

- [ ] **Step 6: Include the summary in `VerifyRequestView` success responses**

- [ ] **Step 7: Run trust API and verification tests**

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py test apps.trust.tests_api apps.verification.tests_trust -v 2`
Expected: all trust API/verification tests pass.

### Task 5: Add backfill command and production verification

**Files:**
- Create: `apps/trust/management/__init__.py`
- Create: `apps/trust/management/commands/__init__.py`
- Create: `apps/trust/management/commands/anchor_legacy_credentials.py`
- Create: `apps/trust/tests_backfill.py`
- Modify: `README.md`
- Modify: `.env.example`

**Interfaces:**
- Management command `anchor_legacy_credentials`
- Active: issued anchor only.
- Revoked: issued then revoked anchors with `OTHER` and `BACKFILL`.
- Expired: issued anchor only.
- Idempotent on rerun and non-zero on anchor failure.

- [ ] **Step 1: Write failing backfill tests**

Cover active, revoked, expired, already anchored, rerun idempotency, and fail-close behavior.

- [ ] **Step 2: Run backfill tests and verify failure**

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py test apps.trust.tests_backfill -v 2`
Expected: FAIL until the command exists.

- [ ] **Step 3: Implement the management command and operation output**

Iterate credentials oldest `issued_at` first and append only missing event types.

- [ ] **Step 4: Document deployment/backfill steps and trust environment configuration**

- [ ] **Step 5: Run focused and full verification**

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py test apps.trust apps.identity.tests apps.verification.tests apps.verification.tests_consent apps.verification.tests_security apps.verification.tests_zkp apps.banks.tests -v 1`
Expected: all tests pass.

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py check --deploy`
Expected: no startup/configuration errors in the test environment (document expected environment-only warnings).

Run: `DJANGO_SECRET_KEY=test-secret DEBUG=True ./env/bin/python manage.py makemigrations --check --dry-run`
Expected: no model changes missing migrations.

- [ ] **Step 6: Review the complete diff and run production-oriented Django checks**
