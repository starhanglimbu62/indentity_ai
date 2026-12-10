# Dummy Bank Verification Flow

## Intent

Let an administrator provision a disposable bank and use its generated API key to submit a verification request for testing the existing user-consent and proof flow.

## Goals and non-goals

- Document the admin-only bank provisioning endpoint and the API-key-authenticated request endpoint, including their required inputs and the one-time API-key response.
- Add a regression test that provisions a bank through the API and uses its generated key to create a request scoped to that bank.
- Do not add public or development-only bank registration, change bank permissions, or introduce a new verification lifecycle.

## Constraints

- `POST /api/banks/register/` remains admin-only.
- Bank API keys are disclosed only in the provisioning response and are hashed at rest.
- Verification request creation still requires an active user credential and explicit user consent before proof generation.

## Approaches

- **Admin-only provisioning (chosen):** use the existing protected endpoint and returned API key; document and test the flow. This preserves the current trust boundary and matches the existing bank credential model.
- **Development-only provisioning:** add a debug-gated endpoint for demos. This adds a second creation path and risks accidental exposure through misconfiguration.
- **Public self-service provisioning:** allow anyone to create a bank. This would weaken bank identity trust and is not appropriate for request verification.

## Implementation calls

Keep the change backend-focused. Update the README API flow with a concise provisioning and request example. Extend existing bank API tests so the issued API key is exercised against request creation, with a synthetic active credential and user. Existing proof, consent, and verification behavior remains unchanged.

## Left to the builder

Use the repository's existing Django test patterns and validate the focused bank and verification tests.
