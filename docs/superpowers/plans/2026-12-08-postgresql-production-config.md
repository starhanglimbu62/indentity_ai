# PostgreSQL Production Configuration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Configure production Django deployments to require PostgreSQL through `DATABASE_URL` while preserving the local SQLite database and workflow.

**Architecture:** Add a small, unit-testable database configuration helper using `dj-database-url`. `config.settings` will use PostgreSQL when configured and reject missing/non-PostgreSQL URLs outside debug mode; debug mode retains the existing SQLite fallback.

**Tech Stack:** Python 3.12+, Django 6.1, `dj-database-url`, psycopg 3, `unittest`.

**Spec:** `docs/superpowers/specs/2026-12-08-production-postgres-bank-portal-design.md`

## Global Constraints

- Production is `DEBUG=False` and must have a valid PostgreSQL `DATABASE_URL`.
- Keep SQLite as the local-development default; do not migrate or overwrite `db.sqlite3`.
- Database migrations remain an explicit deployment step; never run them at application startup.
- Do not commit credentials or add a live production database URL.
- Preserve existing local DB_* configuration compatibility.
- Do not claim a live PostgreSQL connection was verified when no PostgreSQL service is available.

## Review Focus

- Missing or blank `DATABASE_URL` in production must fail clearly; pin with `test_production_requires_database_url`.
- A SQLite or other non-PostgreSQL URL in production must fail instead of silently switching backends; pin with `test_production_rejects_non_postgresql_url`.
- Encoded credentials and PostgreSQL URL options must parse correctly; pin with `test_postgresql_url_preserves_encoded_credentials_and_options`.
- Debug mode with no URL must retain the existing SQLite path and local DB_* overrides; pin with `test_debug_mode_uses_existing_local_database_config`.
- Database config must set a 60-second connection lifetime and Django connection health checks; assert both in the PostgreSQL URL test.

---

### Task 1: Add and Test PostgreSQL Database Configuration

**Files:**
- Create: `config/database.py`
- Create: `config/tests/__init__.py`
- Create: `config/tests/test_database.py`
- Modify: `config/settings.py`
- Modify: `requirements.txt`

**Interfaces:**
- Produces `build_database_config(database_url: str | None, *, debug: bool, local_database: dict[str, object]) -> dict[str, object]`.
- With a URL, parse through `dj_database_url.parse(url, conn_max_age=60, conn_health_checks=True)`.
- When `debug` is false, require a URL and require its parsed `ENGINE` to be `django.db.backends.postgresql`.
- When `debug` is true and the URL is absent/blank, return the existing local database settings unchanged.

- [ ] **Step 1: Write failing tests** in `config/tests/test_database.py`:
  - `test_postgresql_url_preserves_encoded_credentials_and_options` asserts the PostgreSQL engine, decoded password, `sslmode`, `CONN_MAX_AGE == 60`, and `CONN_HEALTH_CHECKS is True`.
  - `test_debug_mode_uses_existing_local_database_config` asserts the supplied SQLite settings are returned unchanged.
  - `test_production_requires_database_url` asserts missing and blank URLs raise `ImproperlyConfigured`.
  - `test_production_rejects_non_postgresql_url` asserts a SQLite URL raises `ImproperlyConfigured`.
- [ ] **Step 2: Run the tests and confirm they fail** because `config.database` does not exist.

  Run: `env/bin/python -m unittest config.tests.test_database -v`

  Expected: import failure for `config.database`.
- [ ] **Step 3: Add `dj-database-url>=2.2,<4` to `requirements.txt`**, converting the existing UTF-16LE manifest to UTF-8 while preserving all current pins, then implement `build_database_config` in `config/database.py`. Wire `settings.py` to pass the current DB_* settings as the debug fallback and `DATABASE_URL` as the production source.
- [ ] **Step 4: Install the changed requirements and run the focused tests.**

  Run: `env/bin/python -m pip install -r requirements.txt`

  Expected: dependency installation succeeds.

  Run: `env/bin/python -m unittest config.tests.test_database -v`

  Expected: all four database configuration tests pass.
- [ ] **Step 5: Commit the configuration helper and tests.**

  ```bash
  git add config/database.py config/tests requirements.txt config/settings.py
  git commit -m "feat: require PostgreSQL configuration in production" \
    -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
  ```

### Task 2: Document Production Database Setup and Verify Compatibility

**Files:**
- Modify: `.env.example`
- Modify: `README.md`

**Interfaces:**
- Consumes: `DATABASE_URL` production configuration and the preserved debug SQLite fallback from Task 1.
- Produces: safe example configuration and deployment steps that run migrations explicitly.

- [ ] **Step 1: Document production environment configuration** with a placeholder PostgreSQL URL, required production secret/host settings, and `python manage.py migrate`; keep `.env.example`'s active local-development values on SQLite.
- [ ] **Step 2: Verify manifest parsing, configuration, and the full Django suite.**

  Run: `env/bin/python -m pip install --no-deps --dry-run -r requirements.txt`

  Expected: the UTF-8 requirements manifest parses successfully.

  Run: `DEBUG=True env/bin/python manage.py test`

  Expected: all Django tests pass against the local SQLite development path.

  Run: `DEBUG=False DJANGO_SECRET_KEY=test-only DATABASE_URL='postgresql://identityai:example@db.example:5432/identityai?sslmode=require' env/bin/python -c 'from config.settings import DATABASES; assert DATABASES["default"]["ENGINE"] == "django.db.backends.postgresql"; print("PostgreSQL settings configured")'`

  Expected: PostgreSQL settings load without connecting to or exposing credentials from a database service.
- [ ] **Step 3: Review the scoped diff** and run `git diff --check` on the changed configuration and documentation files. Leave the existing SQLite database untouched.
- [ ] **Step 4: Commit the setup documentation.**

  ```bash
  git add .env.example README.md
  git commit -m "docs: explain production PostgreSQL setup" \
    -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
  ```
