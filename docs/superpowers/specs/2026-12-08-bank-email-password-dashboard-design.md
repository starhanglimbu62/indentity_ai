# Bank Email/Password Dashboard Design

## Intent

Make the local bank demo easy to use: an administrator creates a bank with an email and password, the bank signs into its dashboard with those credentials, and it can send a claim-verification request to a customer and see the resulting status.

## Why

Testing the current bank flow requires a bank code and API key. The frontend already has a bank dashboard and request screens, but login uses those integration credentials. A bank operator should be able to use familiar email/password credentials instead.

## Goals

- Keep bank creation restricted to administrators.
- Provision a bank-linked operator account with the bank so no separate user-linking step is needed.
- Allow the operator to sign in to the bank portal with email and password and use the existing dashboard.
- Remove bank-code and API-key requirements from the browser login and request flow.
- Keep requests scoped to the authenticated operator's active bank.
- Notify the customer in-app when the bank sends a request; allow the customer to review, consent or deny, and generate the proof through the existing flow.
- Let the bank dashboard show the persisted request status and verification result.

## Non-goals

- Public bank registration.
- Email or SMS notifications; the existing in-app notification is sufficient for this demo.
- Giving banks or their operators custody of customer identity credentials or raw identity data.
- Changing the consent and proof rules, claim types, or the underlying bank/customer request direction.
- Removing API-key authentication for server-to-server integrations.

## Constraints

- The existing `User.bank` relationship and `IsBankPrincipal` permission are the bank-operator identity boundary.
- A bank login must only succeed for a user linked to an active bank.
- Bank operator JWTs must be stored separately from customer JWTs in the browser so switching portals does not overwrite the other session.
- Bank request/search/detail/result endpoints must derive bank scope from the authenticated principal, never from a browser-supplied bank code.
- The internal bank code may remain for existing data and machine integrations, but administrators and bank operators need not enter it during provisioning or sign-in.

## Approaches

- **Provision one linked operator with the bank (chosen):** extend the existing admin-only provisioning request with operator email/password, create the bank and linked `User` atomically, and use bank-scoped JWT authentication for the portal. This matches the existing `User.bank` relationship and makes a disposable bank a single setup action.
- **Provision operators separately:** retain bank creation and add an admin-only operator-management endpoint. This is better for invitation/multiple-operator workflows but adds setup and UI complexity not needed for the testing goal.
- **Store a password on `Bank`:** avoid a user link and authenticate a bank model directly. This duplicates Django's password and JWT mechanisms and is rejected.

## Selected behavior

- Admin bank provisioning accepts bank name, operator email, and operator password. It generates an internal bank code and an API key for existing machine clients; the bank web portal does not use either value.
- Provisioning rejects an email already assigned to any account; it never reuses or links an existing customer/operator account.
- The bank login endpoint accepts email/password, authenticates the linked operator, and returns a JWT plus the bank identity needed by the dashboard. It rejects unlinked users, inactive operator accounts, and users whose bank is inactive.
- The bank portal stores its JWT separately from the customer JWT and uses it for bank-scoped search, request creation, request listing, and request detail.
- The bank request UI does not send `bank_code`; backend authorization derives the bank from the JWT.
- `VerificationService.create_request` continues to create the in-app notification. The customer reviews the notification, explicitly consents or denies, and generates a proof only after consent. The bank dashboard reads the resulting status.
- Customer identity credentials remain with the identity platform; bank operators receive only the claim and minimal request/result data.

## Implementation boundaries

- Backend: provisioning serializer/service and bank login response; ensure an operator account is linked atomically; preserve API-key authentication for integrations; exclude bank-linked operators from customer search results.
- Frontend: email/password bank login, separate bank-token storage, attach bank JWT to existing bank API calls, and remove bank-code/API-key fields and request payload data.
- Tests: provisioning creates a linked operator and rejects an email already in use; email/password login rejects bad credentials and inactive users/banks; JWT bank-scope enforcement; request creation and in-app notification; existing customer consent/proof flow remains usable.
- Documentation: update the API and local-testing instructions to show admin provisioning, bank login, request, customer consent, and bank result refresh.

## Left to the builder

- Use the smallest migration-free implementation where possible; avoid changing the existing `Bank` schema unless required for unique internal code generation.
- Preserve existing API-key authentication for server-to-server callers while ensuring the browser no longer depends on API-key or bank-code entry.
- Test both authentication success and rejection for invalid credentials or inactive/unlinked banks.
