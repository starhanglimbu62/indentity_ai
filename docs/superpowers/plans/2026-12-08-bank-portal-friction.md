# Bank Portal Request Workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the bank operator's request workflow clearer and faster without exposing customer identity details or changing the backend API contract.

**Architecture:** Add typed bank-request API responses and a small pure status-polling helper. After creation, route directly to the new request; while its state is pending/approved, the detail page refreshes periodically and continues to offer manual refresh.

**Tech Stack:** Next.js 13, React 18, TypeScript, Node's built-in `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-08-production-postgres-bank-portal-design.md`

## Global Constraints

- Customer search results remain opaque IDs only; do not return or display names, emails, or usernames.
- Preserve existing bank authentication, API routes, and response fields.
- Auto-refresh every 10 seconds only for `PENDING` and `APPROVED`; stop for `VERIFIED`, `DENIED`, and `EXPIRED`.
- Keep manual refresh, loading states, and explicit error reporting.
- Do not add a new frontend test dependency.
- Keep the change limited to the bank request flow; do not redesign customer-facing screens.

## Review Focus

- Successful request creation must land directly on its detail page without an arbitrary delay; verify with the browser smoke test in Task 2.
- Only `PENDING` and `APPROVED` should be polled; pin with `test_should_poll_pending_and_approved` and `test_should_not_poll_terminal_statuses`.
- Polling must stop after terminal status and page unmount, without overlapping requests; verify in the browser smoke test.
- Search results must continue to render only opaque IDs even if extra fields appear in a response; verify with the browser's mocked search response.
- Null `verified_at` and all five status values must type-check; pin through the TypeScript build and typed fixtures in browser validation.

---

### Task 1: Type Bank Request API Data and Poll Eligibility

**Files:**
- Modify: `frontend/src/api/api.ts`
- Create: `frontend/src/lib/bankRequestPolling.mjs`
- Create: `frontend/tests/bankRequestPolling.test.mjs`

**Interfaces:**
- Produces:
  - `BankRequestStatus = "PENDING" | "APPROVED" | "DENIED" | "VERIFIED" | "EXPIRED"`.
  - `BankRequestSummary = { id: string; claim: string; status: BankRequestStatus; created_at: string; verified_at: string | null }`.
  - `BankRequestDetail = BankRequestSummary`.
  - `BankSearchResult = { id: string }`.
  - `BankRequestCreated = { id: string }`.
  - `shouldPollBankRequest(status: BankRequestStatus): boolean`, true only for `PENDING` and `APPROVED`.
- `getBankRequests(): Promise<BankRequestSummary[]>`, `getBankRequestDetail(id: string): Promise<BankRequestDetail>`, `searchUsers(query: string): Promise<BankSearchResult[]>`, and `createVerificationRequest(payload: { user_id: string; claim: string }): Promise<BankRequestCreated>` return typed API values.

- [ ] **Step 1: Write failing Node tests** in `frontend/tests/bankRequestPolling.test.mjs`:
  - `test_should_poll_pending_and_approved` asserts `true` for both active statuses.
  - `test_should_not_poll_terminal_statuses` asserts `false` for `DENIED`, `VERIFIED`, and `EXPIRED`.
- [ ] **Step 2: Run the tests and confirm they fail** because the helper does not exist.

  Run: `cd frontend && node --test tests/bankRequestPolling.test.mjs`

  Expected: module import failure.
- [ ] **Step 3: Implement `shouldPollBankRequest`** in `frontend/src/lib/bankRequestPolling.mjs` and add the request/status types and typed API return values to `frontend/src/api/api.ts`. Keep the helper dependency-free and export only the function needed by the detail page.
- [ ] **Step 4: Run the focused Node tests and TypeScript/Next build.**

  Run: `cd frontend && node --test tests/bankRequestPolling.test.mjs`

  Expected: both status tests pass.

  Run: `cd frontend && npm run build`

  Expected: build succeeds with the new API types.
- [ ] **Step 5: Commit the typed API and poll-status helper.**

  ```bash
  git add frontend/src/api/api.ts frontend/src/lib/bankRequestPolling.mjs frontend/tests/bankRequestPolling.test.mjs
  git commit -m "refactor: type bank request API data" \
    -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
  ```

### Task 2: Streamline Request Creation and Status Tracking

**Files:**
- Modify: `frontend/pages/bank/request.tsx`
- Modify: `frontend/pages/bank/requests/[id].tsx`
- Modify: `frontend/pages/bank/dashboard.tsx`

**Interfaces:**
- Consumes: the typed API operations and `shouldPollBankRequest` from Task 1.
- Produces: request creation navigates to `/bank/requests/{id}` immediately; detail data polls at 10-second intervals only while status is `PENDING` or `APPROVED`.
- Use `Pick<BankLoginResponse, "id" | "name"> | null` for cached bank identity and `BankRequestSummary[]` for dashboard request state; do not retain `any` for bank request data.

- [ ] **Step 1: Run the failing browser scenarios** with mocked bank API responses before changing the pages:
  - A successful create response does not yet navigate directly to the request detail.
  - A pending request does not yet trigger a second detail fetch after 10 seconds.
  - Search results containing `{id}` plus unexpected name/email fields must still render only the ID.
- [ ] **Step 2: Implement the request-page flow** to consume typed search/create responses, keep results ID-only, remove the two-second success timeout, and navigate directly to the returned request detail after success. Preserve visible error handling when creation fails.
- [ ] **Step 3: Implement typed detail/dashboard state and guarded polling** on the request detail page. Keep one poll in flight at a time, clear the timer on unmount/status change, retain the manual refresh button, and update the status copy to accurately describe the 10-second automatic refresh.
- [ ] **Step 4: Re-run the browser scenarios** and assert:
  - Creating a request navigates directly to the detail URL.
  - Search results containing `{id}` plus unexpected name/email fields display only the ID.
  - A `PENDING` response triggers another detail fetch after 10 seconds; changing the response to `VERIFIED` stops further polling.
  - Manual refresh still fetches immediately; navigating away stops future requests.
- [ ] **Step 5: Run frontend lint and production build.**

  Run: `cd frontend && npx next lint`

  Expected: no lint errors.

  Run: `cd frontend && npm run build`

  Expected: production build succeeds.
- [ ] **Step 6: Commit the bank portal workflow changes.**

  ```bash
  git add frontend/pages/bank/request.tsx 'frontend/pages/bank/requests/[id].tsx' frontend/pages/bank/dashboard.tsx
  git commit -m "feat: streamline bank verification tracking" \
    -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
  ```
