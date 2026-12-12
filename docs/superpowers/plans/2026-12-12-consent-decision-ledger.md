# Consent Decision Ledger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace mutable request-level consent state with an append-only, policy-versioned consent decision record that is required for proof generation and verification.

**Architecture:** Add a `ConsentDecision` model and a small consent policy/service module. Write an APPROVED or DENIED decision inside the same locked transaction as the request status transition, then require a current APPROVED decision (not `user_consented_at`) in both proof-generation and bank-side verification paths. Backfill legacy approved/verified rows as `legacy-pre-ledger` for audit completeness but fail closed for enforcement.

**Tech Stack:** Python 3.12, Django 6, Django REST Framework, SQLite/PostgreSQL-compatible Django migrations.

**Spec:** `docs/superpowers/specs/2026-12-12-consent-decision-ledger-design.md`

## Global Constraints

- Consent decisions are append-only: no update, no delete, no admin edit. Only inserts are allowed.
- Every decision records `user`, `verification_request`, `bank`, `claim`, `decision`, `decided_at`, `policy_version`, `policy_hash`, `source`.
- `approve_request` and `deny_request` must write the decision and the request status transition in the same `transaction.atomic()` + row lock.
- `generate_and_verify_proof` and `verify_request` must require a current APPROVED decision at the current policy version/hash and matching claim; `user_consented_at` is not the authority.
- Missing, legacy, or policy-mismatched consent must fail closed with `InvalidStateTransition("An explicit user consent record is required.")`.
- Legacy backfill uses `policy_version="legacy-pre-ledger"`, `policy_hash=""`, `source="LEGACY_BACKFILL"` and does not satisfy current enforcement.
- Run tests with `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test`.
- No new runtime dependencies.

## Review Focus

- An approved request with no `ConsentDecision` row must be rejected by proof generation and verification (covers manually-set `user_consented_at` and legacy rows).
- A denied decision must be recorded as its own row; denial must not look like "no consent".
- A decision for the wrong policy version or wrong claim must fail closed even if the request status is APPROVED.
- A second consent attempt must not create a second decision row and must not mutate the first.
- The DB-level immutability guard must reject raw `UPDATE`/`DELETE` on supported backends, not only model-level `save()`.

---

## File Structure

- Modify: `apps/verification/models.py` — add `ConsentDecision` (append-only) and decision/source choices.
- Create: `apps/verification/consent.py` — policy version/text/hash constants and `current_policy()`.
- Create: `apps/verification/consent_service.py` — `record_decision`, `latest_decision`, `current_approved_consent`, `require_current_approved_consent`, `consent_summary`.
- Modify: `apps/verification/services.py` — write decisions in approve/deny; enforce via consent service in proof/verify paths.
- Modify: `apps/verification/views.py` — return consent decision metadata from the consent endpoint.
- Modify: `apps/verification/serializers.py` — expose read-only `consent` summary on verification requests.
- Modify: `apps/verification/admin.py` — register `ConsentDecision` as read-only.
- Create: `apps/verification/migrations/0004_consentdecision.py` — schema + immutability trigger.
- Create: `apps/verification/migrations/0006_backfill_consent_decisions.py` — legacy backfill.
- Modify: `apps/verification/tests_security.py` — update manually-approved fixture to record a real consent decision.
- Modify: `apps/verification/tests_zkp.py` — add consent-ledger regression tests and use real consent records where needed.
- Create: `apps/verification/tests_consent.py` — focused model/service tests for immutability and policy matching.

### Task 1: Consent policy, model, and immutability

**Files:**
- Create: `apps/verification/consent.py`
- Modify: `apps/verification/models.py`
- Create: `apps/verification/migrations/0004_consentdecision.py`
- Create: `apps/verification/tests_consent.py`
- Modify: `apps/verification/admin.py`

**Interfaces:**
- Consumes: `VerificationRequest`, `settings.AUTH_USER_MODEL`, `apps.banks.models.Bank`.
- Produces:
  - `apps.verification.consent.CONSENT_POLICY_VERSION = "consent-v1"`
  - `apps.verification.consent.CONSENT_POLICY_TEXT` (non-empty string)
  - `apps.verification.consent.CONSENT_POLICY_HASH` (sha256 hex digest of the text)
  - `apps.verification.consent.current_policy() -> dict[str, str]`
  - `ConsentDecision` model with fields/choices: `verification_request`, `user`, `bank`, `claim`, `decision` (`APPROVED`/`DENIED`), `decided_at`, `policy_version`, `policy_hash`, `source` (`USER_PORTAL`/`LEGACY_BACKFILL`), `created_at`
  - `ConsentDecision.save()` raises `ValueError` on update; `ConsentDecision.delete()` raises `ValueError`.

- [ ] **Step 0: Commit the approved design and plan**

```bash
git add docs/superpowers/specs/2026-12-12-consent-decision-ledger-design.md docs/superpowers/plans/2026-12-12-consent-decision-ledger.md
git commit -m "docs: add consent ledger design and plan"
```

- [ ] **Step 1: Write the failing tests**

Create `apps/verification/tests_consent.py`:

```python
from datetime import timedelta

from django.db import DatabaseError, connection, transaction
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_consent --verbosity 1`
Expected: FAIL with import/model errors (`No module named 'apps.verification.consent'` or missing `ConsentDecision`).

- [ ] **Step 3: Implement policy and model**

Create `apps/verification/consent.py`:

```python
import hashlib

CONSENT_POLICY_VERSION = "consent-v1"
CONSENT_POLICY_TEXT = (
    "I allow the requesting bank to receive only the result of the requested "
    "identity claim (for example, AGE_OVER_18) for this verification request. "
    "I understand the bank will not receive my identity document or date of birth."
)
CONSENT_POLICY_HASH = hashlib.sha256(CONSENT_POLICY_TEXT.encode("utf-8")).hexdigest()


def current_policy():
    return {
        "version": CONSENT_POLICY_VERSION,
        "hash": CONSENT_POLICY_HASH,
        "text": CONSENT_POLICY_TEXT,
    }
```

Add to `apps/verification/models.py` (below `VerificationRequest`):

```python
class ConsentDecision(models.Model):
    class Decision(models.TextChoices):
        APPROVED = "APPROVED", "Approved"
        DENIED = "DENIED", "Denied"

    class Source(models.TextChoices):
        USER_PORTAL = "USER_PORTAL", "User portal"
        LEGACY_BACKFILL = "LEGACY_BACKFILL", "Legacy backfill"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    verification_request = models.ForeignKey(
        VerificationRequest,
        on_delete=models.PROTECT,
        related_name="consent_decisions",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="consent_decisions",
    )
    bank = models.ForeignKey(
        Bank,
        on_delete=models.PROTECT,
        related_name="consent_decisions",
    )
    claim = models.CharField(max_length=100)
    decision = models.CharField(max_length=20, choices=Decision.choices)
    decided_at = models.DateTimeField()
    policy_version = models.CharField(max_length=64)
    policy_hash = models.CharField(max_length=64)
    source = models.CharField(max_length=32, choices=Source.choices, default=Source.USER_PORTAL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-decided_at", "-created_at"]
        indexes = [
            models.Index(fields=["verification_request", "decision"]),
            models.Index(fields=["policy_version"]),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError("Consent decisions are immutable.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError("Consent decisions cannot be deleted.")

    def __str__(self):
        return f"{self.decision} {self.verification_request_id}"
```

- [ ] **Step 4: Create schema migration with DB immutability trigger**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py makemigrations verification --name consentdecision`

Then edit the generated `apps/verification/migrations/0004_consentdecision.py` to append a `RunPython` operation that installs triggers for sqlite/postgres and a reverse that drops them. Use this SQL shape:

```python
def install_immutability_trigger(apps, schema_editor):
    vendor = schema_editor.connection.vendor
    if vendor == "sqlite":
        statements = [
            """
            CREATE TRIGGER IF NOT EXISTS verification_consentdecision_no_update
            BEFORE UPDATE ON verification_consentdecision
            BEGIN
                SELECT RAISE(ABORT, 'Consent decisions are immutable');
            END;
            """,
            """
            CREATE TRIGGER IF NOT EXISTS verification_consentdecision_no_delete
            BEFORE DELETE ON verification_consentdecision
            BEGIN
                SELECT RAISE(ABORT, 'Consent decisions cannot be deleted');
            END;
            """,
        ]
    elif vendor == "postgresql":
        statements = [
            """
            CREATE OR REPLACE FUNCTION prevent_consentdecision_mutation()
            RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'Consent decisions are immutable';
            END;
            $$ LANGUAGE plpgsql;
            """,
            """
            DROP TRIGGER IF EXISTS verification_consentdecision_no_update ON verification_consentdecision;
            """,
            """
            CREATE TRIGGER verification_consentdecision_no_update
            BEFORE UPDATE ON verification_consentdecision
            FOR EACH ROW EXECUTE FUNCTION prevent_consentdecision_mutation();
            """,
            """
            DROP TRIGGER IF EXISTS verification_consentdecision_no_delete ON verification_consentdecision;
            """,
            """
            CREATE TRIGGER verification_consentdecision_no_delete
            BEFORE DELETE ON verification_consentdecision
            FOR EACH ROW EXECUTE FUNCTION prevent_consentdecision_mutation();
            """,
        ]
    else:
        statements = []
    for statement in statements:
        schema_editor.execute(statement)


def remove_immutability_trigger(apps, schema_editor):
    vendor = schema_editor.connection.vendor
    if vendor == "sqlite":
        statements = [
            "DROP TRIGGER IF EXISTS verification_consentdecision_no_update;",
            "DROP TRIGGER IF EXISTS verification_consentdecision_no_delete;",
        ]
    elif vendor == "postgresql":
        statements = [
            "DROP TRIGGER IF EXISTS verification_consentdecision_no_update ON verification_consentdecision;",
            "DROP TRIGGER IF EXISTS verification_consentdecision_no_delete ON verification_consentdecision;",
            "DROP FUNCTION IF EXISTS prevent_consentdecision_mutation();",
        ]
    else:
        statements = []
    for statement in statements:
        schema_editor.execute(statement)
```

Add `migrations.RunPython(install_immutability_trigger, remove_immutability_trigger)` as the final operation.

- [ ] **Step 5: Register read-only admin**

Replace `apps/verification/admin.py`:

```python
from django.contrib import admin

from .models import ConsentDecision


@admin.register(ConsentDecision)
class ConsentDecisionAdmin(admin.ModelAdmin):
    list_display = ("id", "verification_request", "user", "bank", "decision", "policy_version", "decided_at")
    list_filter = ("decision", "policy_version", "source")
    search_fields = ("verification_request__id", "user__username", "bank__name")
    readonly_fields = [field.name for field in ConsentDecision._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_consent --verbosity 1`
Expected: PASS (5 tests).

- [ ] **Step 7: Commit**

```bash
git add apps/verification/consent.py apps/verification/models.py apps/verification/admin.py apps/verification/migrations/0004_consentdecision.py apps/verification/tests_consent.py
git commit -m "feat: add immutable consent decision ledger"
```

### Task 2: Consent service and lifecycle recording

**Files:**
- Create: `apps/verification/consent_service.py`
- Modify: `apps/verification/services.py`
- Modify: `apps/verification/tests_consent.py`

**Interfaces:**
- Consumes: `ConsentDecision`, `current_policy()`, `VerificationRequest`, `InvalidStateTransition`.
- Produces:
  - `ConsentService.record_decision(*, verification_request, decision, source=ConsentDecision.Source.USER_PORTAL, decided_at=None) -> ConsentDecision`
  - `ConsentService.latest_decision(verification_request) -> ConsentDecision | None`
  - `ConsentService.current_approved_consent(verification_request) -> ConsentDecision | None`
  - `ConsentService.require_current_approved_consent(verification_request) -> ConsentDecision`
  - `ConsentService.consent_summary(verification_request) -> dict | None`
- `approve_request`/`deny_request` create the matching decision row in the same transaction and keep `user_consented_at` in sync for approved decisions.

- [ ] **Step 1: Write the failing service/lifecycle tests**

Append to `apps/verification/tests_consent.py`:

```python
from apps.common.exceptions import InvalidStateTransition
from apps.verification.consent_service import ConsentService
from apps.verification.services import VerificationService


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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_consent.ConsentServiceTests --verbosity 1`
Expected: FAIL with `No module named 'apps.verification.consent_service'` or missing behavior.

- [ ] **Step 3: Implement `ConsentService`**

Create `apps/verification/consent_service.py`:

```python
from django.utils import timezone

from apps.common.exceptions import InvalidStateTransition

from .consent import current_policy
from .models import ConsentDecision


class ConsentService:
    @staticmethod
    def record_decision(*, verification_request, decision, source=ConsentDecision.Source.USER_PORTAL, decided_at=None):
        policy = current_policy()
        return ConsentDecision.objects.create(
            verification_request=verification_request,
            user=verification_request.user,
            bank=verification_request.bank,
            claim=verification_request.claim,
            decision=decision,
            decided_at=decided_at or timezone.now(),
            policy_version=policy["version"],
            policy_hash=policy["hash"],
            source=source,
        )

    @staticmethod
    def latest_decision(verification_request):
        return verification_request.consent_decisions.order_by("-decided_at", "-created_at").first()

    @staticmethod
    def current_approved_consent(verification_request):
        policy = current_policy()
        decision = ConsentService.latest_decision(verification_request)
        if decision is None:
            return None
        if (
            decision.decision != ConsentDecision.Decision.APPROVED
            or decision.claim != verification_request.claim
            or decision.policy_version != policy["version"]
            or decision.policy_hash != policy["hash"]
        ):
            return None
        if verification_request.expires_at and decision.decided_at >= verification_request.expires_at:
            return None
        return decision

    @staticmethod
    def require_current_approved_consent(verification_request):
        decision = ConsentService.current_approved_consent(verification_request)
        if decision is None:
            raise InvalidStateTransition("An explicit user consent record is required.")
        return decision

    @staticmethod
    def consent_summary(verification_request):
        decision = ConsentService.latest_decision(verification_request)
        if decision is None:
            return None
        return {
            "id": str(decision.id),
            "decision": decision.decision,
            "decided_at": decision.decided_at,
            "policy_version": decision.policy_version,
        }
```

- [ ] **Step 4: Record decisions in `approve_request`/`deny_request`**

In `apps/verification/services.py`:

- Add `ConsentService` import (`from .consent_service import ConsentService`) and add `ConsentDecision` to the existing `.models` import (keep the existing `VerificationRequest`/`VerificationRequestStatus` imports).
- In `approve_request`, after the request is locked and confirmed pending (inside the same transaction, before save), record the decision and use its timestamp:
  ```python
  decision = ConsentService.record_decision(
      verification_request=verification_request,
      decision=ConsentDecision.Decision.APPROVED,
  )
  verification_request.status = VerificationRequestStatus.APPROVED
  verification_request.user_consented_at = decision.decided_at
  update_fields = ["status", "user_consented_at"]
  ```
  Include in the audit metadata: `{"claim": verification_request.claim, "consent_decision_id": str(decision.id), "policy_version": decision.policy_version}`.
- In `deny_request`, record the denied decision inside the same transaction before save:
  ```python
  decision = ConsentService.record_decision(
      verification_request=verification_request,
      decision=ConsentDecision.Decision.DENIED,
  )
  verification_request.status = VerificationRequestStatus.DENIED
  verification_request.save(update_fields=["status"])
  ```
  Include `consent_decision_id` and `policy_version` in the deny audit metadata. Do not set `user_consented_at`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_consent --verbosity 1`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/verification/consent_service.py apps/verification/services.py apps/verification/tests_consent.py
git commit -m "feat: record consent decisions in verification lifecycle"
```

### Task 3: Enforce current consent and expose decision metadata

**Files:**
- Modify: `apps/verification/services.py`
- Modify: `apps/verification/views.py`
- Modify: `apps/verification/serializers.py`
- Modify: `apps/verification/tests_consent.py`
- Modify: `apps/verification/tests_security.py`
- Modify: `apps/verification/tests_zkp.py`

**Interfaces:**
- Consumes: `ConsentService.require_current_approved_consent`, `ConsentService.latest_decision`, `ConsentService.consent_summary`.
- Produces: consent endpoint response gains `consent_decision_id`, `decided_at`, `policy_version`; verification request serializer gains a read-only `consent` field returning the summary or `null`.

- [ ] **Step 1: Write the failing enforcement/API tests**

Append to `apps/verification/tests_consent.py`:

```python
from rest_framework.test import APIClient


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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_consent.ConsentEnforcementTests --verbosity 1`
Expected: FAIL on missing response keys / consent enforcement.

- [ ] **Step 3: Enforce in proof generation and verification**

In `apps/verification/services.py`:

- In `generate_and_verify_proof`, replace the `user_consented_at is None` guard with:
  ```python
  ConsentService.require_current_approved_consent(verification_request)
  ```
  Keep the preceding status check. In the challenge-regeneration lock block, replace `or locked_request.user_consented_at is None` with a consent check:
  ```python
  if locked_request.status != VerificationRequestStatus.APPROVED:
      raise InvalidStateTransition("User consent is required before proof generation.")
  ConsentService.require_current_approved_consent(locked_request)
  ```
- In `verify_request`, after the status check and before credential checks, replace the `user_consented_at is None` guard with:
  ```python
  ConsentService.require_current_approved_consent(verification_request)
  ```

- [ ] **Step 4: Expose decision metadata in the API**

In `apps/verification/views.py`, update `ConsentView.post` after the service call:

```python
decision = ConsentService.latest_decision(verification_request)
return Response(
    {
        "status": status_str,
        "consent_decision_id": str(decision.id),
        "decided_at": decision.decided_at,
        "policy_version": decision.policy_version,
    }
)
```

Add `from .consent_service import ConsentService` to the imports.

In `apps/verification/serializers.py`, add:

```python
from .consent_service import ConsentService
```

and on `VerificationRequestSerializer`:

```python
consent = serializers.SerializerMethodField()

def get_consent(self, obj):
    return ConsentService.consent_summary(obj)
```

Add `"consent"` to the `Meta.fields` list.

- [ ] **Step 5: Update tests that bypass consent recording**

In `apps/verification/tests_security.py` (`test_expired_credential_cannot_be_verified`), replace the manual `status`/`user_consented_at` update with:

```python
VerificationService.approve_request(req)
```

The credential-expiry lines can stay where they are; `approve_request` does not re-check the credential. Keep the `assertRaises(InvalidStateTransition)` assertion.

In `apps/verification/tests_zkp.py`, ensure any test that manually sets an approved request records a decision through `VerificationService.approve_request` or the consent endpoint. No test should rely on `user_consented_at` alone.

- [ ] **Step 6: Run the focused and full suites**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification --verbosity 1`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/verification/services.py apps/verification/views.py apps/verification/serializers.py apps/verification/tests_consent.py apps/verification/tests_security.py apps/verification/tests_zkp.py
git commit -m "feat: require policy-versioned consent for proofs"
```

### Task 4: Backfill legacy consent decisions

**Files:**
- Create: `apps/verification/migrations/0006_backfill_consent_decisions.py`
- Modify: `apps/verification/tests_consent.py`

**Interfaces:**
- Consumes: `VerificationRequest`, `ConsentDecision` via the migration's `apps` argument.
- Produces: `backfill_consent_decisions(apps, schema_editor)` that creates one `APPROVED` decision per existing `APPROVED`/`VERIFIED` request with `user_consented_at` set, using `policy_version="legacy-pre-ledger"`, `policy_hash=""`, `source="LEGACY_BACKFILL"`, `decided_at=request.user_consented_at`.

- [ ] **Step 1: Write the failing backfill test**

Append to `apps/verification/tests_consent.py`:

```python
import importlib

from django.apps import apps as django_apps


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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_consent.ConsentBackfillTests --verbosity 1`
Expected: FAIL with `ModuleNotFoundError` for the migration module.

- [ ] **Step 3: Implement the data migration**

Create `apps/verification/migrations/0006_backfill_consent_decisions.py`:

```python
from django.db import migrations


def backfill_consent_decisions(apps, schema_editor):
    VerificationRequest = apps.get_model("verification", "VerificationRequest")
    ConsentDecision = apps.get_model("verification", "ConsentDecision")

    requests = VerificationRequest.objects.filter(
        status__in=["APPROVED", "VERIFIED"],
        user_consented_at__isnull=False,
    ).iterator()

    rows = []
    for request in requests:
        rows.append(
            ConsentDecision(
                verification_request_id=request.pk,
                user_id=request.user_id,
                bank_id=request.bank_id,
                claim=request.claim,
                decision="APPROVED",
                decided_at=request.user_consented_at,
                policy_version="legacy-pre-ledger",
                policy_hash="",
                source="LEGACY_BACKFILL",
            )
        )
    ConsentDecision.objects.bulk_create(rows, batch_size=500)


class Migration(migrations.Migration):

    dependencies = [
        ("verification", "0005_alter_consentdecision_ordering"),
    ]

    operations = [
        migrations.RunPython(backfill_consent_decisions, migrations.RunPython.noop),
    ]
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_consent.ConsentBackfillTests --verbosity 1`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/verification/migrations/0006_backfill_consent_decisions.py apps/verification/tests_consent.py
git commit -m "feat: backfill legacy consent decisions"
```

### Task 5: Full regression, docs, and structure check

**Files:**
- Modify: `docs/ROADMAP.md`
- Modify: `docs/superpowers/specs/2026-12-12-consent-decision-ledger-design.md` (status line only)
- Verify: full test suite + smoke test

- [ ] **Step 1: Run the full Django suite**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test --verbosity 1`
Expected: PASS with no failures/errors.

- [ ] **Step 2: Run Django system and migration checks**

Run:
```bash
DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py check
DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py makemigrations --check --dry-run
```
Expected: `System check identified no issues` and `No changes detected`.

- [ ] **Step 3: Run the backend smoke flow against a migrated local database**

Run:
```bash
DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py migrate
DJANGO_SECRET_KEY=test DEBUG=True env/bin/python smoke-test.py
```
Expected: the smoke flow reports success, including the consent and proof steps, without consent errors.

- [ ] **Step 4: Update the roadmap and design status**

In `docs/ROADMAP.md`, add under Phase 4:

```markdown
- [x] Record consent decisions in an append-only, policy-versioned ledger
```

Change the design doc's `**Status:** Proposed` to `**Status:** Approved`.

- [ ] **Step 5: Commit**

```bash
git add docs/ROADMAP.md docs/superpowers/specs/2026-12-12-consent-decision-ledger-design.md
git commit -m "docs: record consent decision ledger"
```
