# Opaque Account Reference Design

**Status:** Approved
**Date:** 2026-12-13
**Scope:** Replace enumerateable bank subject lookup with a non-enumerable account reference.

## Intent

Banks currently create verification requests with a sequential integer `user_id`, and a
development-only `search-users/` endpoint can match names, emails, and usernames. Even
with search disabled, sequential IDs let a bank enumerate accounts and distinguish
"user exists" from "user has no credential" through different 404 messages. This is the
remaining High privacy finding in `docs/ux-reliability-report.md` and `P1-1` in
`docs/production-readiness-audit.md`.

The frontend already asks for an "Account ID" supplied through an approved enrollment
process. This change makes that identifier opaque and removes the directory surface.

## Goals

- Give every user a random, unique, non-enumerable `account_reference`.
- Let a bank create a request only by supplying that reference.
- Return one uniform not-found response whether the reference is unknown or the subject
  is ineligible, so the API is not an existence oracle.
- Remove the subject-search endpoint and its configuration.
- Expose the reference to the user so they can share it with a bank.
- Update the bank SDK, frontend, tests, and docs to the new contract.

## Non-goals

- Building an invitation or email-notification enrollment flow.
- Letting a bank search by name, email, username, phone, or any other attribute.
- Replacing the existing per-request consent requirement.
- Changing bank authentication or request authorization.

## Anti-goals

- Keeping the numeric `user_id` as a fallback request parameter.
- Keeping a "search only in DEBUG" path that can be re-enabled by configuration.
- A reference derived from the database PK, email, NID, or any reversible value.

## Constraints

- SQLite is the development database; PostgreSQL is the production target.
- Existing users must receive a reference during migration without collisions.
- Bank request creation must stay behind `IsBankPrincipal`.
- Verification requests still require an active credential at creation time.
- The reference must not appear in audit metadata or logs.

## Approaches

### A. Opaque per-user reference (chosen)

Add a random `account_reference` to `User`. The user shares it with the bank; the bank
submits it when creating a request. Remove search entirely.

- Smallest change, matches the existing frontend wording, and closes enumeration.
- Trade-off: the user must copy the reference to the bank.

### B. Email-invite with user approval

The bank submits an email, the API always returns the same accepted response, and the
matching user approves a bank-specific link before the bank can create requests.

- Strongest privacy and best discovery UX.
- Requires new link models, notification delivery, and an approval screen; a separate
  project.

### C. Consent-scoped directory

Search remains, but only over users who granted the requesting bank access.

- Keeps search convenience.
- Still exposes a directory to grantees and requires grant management UI.

Approach A was selected because the frontend and SDK already model a bank-supplied
account identifier, and it removes the enumeration surface without a new enrollment
subsystem.

## Design

### Model and migration

Add to `apps.accounts.User`:

```python
account_reference = models.UUIDField(
    default=uuid.uuid4,
    unique=True,
    editable=False,
    db_index=True,
)
```

Migration sequence, to avoid duplicate values on existing rows:

1. Add a nullable, non-unique `account_reference` field.
2. `RunPython` assigns a fresh `uuid.uuid4()` to each existing user.
3. Alter the field to `unique=True`, `null=False`, with `default=uuid.uuid4`.

### API contract

- `POST /api/accounts/register/` and `POST /api/accounts/login/` return
  `account_reference` instead of `user_id`.
- `GET /api/accounts/me/` (authenticated) returns `{"account_reference": "..."}`.
- `POST /api/verification/request/` accepts:

```json
{"account_reference": "6f1c...", "claim": "AGE_OVER_18"}
```

- The view resolves the reference to an active, non-staff user who is not a bank
  operator and has an active, unexpired credential. Unknown references, ineligible
  users, and users without a credential all return the same
  `404 {"error": "No eligible account found for this reference."}`.
- A malformed reference still returns the serializer's `400`.
- `GET /api/verification/search-users/` is removed. Requests to it return 404.
- `BANK_SUBJECT_SEARCH_ENABLED` is removed from settings and `.env.example`.

### User-facing exposure

- Frontend register/login types use `account_reference`.
- Dashboard fetches `/api/accounts/me/` and shows an "Account reference" card with the
  value and a copy control, explaining that the user shares it with a bank.
- The value is not written to browser storage beyond the current page state.

### SDK

`identityai-bank-sdk` 0.6.0 changes `create_verification_request` to accept
`account_reference: str` and sends that field. Tests and README examples are updated.

### Removed code

- `SearchUsersView`, its URL, and its frontend `searchUsers` wrapper and
  `BankSearchResult` type.
- The `BANK_SUBJECT_SEARCH_ENABLED` setting and environment documentation.

## Testing

- Model: references are generated, unique, and stable across saves.
- Accounts: register/login return `account_reference` and no `user_id`; `me` requires
  authentication and returns only the reference.
- Request creation: succeeds by reference; unknown reference and no-credential user
  return identical 404 bodies; non-bank callers receive 403; removed search route 404s.
- Migration backfill: every pre-existing user receives a distinct reference.
- SDK: request payload uses `account_reference`.
- Smoke test and Django suite pass.

## Rollout

The change is intentionally breaking for bank clients. Update the SDK version and the
README at the same time, then run the full Django suite, `manage.py check`,
`makemigrations --check --dry-run`, and the isolated smoke test.
