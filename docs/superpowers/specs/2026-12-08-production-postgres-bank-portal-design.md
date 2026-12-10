# Production PostgreSQL and Bank Portal Design

## Intent

Make the existing bank-operator workflow easier to use and configure IdentityAI to use PostgreSQL in production, without replacing the local SQLite database or implying that this prototype is production-certified for real identity verification.

## Current State

- `config/settings.py` defaults to SQLite and supports separate `DB_*` environment variables. `DEBUG` defaults to `False`, but a production database URL is not required.
- `psycopg` is already listed in `requirements.txt`; `.env.example` describes local SQLite settings.
- The bank portal supports login, ID-only customer search, request creation, a request list, and request details. Creating a request shows a delay before redirecting to the dashboard. Request status pages require manual refresh despite copy suggesting updates will appear.
- The search endpoint returns opaque user IDs only. This privacy behavior must remain unchanged.
- The README explicitly states that broader production identity/security controls are incomplete.

## Goals

- Use PostgreSQL for non-debug deployments through a single `DATABASE_URL`.
- Keep SQLite as the local-development default and preserve `db.sqlite3`; do not migrate or overwrite local data.
- Fail clearly when production configuration lacks a valid PostgreSQL database URL. Do not silently fall back to SQLite in production.
- Make the bank request lifecycle clearer and reduce unnecessary navigation/manual refresh.
- Keep customer lookup results opaque and preserve existing API routes and authentication.
- Replace `any` on the bank request data paths with small, accurate TypeScript types.
- Document production database configuration and migration commands without claiming that the identity-verification product is production-ready.

## Non-Goals

- Migrating existing SQLite data to PostgreSQL or provisioning a hosted database.
- Running PostgreSQL for local development or tests; local SQLite remains supported.
- Reworking customer-facing screens, bank authentication/token storage, or unrelated backend APIs.
- Returning names, emails, usernames, or other identifying attributes from bank search.
- Claiming production readiness for proof generation, identity-data storage, compliance, or access control.

## Approaches

### Database configuration

- **`DATABASE_URL` with a maintained URL parser (chosen):** one production setting is simple to provision in deployment environments and handles URL encoding correctly. Require a PostgreSQL scheme when `DEBUG=False`; use SQLite when debugging unless a URL is explicitly supplied. Keep database migrations an explicit deployment step.
- **Existing `DB_*` settings:** avoids a package change but requires operators to configure several fields separately and does not provide the requested one-value setup.
- **Force PostgreSQL in every environment:** rejected because it would require a local database service and disturb the established SQLite development workflow and local data.

### Bank portal

- **Focused refactor of the current bank flow (chosen):** use typed request/response data, route a newly created request directly to its detail page, and automatically refresh pending/approved request status while retaining a manual refresh control. This improves the current workflow without changing authorization or customer-data exposure.
- **Broad portal redesign or richer customer search results:** rejected for this iteration because the user selected the bank portal as the scope and explicitly chose to preserve opaque customer IDs.

## Selected Behavior

### Database

- Add `dj-database-url` as a runtime dependency.
- If `DATABASE_URL` is set, parse it through `dj-database-url`. In production (`DEBUG=False`), require it and reject non-PostgreSQL schemes with a clear `ImproperlyConfigured` error.
- When `DEBUG=True` and `DATABASE_URL` is absent, preserve the current SQLite configuration.
- Configure persistent connection health checks using Django-supported database options; do not silently catch connection failures.
- Keep `manage.py migrate` explicit. No startup migrations, SQLite data copy, schema changes, or secrets committed to source.
- Update `.env.example` comments and README production instructions with a placeholder PostgreSQL URL and the requirement to run migrations.

### Bank portal

- Keep bank search responses opaque (`id` only) and do not change the search endpoint.
- Add `BankRequestSummary` and `BankRequestDetail` response types in the frontend API layer and use them in the bank dashboard and detail pages.
- After successful request creation, navigate directly to that request's detail page instead of waiting two seconds and returning to the dashboard.
- On the detail page, refresh automatically every 10 seconds while the request is `PENDING` or `APPROVED`; stop polling for `VERIFIED`, `DENIED`, or `EXPIRED`. Keep the manual refresh action and cancel polling when the page unmounts or the status becomes terminal.
- Make the page's status copy accurately explain the automatic refresh behavior and retain clear loading/error states.

## Validation

- Unit-test database configuration for production PostgreSQL URL parsing, SQLite debug fallback, and failure on missing or non-PostgreSQL production URLs.
- Run the existing Django suite with `DEBUG=True` to ensure the SQLite development path remains compatible.
- Run frontend lint/build and verify the bank request flow in the browser, including immediate navigation, automatic polling, terminal-state stop, and manual refresh.
- Validate the database configuration against a PostgreSQL URL without exposing credentials. A live PostgreSQL connection can only be verified when a PostgreSQL service and authorized connection are available.

## Left to the Builder

- Use the smallest `dj-database-url` version constraint compatible with the existing pinned dependency policy.
- Select the exact connection lifetime value supported by the installed Django and URL-parser versions; preserve the explicit health-check behavior.
- Keep polling implementation simple and ensure it does not create overlapping requests or continue after unmount.
