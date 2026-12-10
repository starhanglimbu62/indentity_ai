# Bank Email/Password Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an administrator provision a bank login and let its operator use email/password to send customer verification requests and view their results in the bank dashboard.

**Architecture:** Reuse the existing `User.bank` relationship and bank-scoped JWT permission path. Provision a linked operator atomically with the bank, authenticate that operator with email/password, and have the frontend use a bank-specific JWT slot while leaving API-key authentication available for server-to-server callers.

**Tech Stack:** Django REST Framework, SimpleJWT, Next.js/React/TypeScript, existing Django and Next.js test/build tools.

**Spec:** [2026-12-08-bank-email-password-dashboard-design.md](../specs/2026-12-08-bank-email-password-dashboard-design.md)

## Global Constraints

- Keep bank creation restricted to administrators.
- A bank login must only succeed for a user linked to an active bank.
- Bank operator JWTs must be stored separately from customer JWTs in the browser so switching portals does not overwrite the other session.
- Bank request/search/detail/result endpoints must derive bank scope from the authenticated principal, never from a browser-supplied bank code.
- The internal bank code may remain for existing data and machine integrations, but administrators and bank operators need not enter it during provisioning or sign-in.
- Email or SMS notifications are out of scope; use the existing in-app notification.
- Do not give banks custody of customer identity credentials or raw identity data.
- Preserve API-key authentication for server-to-server integrations.

## Review Focus

- An operator email already used by any account must be rejected; add an assertion to the duplicate-email provisioning test.
- Invalid credentials, unlinked users, inactive operators, and inactive banks must not yield bank JWTs; add rejection assertions to bank login tests.
- Bank JWTs must not expose another bank's requests; assert bank-scoped list/detail behavior in the authenticated request integration test.
- Bank operators must not appear in customer search results; assert this in the bank search test.
- A new request must notify only its target customer and remain consent-gated; assert the in-app notification and preserve existing consent/proof tests.

---

### Task 1: Provision bank operators and authenticate bank-scoped requests

**Files:**
- Modify: `apps/banks/serializers.py`
- Modify: `apps/banks/services.py`
- Modify: `apps/banks/views.py`
- Modify: `apps/banks/tests.py`
- Modify: `apps/verification/views.py`
- Modify: `apps/verification/tests_security.py`

**Interfaces:**
- Consumes: admin-authenticated `POST /api/banks/register/` with `{name, email, password, webhook_url?}`; bank `POST /api/banks/login/` with `{email, password}`.
- Produces: provisioning returns `{id, name, email, is_active, api_key}` without a `bank_code` or password; bank login returns `{id, name, access, refresh}` without a bank code or API key; the JWT authenticates existing bank-scoped endpoints.

- [x] **Step 1: Write failing provisioning and login tests**

Add tests that provision without `bank_code`, verify the linked `User` has the normalized email, a hashed password, and the correct `bank`, and confirm the response omits both password and `bank_code`. Assert duplicate email is rejected and unauthenticated provisioning remains forbidden. Add bank login tests for valid email/password and rejected bad password, unlinked user, inactive operator, and inactive bank; assert login returns exactly the bank identity and JWT fields without bank code or API key.

- [x] **Step 2: Run the targeted tests and confirm expected failures**

Run: `DEBUG=True env/bin/python manage.py test apps.banks.tests`
Expected: new tests fail because provisioning does not accept or create operator credentials and bank login does not issue JWTs.

- [x] **Step 3: Implement atomic operator provisioning and email/password login**

In `apps/banks/services.py`, preserve the existing API-key-only service path and add a transactional provisioning operation that generates a unique internal bank code, creates the bank, then creates one linked operator with an internal username derived from that code. Normalize email, enforce password length of at least 8 characters, reject duplicate email rather than linking an existing account, and return no operator password. In `apps/banks/serializers.py` and `apps/banks/views.py`, accept name/email/password, keep `IsAdminUser`, and make `POST /api/banks/login/` issue SimpleJWT access/refresh tokens only for an active linked operator and active bank.

- [x] **Step 4: Run bank tests and verify they pass**

Run: `DEBUG=True env/bin/python manage.py test apps.banks.tests`
Expected: all bank tests pass, including the existing API-key authentication and login-related coverage updated for the email/password contract.

- [x] **Step 5: Test bank JWT request, notification, and search isolation**

Add a test that signs in with the provisioned operator, creates a request without `bank_code`, and asserts the request belongs to that bank and creates an in-app notification for only the target customer. Assert the same token cannot list another bank's request. Add a search test showing a bank-linked operator is not returned as a customer. Update `SearchUsersView` to exclude users with `bank_id` when required by these tests.

- [x] **Step 6: Run focused bank and verification tests**

Run: `DEBUG=True env/bin/python manage.py test apps.banks.tests apps.verification.tests_security apps.verification.tests_zkp`
Expected: all selected tests pass; existing consent and proof behavior remains unchanged.

### Task 2: Use bank email/password in the portal and document the demo

**Files:**
- Modify: `frontend/src/api/api.ts`
- Modify: `frontend/pages/bank/index.tsx`
- Modify: `frontend/pages/bank/login.tsx`
- Modify: `frontend/pages/bank/dashboard.tsx`
- Modify: `frontend/pages/bank/request.tsx`
- Modify: `frontend/pages/bank/requests/[id].tsx`
- Modify: `README.md`

**Interfaces:**
- Consumes: Task 1 bank login response `{id, name, access, refresh}` and bank-scoped JWT APIs.
- Produces: email/password bank login, browser bank API calls authenticated with a separate bank JWT, request submission without a bank code, and documented local test steps.

- [x] **Step 1: Update frontend bank API contracts**

Change `bankLogin` to send `{email, password}` and type its response with `id`, `name`, `access`, and `refresh`. Change the shared `bankAuth` request path to attach `Authorization: Bearer <bank_access>` from the `bank_access` session-storage key, without changing customer `access`/`refresh` handling or API-key authentication on the backend.

- [x] **Step 2: Update bank login and portal session handling**

Replace the bank-code/API-key inputs on `/bank/login` with email/password fields. Store bank identity in the existing `bank` key and tokens in `bank_access` and `bank_refresh`. Require the bank access token on bank portal, dashboard, request, and detail pages; clear only bank session keys on logout.

- [x] **Step 3: Remove bank code from bank request UI**

Update `/bank/request` to submit only `user_id` and `claim`; continue using the existing search and request APIs. Verify the dashboard and request-detail pages load using the bank JWT through the shared API wrapper.

- [x] **Step 4: Document admin provisioning and the user journey**

Update the README API/testing guidance with an administrator provisioning example using bank name/email/password, bank email/password sign-in, request creation from the dashboard, customer in-app notification/consent/proof, and bank result refresh. Explain that bank codes/API keys are not needed in the web portal and that email/SMS delivery is not part of this demo.

- [x] **Step 5: Build the frontend**

Run: `cd frontend && npm run build`
Expected: the Next.js production build completes successfully.

### Final verification

- [x] Run the full Django test suite: `DEBUG=True env/bin/python manage.py test`
- [x] Run `git diff --check -- <changed source files>` and inspect the diff for bank-code/API-key removal from the browser login, separate bank/customer token handling, bank-scoped authorization, and preservation of pre-existing unrelated worktree changes. The whole-worktree check also reports whitespace in generated `frontend/.next` output.
