# Dummy Bank Verification Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Document and regression-test how an administrator provisions a dummy bank and uses its generated key to create a verification request.

**Architecture:** Keep the existing bank and verification APIs and authorization model. Add one API integration test that connects provisioning to request creation, and document the calls and key handling in the README.

**Tech Stack:** Django REST Framework, Django `TestCase`/`APIClient`, Markdown.

**Spec:** [2026-12-08-bank-dummy-verification-design.md](../specs/2026-12-08-bank-dummy-verification-design.md)

## Global Constraints

- `POST /api/banks/register/` remains admin-only.
- Bank API keys are disclosed only in the provisioning response and are hashed at rest.
- Verification request creation still requires an active user credential and explicit user consent before proof generation.
- Do not add public or development-only bank registration, change bank permissions, or introduce a new verification lifecycle.

## Review Focus

- Bank registration must remain admin-only and login/info must not re-disclose API keys; keep the existing assertions in `BankAuthAPITests.test_bank_registration_is_privileged_and_key_is_only_returned_once`.
- The request created with a provisioned key must be associated with that bank; assert the created request's bank relation in the new integration test.
- A request with an invalid bank key must remain unauthorized; assert HTTP 401 in the new integration test.
- A mismatched supplied `bank_code` must not create a request; assert HTTP 403 in the new integration test.
- Request creation without an active credential must not succeed; assert HTTP 404 in the new integration test.

---

### Task 1: Document and test dummy-bank request provisioning

**Files:**
- Modify: `apps/banks/tests.py`
- Modify: `README.md`

**Interfaces:**
- Consumes: `POST /api/banks/register/` with an admin-authenticated request; `POST /api/verification/request/` with `X-Bank-API-Key`.
- Produces: a test proving a key issued by the bank-registration API creates a request associated with that bank, and README instructions for the manual flow.

- [x] **Step 1: Add a regression test for provision-to-request**

Add `BankAuthAPITests.test_provisioned_bank_key_can_create_a_verification_request`. Create a synthetic user with an active `VerifiableCredential` and another without one; authenticate as the existing superuser and register a bank. Clear user authentication. Assert that an invalid `HTTP_X_BANK_API_KEY` yields HTTP 401, that the valid key with a mismatched `bank_code` yields HTTP 403, and that the valid key with the user lacking a credential yields HTTP 404. Then use the valid key and matching `bank_code` to POST the active-credential user's `user_id` and `claim: "AGE_OVER_18"` to `/api/verification/request/`. Assert HTTP 201 and that the persisted `VerificationRequest.bank` is the provisioned bank.

- [x] **Step 2: Run the focused test**

Run: `DEBUG=True env/bin/python manage.py test apps.banks.tests.BankAuthAPITests.test_provisioned_bank_key_can_create_a_verification_request`
Expected: PASS with the existing API behavior; if it fails, fix only issues required for this approved flow.

- [x] **Step 3: Document the provisioning and request calls**

In the README API Flow section, document admin-authenticated bank provisioning at `/api/banks/register/`, explain that `api_key` is returned once and must be kept securely, then show `POST /api/verification/request/` with `X-Bank-API-Key` and the required JSON fields. State that the target user needs an active credential and must consent before proof verification.

- [x] **Step 4: Run bank and verification tests**

Run: `python manage.py test apps.banks.tests apps.verification.tests_zkp`
Expected: all selected tests pass.

- [x] **Step 5: Review the final diff**

Run: `git diff --check && git diff -- apps/banks/tests.py README.md`
Expected: no whitespace errors; changes are limited to the approved integration test and workflow documentation.
