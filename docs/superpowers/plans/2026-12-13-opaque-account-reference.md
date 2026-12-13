# Opaque Account Reference Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace enumerateable bank subject lookup with a random, non-enumerable account reference and remove the subject-search surface.

**Architecture:** Add a unique UUID `account_reference` to `User`, expose it through the accounts API, and make bank request creation resolve that reference with one uniform not-found response. Remove the search endpoint and setting, then update the frontend, SDK, smoke test, and docs to the new contract.

**Tech Stack:** Django 6.1, Django REST Framework, SQLite/PostgreSQL, Next.js/TypeScript, Python `unittest`.

**Spec:** `docs/superpowers/specs/2026-12-13-opaque-account-reference-design.md`

## Global Constraints

- SQLite is the development database; PostgreSQL is the production target.
- `account_reference` is a random `uuid.uuid4()` value; never derive it from a PK, email, NID, or other user data.
- No numeric `user_id` fallback exists in the request-creation contract.
- Unknown reference, ineligible user, and missing credential return the exact same `404 {"error": "No eligible account found for this reference."}`.
- The reference must not be written to audit metadata or logs.
- Run Django tests with `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test`.
- Run SDK tests from `sdk/` with `../env/bin/python -m unittest discover -s tests -v`.
- Run frontend checks from `frontend/` with `./node_modules/.bin/tsc --noEmit` and `node --test tests/*.mjs`.

## Review Focus

- A valid reference for a staff or bank-operator account must not create a request; it returns the uniform 404.
- A valid reference for a user with no active, unexpired credential must return the same 404 body as an unknown reference.
- A malformed reference must return `400`, never a `500`.
- Users created before the migration must all receive distinct non-null references.
- `/api/verification/search-users/` must return `404` even when `DEBUG=True`, and no setting may re-enable it.

---

### Task 1: Add `account_reference` to `User`

**Files:**
- Modify: `apps/accounts/models.py`
- Create: `apps/accounts/migrations/0003_user_account_reference.py`
- Test: `apps/accounts/tests_account_reference.py`

**Interfaces:**
- Consumes: nothing.
- Produces: `User.account_reference: uuid.UUID`, generated on creation, unique, immutable through normal saves; migration backfills existing users.

- [ ] **Step 1: Write the failing tests**

Create `apps/accounts/tests_account_reference.py`:

```python
import importlib
import uuid

from django.test import SimpleTestCase, TestCase

from .models import User


class AccountReferenceModelTests(TestCase):
    def test_reference_is_a_generated_uuid(self):
        user = User.objects.create_user(
            username="ref-one",
            email="ref-one@example.com",
            password="pass",
        )

        self.assertIsInstance(user.account_reference, uuid.UUID)

    def test_references_are_unique_and_stable(self):
        first = User.objects.create_user(
            username="ref-two",
            email="ref-two@example.com",
            password="pass",
        )
        second = User.objects.create_user(
            username="ref-three",
            email="ref-three@example.com",
            password="pass",
        )

        self.assertNotEqual(first.account_reference, second.account_reference)
        original = first.account_reference
        first.first_name = "Changed"
        first.save(update_fields=["first_name"])
        first.refresh_from_db()
        self.assertEqual(first.account_reference, original)


class AccountReferenceBackfillTests(SimpleTestCase):
    def test_backfill_assigns_distinct_references_to_every_row(self):
        migration = importlib.import_module(
            "apps.accounts.migrations.0003_user_account_reference"
        )

        class Row:
            def __init__(self):
                self.account_reference = None

            def save(self, update_fields=None):
                pass

        rows = [Row(), Row(), Row()]

        class Manager:
            def filter(self, **kwargs):
                return self

            def iterator(self):
                return iter(rows)

        class FakeUser:
            objects = Manager()

        class FakeApps:
            def get_model(self, app_label, model_name):
                return FakeUser

        migration.assign_account_references(FakeApps(), None)

        references = [row.account_reference for row in rows]
        self.assertTrue(all(isinstance(value, uuid.UUID) for value in references))
        self.assertEqual(len(set(references)), len(references))
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.accounts.tests_account_reference -v 2`
Expected: FAIL with `AttributeError` or a missing-column error for `account_reference`.

- [ ] **Step 3: Add the model field**

In `apps/accounts/models.py`, add `import uuid` and the field:

```python
    account_reference = models.UUIDField(
        default=uuid.uuid4,
        unique=True,
        editable=False,
    )
```

- [ ] **Step 4: Create the three-step migration**

Create `apps/accounts/migrations/0003_user_account_reference.py`:

```python
import uuid

from django.db import migrations, models


def assign_account_references(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    for user in User.objects.filter(account_reference__isnull=True).iterator():
        user.account_reference = uuid.uuid4()
        user.save(update_fields=["account_reference"])


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0002_user_bank"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="account_reference",
            field=models.UUIDField(null=True),
        ),
        migrations.RunPython(
            assign_account_references,
            migrations.RunPython.noop,
        ),
        migrations.AlterField(
            model_name="user",
            name="account_reference",
            field=models.UUIDField(
                default=uuid.uuid4,
                editable=False,
                unique=True,
            ),
        ),
    ]
```

- [ ] **Step 5: Apply the migration and run the tests**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py migrate --noinput`
Then: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.accounts.tests_account_reference -v 2`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add apps/accounts/models.py apps/accounts/migrations/0003_user_account_reference.py apps/accounts/tests_account_reference.py
git commit -m "feat: add opaque account reference to users"
```

---

### Task 2: Expose the reference through the accounts API

**Files:**
- Modify: `apps/accounts/views.py`
- Modify: `apps/accounts/urls.py`
- Modify: `apps/accounts/tests.py`

**Interfaces:**
- Consumes: `User.account_reference` from Task 1.
- Produces: `POST /api/accounts/register/` and `POST /api/accounts/login/` return `account_reference` (string) and no `user_id`; `GET /api/accounts/me/` returns `{"account_reference": "<uuid>"}` for an authenticated user.

- [ ] **Step 1: Write the failing API tests**

Add to `apps/accounts/tests.py`:

```python
class AccountReferenceAPITests(APITestCase):
    def registration_payload(self):
        return {
            "legal_name": "Reference User",
            "username": "reference-user",
            "email": "reference-user@example.com",
            "password": "Strong-password-123",
        }

    def test_registration_returns_account_reference_and_not_user_id(self):
        response = self.client.post(
            reverse("register"),
            self.registration_payload(),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = User.objects.get(username="reference-user")
        self.assertEqual(
            response.data["account_reference"],
            str(user.account_reference),
        )
        self.assertNotIn("user_id", response.data)

    def test_login_returns_account_reference_and_not_user_id(self):
        user = User.objects.create_user(
            username="reference-user",
            email="reference-user@example.com",
            password="Strong-password-123",
        )

        response = self.client.post(
            reverse("login"),
            {"username": "reference-user", "password": "Strong-password-123"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["account_reference"],
            str(user.account_reference),
        )
        self.assertNotIn("user_id", response.data)

    def test_me_requires_authentication(self):
        response = self.client.get(reverse("account-me"))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_me_returns_only_the_account_reference(self):
        user = User.objects.create_user(
            username="reference-user",
            email="reference-user@example.com",
            password="Strong-password-123",
        )
        self.client.force_authenticate(user=user)

        response = self.client.get(reverse("account-me"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {"account_reference": str(user.account_reference)},
        )
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.accounts.tests.AccountReferenceAPITests -v 2`
Expected: FAIL because `account-me` does not resolve and responses still contain `user_id`.

- [ ] **Step 3: Add the `me` view**

In `apps/accounts/views.py`, import `IsAuthenticated` and add:

```python
class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(
            {"account_reference": str(request.user.account_reference)}
        )
```

Replace the `"user_id": user.id` entry in both `RegisterView` and `LoginView` responses with:

```python
                "account_reference": str(user.account_reference),
```

- [ ] **Step 4: Add the route**

In `apps/accounts/urls.py`, import `MeView` and add:

```python
    path(
        "me/",
        MeView.as_view(),
        name="account-me",
    ),
```

- [ ] **Step 5: Run the accounts tests**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.accounts -v 2`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/accounts/views.py apps/accounts/urls.py apps/accounts/tests.py
git commit -m "feat: expose opaque account reference in accounts API"
```

---

### Task 3: Create bank requests by account reference

**Files:**
- Modify: `apps/verification/serializers.py`
- Modify: `apps/verification/views.py`
- Modify: `apps/verification/tests_zkp.py`
- Modify: `apps/verification/tests_security.py`
- Modify: `apps/banks/tests.py`
- Modify: `smoke-test.py`

**Interfaces:**
- Consumes: `User.account_reference` from Task 1.
- Produces: `POST /api/verification/request/` accepts `{"account_reference": "<uuid>", "claim": "AGE_OVER_18"}` and returns `404 {"error": "No eligible account found for this reference."}` for every ineligible subject.

- [ ] **Step 1: Write the failing request-contract tests**

In `apps/verification/tests_security.py`, replace both `"user_id": self.user_b.id` payload entries with `"account_reference": str(self.user_b.account_reference)`, then add:

```python
    def test_unknown_reference_returns_uniform_not_found(self):
        self.client.force_authenticate(user=self.staff)

        response = self.client.post(
            "/api/verification/request/",
            {
                "bank_code": "TEST",
                "account_reference": "00000000-0000-4000-8000-000000000000",
                "claim": "AGE_OVER_18",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 404)
        self.assertEqual(
            response.data,
            {"error": "No eligible account found for this reference."},
        )

    def test_ineligible_subject_returns_the_same_not_found_body(self):
        user_without_credential = User.objects.create_user(
            username="no-credential",
            email="no-credential@example.com",
            password="pass",
        )
        self.client.force_authenticate(user=self.staff)

        missing_credential = self.client.post(
            "/api/verification/request/",
            {
                "bank_code": "TEST",
                "account_reference": str(user_without_credential.account_reference),
                "claim": "AGE_OVER_18",
            },
            format="json",
        )
        unknown_reference = self.client.post(
            "/api/verification/request/",
            {
                "bank_code": "TEST",
                "account_reference": "00000000-0000-4000-8000-000000000001",
                "claim": "AGE_OVER_18",
            },
            format="json",
        )

        self.assertEqual(missing_credential.status_code, 404)
        self.assertEqual(missing_credential.data, unknown_reference.data)

    def test_bank_operator_reference_returns_uniform_not_found(self):
        bank_operator = User.objects.create_user(
            username="bank-operator-target",
            email="bank-operator-target@example.com",
            password="pass",
            bank=self.bank,
        )
        VerifiableCredential.objects.create(
            user=bank_operator,
            credential_hash="bank-operator-credential",
        )
        self.client.force_authenticate(user=self.staff)

        response = self.client.post(
            "/api/verification/request/",
            {
                "bank_code": "TEST",
                "account_reference": str(bank_operator.account_reference),
                "claim": "AGE_OVER_18",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 404)
        self.assertEqual(
            response.data,
            {"error": "No eligible account found for this reference."},
        )

    def test_malformed_reference_is_rejected_without_server_error(self):
        self.client.force_authenticate(user=self.staff)

        response = self.client.post(
            "/api/verification/request/",
            {
                "bank_code": "TEST",
                "account_reference": "not-a-uuid",
                "claim": "AGE_OVER_18",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_security -v 2`
Expected: FAIL because the serializer still requires `user_id` and the view does not resolve references.

- [ ] **Step 3: Change the serializer**

In `apps/verification/serializers.py`, replace `user_id = serializers.IntegerField()` with:

```python
    account_reference = serializers.UUIDField()
```

- [ ] **Step 4: Resolve the reference with one uniform failure**

In `apps/verification/views.py`, add above `CreateVerificationRequestView`:

```python
ELIGIBLE_ACCOUNT_ERROR = "No eligible account found for this reference."
```

Replace the `User.objects.get(pk=...)` block and the credential lookup with:

```python
        target_user = User.objects.filter(
            account_reference=serializer.validated_data["account_reference"],
            is_staff=False,
            bank__isnull=True,
        ).first()

        credential = None
        if target_user is not None:
            credential = (
                VerifiableCredential.objects.filter(
                    user=target_user,
                    status=CredentialStatus.ACTIVE,
                    is_active=True,
                )
                .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=timezone.now()))
                .order_by("-issued_at")
                .first()
            )

        if target_user is None or credential is None:
            return Response(
                {"error": ELIGIBLE_ACCOUNT_ERROR},
                status=status.HTTP_404_NOT_FOUND,
            )
```

- [ ] **Step 5: Update the remaining callers**

- `apps/verification/tests_zkp.py`: change the request payload to `"account_reference": str(self.user.account_reference)`.
- `apps/banks/tests.py`: change every request payload's `"user_id": ...` to `"account_reference": str(<user>.account_reference)`, including the missing-credential case.
- `smoke-test.py`: change all three request payloads from `"user_id": user.id` to `"account_reference": str(user.account_reference)`.

- [ ] **Step 6: Run the verification, bank, and account tests**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_security apps.verification.tests_zkp apps.banks apps.accounts -v 2`
Expected: PASS.

- [ ] **Step 7: Run the smoke test**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python smoke-test.py`
Expected: exit 0 with every check passing.

- [ ] **Step 8: Commit**

```bash
git add apps/verification/serializers.py apps/verification/views.py apps/verification/tests_zkp.py apps/verification/tests_security.py apps/banks/tests.py smoke-test.py
git commit -m "feat: create bank requests by opaque account reference"
```

---

### Task 4: Remove subject search

**Files:**
- Modify: `apps/verification/views.py`
- Modify: `apps/verification/urls.py`
- Modify: `apps/verification/tests_security.py`
- Modify: `config/settings.py`
- Modify: `.env.example`
- Modify: `frontend/src/api/api.ts`

**Interfaces:**
- Consumes: the opaque reference contract from Task 3.
- Produces: no `SearchUsersView`, no `search-users/` route, no `BANK_SUBJECT_SEARCH_ENABLED` setting, and no frontend `searchUsers` helper.

- [ ] **Step 1: Replace the search tests with a removal test**

In `apps/verification/tests_security.py`, delete `test_bank_user_search_returns_only_an_opaque_user_id` and `test_bank_user_search_excludes_bank_operators`, then add:

```python
    @override_settings(DEBUG=True)
    def test_subject_search_endpoint_is_removed(self):
        self.client.force_authenticate(user=self.staff)

        response = self.client.get("/api/verification/search-users/?q=bob")

        self.assertEqual(response.status_code, 404)
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_security.VerificationSecurityTests.test_subject_search_endpoint_is_removed -v 2`
Expected: FAIL with `200` because the endpoint still exists.

- [ ] **Step 3: Remove the backend endpoint and setting**

- Delete the entire `SearchUsersView` class from `apps/verification/views.py`.
- Remove the now-unused `from django.conf import settings` and `from django.db import models` imports if no other reference remains (verify with `grep -n "settings\\.\\|models\\." apps/verification/views.py`).
- Remove the `search-users/` path from `apps/verification/urls.py` and its `SearchUsersView` import.
- Remove the `BANK_SUBJECT_SEARCH_ENABLED` block from `config/settings.py`.
- Remove `BANK_SUBJECT_SEARCH_ENABLED=True` and its comment from `.env.example`.

- [ ] **Step 4: Remove the frontend helper**

In `frontend/src/api/api.ts`:
- Delete the `BankSearchResult` type.
- Delete the `searchUsers` function.
- Remove `searchUsers` from the default `api` object.

- [ ] **Step 5: Run backend and frontend checks**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_security -v 2`
Expected: PASS.
Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add apps/verification/views.py apps/verification/urls.py apps/verification/tests_security.py config/settings.py .env.example frontend/src/api/api.ts
git commit -m "refactor: remove bank subject search"
```

---

### Task 5: Show the account reference in the frontend

**Files:**
- Modify: `frontend/src/api/api.ts`
- Modify: `frontend/pages/bank/request.tsx`
- Modify: `frontend/pages/dashboard/index.tsx`

**Interfaces:**
- Consumes: `GET /api/accounts/me/` from Task 2 and the request contract from Task 3.
- Produces: a dashboard card that displays the authenticated user's `account_reference`; the bank request form sends `account_reference`.

- [ ] **Step 1: Update the API types and client**

In `frontend/src/api/api.ts`:

```ts
export type AccountProfile = {
  account_reference: string;
};

export type RegisterResponse = {
  account_reference: string;
  access: string;
  refresh: string;
};
```

Change `createVerificationRequest` to:

```ts
export async function createVerificationRequest(payload: {
  account_reference: string;
  claim: string;
}): Promise<BankRequestCreated> {
  return request<BankRequestCreated>("/api/verification/request/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    bankAuth: true,
  });
}

export async function getAccountProfile(): Promise<AccountProfile> {
  return request<AccountProfile>("/api/accounts/me/", {
    method: "GET",
    auth: true,
  });
}
```

Add `getAccountProfile` to the default `api` object.

- [ ] **Step 2: Send the reference from the bank request page**

In `frontend/pages/bank/request.tsx`, change the payload key:

```tsx
      const result = await api.createVerificationRequest({
        account_reference: selectedUserId,
        claim: claim
      })
```

Update the label to `Account reference`, the placeholder to `Enter the customer account reference...`, and keep the existing enrollment hint.

- [ ] **Step 3: Display the reference on the dashboard**

In `frontend/pages/dashboard/index.tsx`, add state:

```tsx
  const [accountReference, setAccountReference] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
```

Add `api.getAccountProfile()` as a fourth call in the existing `Promise.allSettled` array and destructure it:

```tsx
      const [notificationsResult, requestsResult, credentialsResult, profileResult] =
        await Promise.allSettled([
          api.getNotifications(),
          api.getVerificationRequests(),
          api.getCredentials(),
          api.getAccountProfile(),
        ])
```

Handle it next to the other results:

```tsx
      if (profileResult.status === 'fulfilled') {
        setAccountReference(profileResult.value.account_reference)
      }
```

Insert this section after the hero `<section>` and before the `{error && ...}` block:

```tsx
        {!loading && accountReference && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-bold text-slate-900">Your account reference</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                  Share this reference with a bank so it can request your verification. It does not reveal your name, email, or identity data.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(accountReference)
                    setCopied(true)
                  } catch {
                    setCopied(false)
                  }
                }}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
              >
                {copied ? 'Copied' : 'Copy reference'}
              </button>
            </div>
            <p className="mt-4 break-all rounded-lg bg-slate-50 px-3 py-2 font-mono text-sm text-slate-800">
              {accountReference}
            </p>
          </section>
        )}
```

- [ ] **Step 4: Run the frontend checks**

Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.
Run: `cd frontend && node --test tests/*.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/api/api.ts frontend/pages/bank/request.tsx frontend/pages/dashboard/index.tsx
git commit -m "feat: show account reference in the user dashboard"
```

---

### Task 6: Update the bank SDK

**Files:**
- Modify: `sdk/identityai_bank_sdk/client.py`
- Modify: `sdk/pyproject.toml`
- Modify: `sdk/tests/test_client.py`

**Interfaces:**
- Consumes: the request contract from Task 3.
- Produces: `BankClient.create_verification_request(account_reference: str, claim: str = "AGE_OVER_18")`, sending `{"account_reference": account_reference, "claim": claim}`.

- [ ] **Step 1: Update the failing SDK test**

In `sdk/tests/test_client.py`, replace the request test body with:

```python
    def test_create_verification_request_uses_account_reference(self):
        self.server.response_body = b'{"id":"request-1","status":"PENDING"}'

        result = self.client.create_verification_request(
            "00000000-0000-4000-8000-000000000000"
        )

        self.assertEqual(result, {"id": "request-1", "status": "PENDING"})
        self._assert_request(
            "POST",
            "/api/verification/request/",
            {
                "account_reference": "00000000-0000-4000-8000-000000000000",
                "claim": "AGE_OVER_18",
            },
        )
```

- [ ] **Step 2: Run the SDK tests to verify they fail**

Run: `cd sdk && ../env/bin/python -m unittest discover -s tests -v`
Expected: FAIL because the client still sends `user_id`.

- [ ] **Step 3: Change the client signature and payload**

In `sdk/identityai_bank_sdk/client.py`:

```python
    def create_verification_request(
        self,
        account_reference: str,
        claim: str = "AGE_OVER_18",
    ) -> object:
        return self._request(
            "POST",
            "/api/verification/request/",
            {"account_reference": account_reference, "claim": claim},
        )
```

- [ ] **Step 4: Bump the SDK version**

In `sdk/pyproject.toml`, change `version = "0.5.0"` to `version = "0.6.0"`.

- [ ] **Step 5: Run the SDK tests**

Run: `cd sdk && ../env/bin/python -m unittest discover -s tests -v`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add sdk/identityai_bank_sdk/client.py sdk/pyproject.toml sdk/tests/test_client.py
git commit -m "feat(sdk): create requests by account reference"
```

---

### Task 7: Update documentation and readiness reports

**Files:**
- Modify: `README.md`
- Modify: `docs/production-architecture.md`
- Modify: `docs/ROADMAP.md`
- Modify: `docs/production-readiness-audit.md`
- Modify: `docs/ux-reliability-report.md`

**Interfaces:**
- Consumes: all prior tasks.
- Produces: documentation that matches the shipped contract and no longer claims bank search reveals account existence.

- [ ] **Step 1: Update the README API examples**

Replace the curl payload with:

```bash
  -d '{"account_reference":"<CUSTOMER_ACCOUNT_REFERENCE>","claim":"AGE_OVER_18"}'
```

Replace the surrounding sentence "use the bank JWT and an active customer's user ID" with "use the bank JWT and an active customer's account reference". The user obtains the reference from their dashboard.

Replace the SDK example with:

```python
request = client.create_verification_request(
    account_reference="<CUSTOMER_ACCOUNT_REFERENCE>"
)
```

- [ ] **Step 2: Update architecture and roadmap**

In `docs/production-architecture.md`, change the bank-principal bullet to say the principal must be authenticated independently of any client-supplied bank code or subject identifier, and that subjects are addressed by an opaque `account_reference`.

In `docs/ROADMAP.md`, add under the bank integration phase:

```markdown
- [x] Replace enumerable bank subject IDs with opaque account references
```

- [ ] **Step 3: Update the readiness reports**

In `docs/production-readiness-audit.md`:
- Add a short note in the 2026-12-13 hardening section that bank subjects are addressed by an opaque reference and the search endpoint/setting were removed.
- Update the `P1-1` row or the P1 notes to mark subject enumeration resolved, while leaving pre-consent identity disclosure controls as the remaining concern if any.

In `docs/ux-reliability-report.md`:
- Remove the High finding "Bank account search reveals whether a query matches..." from the remaining-risks table.
- Add the opaque-reference change to the "Reliability changes completed" list.
- Keep the mocked-identity-source finding as Critical.

- [ ] **Step 4: Verify no stale references remain**

Run: `grep -rn "search-users\|BANK_SUBJECT_SEARCH\|user_id" README.md docs sdk --include=*.md --include=*.py | grep -v superpowers`
Expected: no results for `search-users` or `BANK_SUBJECT_SEARCH`; any remaining `user_id` refers to internal model fields or unrelated migrations.

- [ ] **Step 5: Commit**

```bash
git add README.md docs/production-architecture.md docs/ROADMAP.md docs/production-readiness-audit.md docs/ux-reliability-report.md
git commit -m "docs: document opaque account references"
```

---

### Task 8: Final verification

**Files:** none.

**Interfaces:** none.

- [ ] **Step 1: Run the full Django suite**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test`
Expected: all tests pass.

- [ ] **Step 2: Run Django system checks and migration drift check**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py check`
Expected: no issues.
Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py makemigrations --check --dry-run`
Expected: `No changes detected`.

- [ ] **Step 3: Run the SDK and frontend checks**

Run: `cd sdk && ../env/bin/python -m unittest discover -s tests -v`
Expected: PASS.
Run: `cd frontend && ./node_modules/.bin/tsc --noEmit && node --test tests/*.mjs`
Expected: no type errors and passing tests.

- [ ] **Step 4: Run the isolated smoke test**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python smoke-test.py`
Expected: exit 0 with every check passing.

- [ ] **Step 5: Confirm the working tree is clean**

Run: `git status --short`
Expected: no output.
