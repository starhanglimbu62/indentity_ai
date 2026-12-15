<div align="center">

# 🛡️ IdentityAI

### Privacy-Preserving Digital Identity Verification Infrastructure

**Verify identity once. Prove what matters. Reveal only what is necessary.**

<p align="center">
  <img src="https://img.shields.io/badge/Status-Active%20Development-2563EB?style=for-the-badge" alt="Status"/>
  <img src="https://img.shields.io/badge/Version-v0.4.2-0F172A?style=for-the-badge" alt="Version"/>
  <img src="https://img.shields.io/badge/Python-3.12+-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python"/>
  <img src="https://img.shields.io/badge/Django-5.x-092E20?style=for-the-badge&logo=django&logoColor=white" alt="Django"/>
  <img src="https://img.shields.io/badge/Next.js-TypeScript-000000?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js"/>
</p>

<p align="center">
  <img src="https://skillicons.dev/icons?i=python,django,ts,nextjs,react,tailwind,postgres,redis,docker,kubernetes,kafka&perline=11" alt="Technology Stack"/>
</p>

<br/>

> **IdentityAI is being built as a privacy-first identity verification platform for banks and financial institutions.**

</div>

---

## ✦ The Problem

Traditional KYC workflows repeatedly move sensitive identity information between users, banks, and service providers.

A bank asking:

> "Is this customer over 18?"

should not necessarily need access to:

* the customer's citizenship document
* NID number
* date of birth
* address
* identity photograph
* the user's complete identity credential

IdentityAI is designed around **claim-based verification and minimum disclosure**.

---

# ◈ The Core Idea

```text
                     IDENTITYAI
                         │
                         ▼
                 ┌───────────────┐
                 │     USER      │
                 └───────┬───────┘
                         │
                   Identity Document
                         │
                         ▼
                 ┌───────────────┐
                 │      KYC      │
                 │   PROCESSING  │
                 └───────┬───────┘
                         │
             ┌───────────┼───────────┐
             │           │           │
             ▼           ▼           ▼
            OCR      Verification  Validation
             │           │           │
             └───────────┼───────────┘
                         │
                         ▼
                 ┌───────────────┐
                 │   CREDENTIAL  │
                 │     ACTIVE    │
                 └───────┬───────┘
                         │
                  Bank requests claim
                         │
                         ▼
                 ┌───────────────┐
                 │ USER CONSENT  │
                 └───────┬───────┘
                         │
                         ▼
                 ┌───────────────┐
                 │  VERIFICATION │
                 └───────┬───────┘
                         │
                         ▼
                 ┌─────────────────┐
                 │ verified: true  │
                 │ timestamp       │
                 └─────────────────┘
```

The important distinction is:

```text
Traditional KYC
────────────────────────────────

Bank ← Full identity information


IdentityAI
────────────────────────────────

Bank ← Only the required verification result
```

---

# 🔐 Privacy by Design

Privacy is not an additional feature of IdentityAI.

It is the architectural constraint around which the system is being built.

### Minimum disclosure

A bank should receive only what its verification request requires.

Example:

```json
{
  "verified": true,
  "timestamp": "2026-08-13T18:00:00Z",
  "verification_id": "VER-8E12A1"
}
```

Not:

```json
{
  "verified": true,
  "nid": "...",
  "dob": "...",
  "address": "...",
  "document": "..."
}
```

### Explicit consent

Every bank verification request requires active user approval.

```text
PENDING
   │
   ▼
APPROVED
   │
   ▼
VERIFIED
```

This transition must never be bypassed.

### Temporary document processing

Identity documents are treated as processing data.

```text
UPLOAD
   ↓
PROCESS
   ↓
VERIFY
   ↓
DELETE RAW DOCUMENT
```

### Separation of identity and verification

Identity establishment and bank verification are separate operations.

```text
One-time KYC
     ↓
Reusable credential
     ↓
Repeated claim verification
```

---

# 🧠 System Architecture

IdentityAI currently uses a **modular Django monolith**.

This is deliberate.

The system is being designed with service boundaries first, while avoiding premature operational complexity from immediately deploying multiple independent microservices.

```text
                         ┌──────────────────────┐
                         │       Next.js        │
                         │       Frontend       │
                         └──────────┬───────────┘
                                    │
                              HTTPS / REST
                                    │
                                    ▼
                         ┌──────────────────────┐
                         │     Django REST      │
                         │         API          │
                         └──────────┬───────────┘
                                    │
              ┌─────────────────────┼─────────────────────┐
              │                     │                     │
              ▼                     ▼                     ▼
       ┌─────────────┐       ┌─────────────┐       ┌─────────────┐
       │  Accounts   │       │  Identity   │       │ Verification│
       │    App      │       │    App      │       │    App      │
       └─────────────┘       └──────┬──────┘       └─────────────┘
                                    │
                                    ▼
                         ┌──────────────────────┐
                         │    Identity Layer    │
                         ├──────────────────────┤
                         │ Document             │
                         │ Preprocessing        │
                         │ OCR                  │
                         │ Extraction           │
                         │ Validation           │
                         │ NIDMC                │
                         │ Credential           │
                         └──────────────────────┘
```

---

# 🧩 Service Boundaries

The identity pipeline is deliberately split into replaceable services.

```text
DocumentService
      │
      ▼
PreprocessingService
      │
      ▼
OCRService
      │
      ▼
IdentityExtractionService
      │
      ▼
IdentityValidationService
      │
      ▼
NIDMCService
      │
      ▼
CredentialService
```

This allows development implementations to be replaced independently.

OCR providers can be selected with `IDENTITY_OCR_PROVIDER`:

- `mock` (default): deterministic demo extraction
- `document_text`: structured text/JSON/PDF text extraction
- `tesseract`: real image OCR using Tesseract and Pillow
- `surya`: state-of-the-art document OCR via [Surya](https://github.com/datalab-to/surya)

For `tesseract`, install `tesseract-ocr` and Poppler (`pdftotext`, `pdftoppm`)
on the host or container:

```bash
sudo apt-get install -y tesseract-ocr poppler-utils
./env/bin/python -m pip install -r requirements.txt
```

For `surya`, the Python client is installed with `requirements.txt`, but Surya also
needs an inference backend (vLLM on an NVIDIA GPU, or `llama-server` from
llama.cpp on CPU/Apple Silicon). Point the client at a running server, or let it
auto-spawn one:

```bash
# Attach to an existing OpenAI-compatible Surya server
export SURYA_INFERENCE_URL=http://127.0.0.1:8000/v1
# Optional: pin the backend and language/PDF limits
export SURYA_INFERENCE_BACKEND=llamacpp
export IDENTITY_OCR_PROVIDER=surya
export IDENTITY_OCR_MAX_PAGES=3
export IDENTITY_OCR_PDF_DPI=200
```

If Surya or its backend is unavailable, extraction falls back to
`document_text`; unreadable scans still fail validation instead of passing.
Note the Surya model weights use a modified OpenRAIL-M license (free for
research, personal use, and startups under $5M funding/revenue); review the
[license](https://github.com/datalab-to/surya#commercial-usage) before
production use.

Unreadable scans remain fail-safe: missing fields or OCR confidence below
`0.75` mark the document as failed and prevent credential issuance.

---

# 📦 Repository Structure

```text
IdentityAI/
│
├── apps/
│   │
│   ├── accounts/
│   │   ├── models.py
│   │   ├── serializers.py
│   │   ├── views.py
│   │   └── urls.py
│   │
│   ├── identity/
│   │   ├── models.py
│   │   ├── serializers.py
│   │   ├── views.py
│   │   ├── urls.py
│   │   └── services/
│   │       ├── document.py
│   │       ├── preprocessing.py
│   │       ├── ocr.py
│   │       ├── extraction.py
│   │       ├── validation.py
│   │       ├── nidmc.py
│   │       └── credential.py
│   │
│   ├── verification/
│   │   ├── models.py
│   │   ├── serializers.py
│   │   ├── views.py
│   │   └── services.py
│   │
│   ├── banks/
│   │   ├── models.py
│   │   ├── serializers.py
│   │   ├── views.py
│   │   └── services.py
│   │
│   └── audit/
│       ├── models.py
│       └── services.py
│
├── config/
│   ├── settings.py
│   ├── urls.py
│   ├── asgi.py
│   └── wsgi.py
│
├── frontend/
│
├── docs/
│   ├── ARCHITECTURE.md
│   └── ROADMAP.md
│
├── manage.py
├── requirements.txt
└── README.md
```

---

# 🛠️ Technology Stack

<div align="center">

| Layer                     | Technology                                                                                                                                                                                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Backend**               | ![Python](https://img.shields.io/badge/Python-3776AB?logo=python\&logoColor=white) ![Django](https://img.shields.io/badge/Django-092E20?logo=django\&logoColor=white) ![DRF](https://img.shields.io/badge/DRF-A30000?logo=django\&logoColor=white)                   |
| **Frontend**              | ![Next.js](https://img.shields.io/badge/Next.js-000000?logo=next.js\&logoColor=white) ![React](https://img.shields.io/badge/React-61DAFB?logo=react\&logoColor=black) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript\&logoColor=white) |
| **Styling**               | ![Tailwind](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss\&logoColor=white)                                                                                                                                                                      |
| **Database**              | ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql\&logoColor=white)                                                                                                                                                                       |
| **OCR**                   | Tesseract · Pillow · pytesseract · Poppler                                                                                                                                                                                                                           |
| **Authentication**        | JWT · SimpleJWT                                                                                                                                                                                                                                                      |
| **Future Infrastructure** | Kafka · Redis · Celery · MinIO · Kubernetes                                                                                                                                                                                                                          |
| **Future Trust Layer**    | Hyperledger Fabric · ZKP                                                                                                                                                                                                                                             |

</div>

---

# 🚀 Current Release

<div align="center">

## V0.4.2 — Privacy-Preserving Age Verification

`Consent-First · Zero-Knowledge Proofs · Minimal Disclosure`

</div>

### V0.1

* Authentication
* Registration
* Login
* User dashboard
* Identity verification UI
* Consent flow
* Bank verification prototype
* Verification result

### V0.2 (KYC Document Processing)

* Secure document upload
* File validation
* Temporary document processing
* Image preprocessing
* OCR abstraction
* Identity extraction
* Extracted-data validation
* NIDMC verification boundary
* Credential creation
* Document deletion
* Audit event logging
* Failure analysis and remediation guidance

### V0.3 (Privacy-Preserving Verification)

* Zero-knowledge proof infrastructure (Circom + SnarkJS)
* AGE_OVER_18 claim circuit
* Challenge-based proof generation
* Proof verification and validation
* Challenge expiration enforcement
* Replay prevention
* Explicit user consent enforcement

### V0.4 (Bank Integration)

* Bank registration and onboarding
* Bank authentication (JWT)
* Verification request lifecycle
* Consent approval API
* Proof submission endpoint
* Minimal-disclosure verification results
* Request expiry enforcement
* Audit trail for verification flow

---

# 🗺️ Roadmap

```text
                    IDENTITYAI ROADMAP

 V0.1 ────────────────► V0.2
  │                      │
  │                      ├── Document Upload
  ├── Authentication     ├── OCR
  ├── Dashboard          ├── Extraction
  ├── Consent            ├── Validation
  └── Basic Flow         ├── KYC Pipeline
                         └── Audit
                                │
                                ▼
                         V0.3
                         Real Identity
                         Verification
                                │
                                ▼
                         V0.4
                         ZKP + Verifiable
                         Credentials
                                │
                                ▼
                         V0.5
                         Bank Integration
                         + SDK
                                │
                                ▼
                         V0.6
                         PostgreSQL
                         Redis
                         Celery
                                │
                                ▼
                         V0.7
                         Kafka
                         Fabric
                         Multi-Bank
                         Infrastructure
```

### Version roadmap

| Version | Focus                           | Status |
| ------- | ------------------------------- | ------ |
| `V0.1`  | Core UI + verification flow     | ✅      |
| `V0.2`  | KYC document processing         | ✅      |
| `V0.3`  | Privacy-preserving ZKP flow     | ✅      |
| `V0.4`  | Bank integration & lifecycle    | ✅      |
| `V0.5`  | Bank integration + SDK          | ✅      |
| `V0.6`  | Production infrastructure       | ⏳      |
| `V0.7`  | Distributed multi-bank platform | ⏳      |

---

# ⚙️ Local Development

## Requirements

* Python 3.12+
* Node.js 20+
* npm
* Git

---

## Backend

```powershell
git clone https://github.com/YOUR_USERNAME/identity-ai.git

cd identity-ai

python -m venv env

.\env\Scripts\Activate.ps1

pip install -r requirements.txt

python manage.py migrate

python manage.py runserver
```

Backend:

```text
http://127.0.0.1:8000
```

### Production database configuration

Local development continues to use SQLite. When `DEBUG=False`, the backend
requires `DATABASE_URL` to point to PostgreSQL; it will fail during startup
rather than silently using SQLite if the setting is missing or invalid.

Set the connection string and production secrets in your hosting provider's
secret manager (do not commit credentials):

```text
DEBUG=False
DJANGO_SECRET_KEY=<generated-secret>
ALLOWED_HOSTS=api.example.com
DATABASE_URL=postgresql://identityai:<password>@<database-host>:5432/identityai?sslmode=require
```

Provision the PostgreSQL database separately, then apply schema changes as an
explicit release step:

```bash
python manage.py migrate
python manage.py check --deploy
```

The trust ledger records credential issuance and revocation as an append-only
local SHA-256 hash chain (`TRUST_LEDGER_ADAPTER=local`). After deploying the
migration, anchor credentials that existed before the ledger was introduced:

```bash
python manage.py anchor_legacy_credentials
```

The command anchors active and expired credentials as issued, and revoked
credentials as issued followed by revoked (`OTHER` reason). It is safe to rerun;
already-issued credentials are skipped. A ledger write failure stops the
command with a non-zero exit status. Check the resulting chain through the
staff-only `/api/trust/chain/status/` endpoint.

This configures PostgreSQL for production but does not copy data from the
local `db.sqlite3` file. See [Security Status](#-security-status) before using
the prototype with real identity information.

---

## Frontend

Open another terminal:

```powershell
cd frontend

npm install

npm run dev
```

Frontend:

```text
http://localhost:3000
```

For production/SEO metadata, set `NEXT_PUBLIC_SITE_URL` in `frontend/.env.local` (see `frontend/.env.example`) to the public site origin. It is used for canonical URLs, Open Graph URLs, `robots.txt`, and `sitemap.xml`. Private/authenticated routes are marked `noindex`.

---

# 🧪 Testing

### Django

```powershell
python manage.py check
python manage.py test
```

### Frontend

```powershell
cd frontend
npm run build
```

A feature is not considered complete until the relevant tests pass.

---

# 🔌 API Flow

### Provision a dummy bank (admin only)

Log in with the administrator account at `/api/accounts/login/` and use its
access token to create a bank and its email/password operator account. Bank
codes are generated internally. The response also includes a one-time API key
for server-to-server integrations; the web portal does not need that key.

```bash
curl -X POST http://127.0.0.1:8000/api/banks/register/ \
  -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Dummy Bank","email":"bank@example.com","password":"<BANK_PASSWORD>"}'
```

### Sign in to the bank portal

Open `/bank/login` and sign in with the email/password supplied during
provisioning. For API testing, the login endpoint returns a bank-scoped JWT:

```bash
curl -X POST http://127.0.0.1:8000/api/banks/login/ \
  -H "Content-Type: application/json" \
  -d '{"email":"bank@example.com","password":"<BANK_PASSWORD>"}'
```

### Send a verification request

From the bank dashboard, select a customer and create an `AGE_OVER_18` request.
The customer receives an in-app notification. They must review and consent
before generating the proof; the bank can refresh the dashboard to see the
result. For API testing, use the bank JWT and an active customer's account
reference (the customer copies it from their dashboard):

```bash
curl -X POST http://127.0.0.1:8000/api/verification/request/ \
  -H "Authorization: Bearer <BANK_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"account_reference":"<CUSTOMER_ACCOUNT_REFERENCE>","claim":"AGE_OVER_18"}'
```

Email/SMS delivery is not configured in this demo.

### Use the Python bank SDK

The server-to-server SDK uses the one-time API key returned during
administrator provisioning. From the repository root, install it with:

```bash
python -m pip install ./sdk
```

Keep the API key on the bank's server; do not put it in browser code. Set
`IDENTITYAI_BASE_URL` and `IDENTITYAI_BANK_API_KEY` in the bank service
environment, use HTTPS outside local development, then use the client:

```python
import os

from identityai_bank_sdk import BankClient

client = BankClient(
    base_url=os.environ["IDENTITYAI_BASE_URL"],
    api_key=os.environ["IDENTITYAI_BANK_API_KEY"],
)

bank = client.get_bank_info()
request = client.create_verification_request(
    account_reference="<CUSTOMER_ACCOUNT_REFERENCE>"
)
challenge = client.request_challenge(request["id"])

# The customer must consent and generate proof bound to this challenge.
# customer_proof is supplied by that customer flow, not generated by this SDK.
result = client.verify_request(
    request["id"],
    proof=customer_proof["proof"],
    public_signals=customer_proof["publicSignals"],
)

requests = client.list_verification_requests()
request_details = client.get_verification_request(request["id"])
```

The SDK does not provision banks, handle customer consent, or generate
customer proofs. The customer flow must complete consent and proof generation
before the bank submits the proof.

### Register

```http
POST /api/accounts/register/
```

### Upload identity document

```http
POST /api/identity/documents/
```

### Create bank verification request

```http
POST /api/verification/request/
```

### User consent

```http
POST /api/verification/{id}/consent/
```

### Verify

```http
POST /api/verification/{id}/verify/
```

The intended lifecycle is:

```text
REGISTER
   ↓
IDENTITY VERIFICATION
   ↓
CREDENTIAL ACTIVE
   ↓
BANK REQUEST
   ↓
USER CONSENT
   ↓
VERIFICATION
   ↓
RESULT
```

---

# 🔭 Target Production Architecture

The current Django monolith is an intentional starting point.

As scale and operational requirements increase, the target architecture evolves toward:

```text
                           ┌─────────────────┐
                           │   API Gateway   │
                           └────────┬────────┘
                                    │
                  ┌─────────────────┼─────────────────┐
                  │                 │                 │
                  ▼                 ▼                 ▼
             Identity            KYC              AML
             Service            Service          Service
                  │                 │                 │
                  └─────────────────┼─────────────────┘
                                    │
                                  Kafka
                                    │
              ┌─────────────────────┼─────────────────────┐
              │                     │                     │
              ▼                     ▼                     ▼
         PostgreSQL              Redis                Fabric
              │
              ▼
            MinIO
```

The eventual system is intended to support:

* independent service scaling
* multiple bank deployments
* fault tolerance
* auditability
* privacy-preserving verification
* decentralized trust
* regional data controls

---

# 🔒 Security Status

> **⚠️ Development Prototype**

IdentityAI is not currently a production identity-verification system.

Do **not** use this repository with real:

* citizenship documents
* NID numbers
* banking credentials
* government identity data
* production secrets

Current limitations include:

* mocked external identity verification (OCR and NIDMC)
* a local, single-node trust ledger rather than a distributed or permissioned blockchain network
* bank account search that can reveal whether a matching account exists
* incomplete production access control, rate limiting, and token lifecycle
* local development storage and SQLite defaults
* incomplete retention, deletion, monitoring, backup, and recovery controls
* secrets that may have been committed in earlier Git history and not yet rotated

The AGE_OVER_18 proof is bound to the credential's verified source DOB and consent is recorded in an append-only policy-versioned ledger, but the identity source is still a mock. Use synthetic test data during development.

---

# 🧱 Engineering Principles

### 01 · Privacy first

Sensitive information should not be disclosed simply because it is available.

### 02 · Consent is mandatory

A bank cannot silently verify a user.

### 03 · Services over spaghetti

Business logic belongs in explicit service boundaries.

```text
View
 ↓
Serializer
 ↓
Service
 ↓
Model
```

### 04 · Infrastructure follows need

Kafka, Kubernetes and blockchain are not introduced just because they look impressive in an architecture diagram.

### 05 · Replaceable integrations

OCR, identity verification, ZKP and blockchain implementations must remain replaceable.

### 06 · Small releases

IdentityAI is developed incrementally.

```text
V0.1 → V0.2 → V0.3 → V0.4 → ...
```

Each version must have a clearly defined scope.

---

# 🌐 Project Vision

IdentityAI aims to move identity verification from:

```text
"Give me all your information."
```

toward:

```text
"Prove only what I need to know."
```

The long-term goal is infrastructure where identity becomes **verifiable without becoming unnecessarily exposed**.

---

<div align="center">

### Built for privacy. Designed for verification.

<br/>

<img src="https://skillicons.dev/icons?i=python,django,nextjs,react,ts,tailwind,postgres,docker,kubernetes&perline=9" alt="Built With"/>

<br/><br/>

**IdentityAI**

`Privacy-Preserving Identity Infrastructure`

</div>
