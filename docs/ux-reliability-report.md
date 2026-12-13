# User and Bank Journey Reliability Report

**Assessment:** Local browser E2E follow-up  
**Disposition:** **NOT PRODUCTION READY**. The demo journey is now traversable, but current proof and identity assurance are insufficient for a real banking decision.

## Reliability changes completed

- Replaced the credentials screen's fabricated empty state with an authenticated, user-scoped credential API and a loading/error/empty/data UI. The serializer excludes credential hashes and source-document data.
- Added the credential's source verified document relation for newly issued credentials. Existing credentials remain unlinked when provenance cannot be established safely.
- Added an owner-authenticated proof-generation endpoint that requires an approved request, explicit consent, an active credential, and its linked verified source document with a DOB. It fails closed if these prerequisites or the prover are unavailable.
- Routed consent approval to a result/status screen with a deliberate proof-generation action. The result reflects persisted request state and never treats APPROVED as VERIFIED.
- Allowed the bank API's custom authentication header through CORS for the already configured frontend origins. The browser can now make its authenticated bank API calls.
- Aligned bank account selection with the API's reduced response and display only the account identifier. Bank dashboards and detail pages provide explicit status refresh controls.
- Removed a bank-detail label that expected fields absent from the intentionally minimal bank-scoped response.
- Removed copy claiming that proof generation is automatically in progress. Consent/result UI now calls out the mock identity integrations and missing proof-to-credential binding before the user approves.
- Bound the AGE_OVER_18 proof to the credential's verified source DOB through a MiMC commitment, and made verification reject mismatched commitments, request IDs, claims, and stale timestamps.
- Replaced mutable request-level consent with an append-only, policy-versioned `ConsentDecision` ledger required for proof generation and verification.
- Anchored credential issuance and revocation in an append-only, tamper-evident local trust ledger, with verification failing closed on invalid or revoked anchors.
- Added regression coverage for credential ownership/minimal fields, CORS preflight, consent-gated proof generation, source-DOB requirements, and the proof-to-bank-result API path.

## Remaining material risks

| Priority | Finding | Impact / required follow-up |
|---|---|---|
| Critical | OCR and NIDMC are mocks, so a VERIFIED result does not rest on an authoritative identity source. | The proof now binds age to the credential, but the credential still originates from mocked extraction/verification. Replace mocks with approved providers before any real decision. |
| High | Bank account search reveals whether a query matches, and the current user IDs are stable sequential database IDs. | Enables account discovery and cross-request correlation. Replace search with a consented, scoped, non-enumerable onboarding/identifier design before production. |
| High | Existing credentials have no source-document relation after the additive migration. | They remain usable for existing request paths but cannot use the new holder proof path; generation fails closed. Establish provenance before issuing/relinking historical credentials. |
| Medium | User access tokens and bank API keys are held in browser `sessionStorage`; access-token refresh/recovery was not exercised. | XSS can expose browser-held credentials, and expired sessions may fail without a smooth recovery path. Review token custody and implement/test expiry handling. |
| Medium | No automated browser E2E runner is declared. | Manual browser results are not repeatable in CI. Add a supported browser test framework only when the project adopts one and its dependency/tooling policy is agreed. |

Resolved since the original report: the DOB-to-credential binding gap and the mutable-consent gap. The proof is bound to a credential commitment, and consent is an immutable policy-versioned decision record.

## Decision

The full demo workflow now completes in a real browser and persists its result across bank-dashboard reload. This validates wiring and usability only. Do not market or deploy the result as a production-grade proof of a verified user's age until the mocked identity source is replaced and the remaining privacy gaps are closed.
