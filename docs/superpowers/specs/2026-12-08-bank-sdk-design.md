# Bank Integration SDK (V0.5) Design

## Intent

Give a bank backend developer a small, installable Python client for the existing IdentityAI bank APIs. The client should make the bank-to-server verification lifecycle usable without requiring callers to hand-build HTTP requests or handle API-key headers.

## Why

The roadmap lists V0.5 as “Bank integration + SDK,” but the repository currently has API endpoints and no SDK package. A server-side client is the smallest useful integration surface and keeps bank API keys out of browser code.

## Goals

- Add a locally installable Python package named `identityai-bank-sdk`, version `0.5.0`, supporting Python 3.12+.
- Use only the Python standard library; introduce no runtime dependencies.
- Provide a synchronous `BankClient` that sends the existing `X-Bank-API-Key` header and JSON requests.
- Wrap these existing operations:
  - Get authenticated bank info: `GET /api/banks/info/`.
  - Create a request: `POST /api/verification/request/`.
  - List bank requests: `GET /api/verification/bank-requests/`.
  - Get one bank request: `GET /api/verification/bank-requests/{id}/`.
  - Create a challenge: `POST /api/verification/{id}/challenge/`.
  - Submit a proof: `POST /api/verification/{id}/verify/`.
- Surface non-success API responses through a typed `BankAPIError` containing the HTTP status and parsed response payload. Let transport errors remain visible to the caller.
- Document local installation and a complete integration example using a provisioned test bank.

## Non-goals

- Creating/provisioning a bank or operator account through the SDK; provisioning remains administrator-only.
- Logging into the browser bank portal or using email/password; the SDK is server-to-server and uses a provisioned API key.
- Generating customer proofs or handling customer identity credentials.
- Adding or changing API endpoints, changing API-key authentication, or adding bank-code parameters.
- Webhook delivery, asynchronous clients, automatic retries, OpenAPI generation, or publishing to PyPI.

## Constraints

- The SDK must call the repository's existing routes and preserve their request/response payloads.
- Bank identity is derived from the API key; SDK calls must not accept or send a caller-supplied bank code.
- The API key must not be included in exception messages or logged by the SDK.
- Use the standard library only and support Python 3.12+.
- The existing dashboard email/password flow remains separate from the SDK.

## Approaches

- **Server-side Python package (chosen):** a small synchronous client under `sdk/identityai_bank_sdk`, installable from the repository. It aligns with the Django service and keeps secrets on trusted bank servers.
- **TypeScript/Node package:** a reasonable alternative for Node bank services, but less aligned with the backend stack and easier to bundle into a browser where API keys must not be exposed.
- **Generated multi-language SDKs:** useful after an OpenAPI contract exists, but requires schema and generation tooling beyond this V0.5 integration package.

## Selected behavior

- Package root: `sdk/`; local installation: `pip install ./sdk`.
- Public API: `BankClient(base_url, api_key, timeout=10.0)`, with methods `get_bank_info()`, `create_verification_request(user_id, claim="AGE_OVER_18")`, `list_verification_requests()`, `get_verification_request(request_id)`, `request_challenge(request_id)`, and `verify_request(request_id, proof, public_signals)`.
- Methods return decoded JSON values from the existing APIs without response reshaping; list endpoints remain lists. No SDK-level bank-code handling.
- `BankAPIError` exposes `status_code` and `payload`. A valid JSON error body is decoded; a non-JSON body is exposed as text, and an empty body as `None`. Its message must not expose the API key.
- Invalid JSON on a successful response raises Python's `json.JSONDecodeError`; network errors propagate from the standard library.
- Tests use a local HTTP test server to verify URL, method, API-key header, JSON body, parsed response, and error behavior without contacting external services.
- README documents administrator provisioning separately from API-key use and demonstrates creating a request, waiting for customer consent/proof, and reading the result.
- Mark the roadmap's V0.5 SDK deliverable complete only after package tests and full Django tests pass.

## Left to the builder

- Choose the simplest standard-library HTTP implementation that supports a configurable timeout and exposes HTTP error bodies.
- Keep response values as decoded JSON values rather than adding generated model classes; list endpoints remain lists, and the backend remains the source of the API contract.
- Do not add package publishing or CI release automation in this iteration.
