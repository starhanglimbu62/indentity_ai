# ZK Proof-to-Credential Binding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bind the AGE_OVER_18 proof to the credential's verified source DOB so a caller cannot prove age with a different date of birth.

**Architecture:** Add a private `credential_secret` and a public `credential_commitment = MiMC7(dob_ts, credential_secret)` to the Circom circuit. Derive the secret from the existing unique `credential_hash`, recompute the expected commitment in Django from the credential and its verified source document, and reject mismatches before accepting a bank-submitted proof. Rebuild the PLONK artifacts with the existing pot12 setup.

**Tech Stack:** Python 3.12, Django 6, Django REST Framework, Circom 2.2.3, circomlib 2.0.5, snarkjs 0.7.6, PLONK, Node.js.

**Spec:** `docs/superpowers/specs/2026-12-10-zk-proof-credential-binding-design.md`

## Global Constraints

- Public signal order is exactly: `current_ts`, `verification_request_id`, `claim_id`, `challenge`, `credential_commitment`.
- `credential_secret = SHA-256(credential_hash) mod FIELD_PRIME`; no database migration.
- Commitment is `MiMC7(x_in=dob_ts, k=credential_secret)` with 91 rounds.
- Use the existing `docs/zk_build/pot12_final.ptau`; do not create a new powers-of-tau ceremony.
- Bank-side verification must require the request credential's source document to belong to the request user, be `VERIFIED`, and have an `extracted_dob`.
- Unknown or missing commitments must fail closed.
- Run Django tests with `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test`.
- Tests that create identity documents must use `TemporaryMediaRootMixin` or `override_settings(MEDIA_ROOT=...)`.
- Commit after each task.

## Review Focus

- A proof with a valid age but a different DOB must be rejected, not silently accepted.
- A proof generated from another credential's secret must be rejected.
- A request whose credential has no verified source document must be rejected at bank verification, not only at proof generation.
- A missing, empty, or manipulated `credential_commitment` must fail closed without an index error.
- The circuit's MiMC7 output and the Python implementation must agree exactly; a mismatch would reject every legitimate proof.

---

### Task 1: Add the MiMC7 commitment service

**Files:**
- Create: `apps/identity/services/commitment.py`
- Create: `apps/identity/tests_commitment.py`

**Interfaces:**
- Consumes: Python standard library only.
- Produces:
  - `field_element_from_text(value: str) -> int`
  - `mimc7(x_in: int, k: int) -> int`
  - `credential_secret(credential_hash: str) -> int`
  - `credential_commitment(credential_hash: str, dob_ts: int) -> int`
  - `FIELD_PRIME` and `MIMC7_CONSTANTS` module constants.

- [ ] **Step 0: Commit the approved design and plan**

```bash
git add docs/superpowers/specs/2026-12-10-zk-proof-credential-binding-design.md docs/superpowers/plans/2026-12-10-zk-proof-credential-binding.md
git commit -m "docs: add credential binding design and plan"
```

- [ ] **Step 1: Write the failing unit tests**

Create `apps/identity/tests_commitment.py`:

```python
from django.test import SimpleTestCase

from apps.identity.services.commitment import (
    credential_commitment,
    mimc7,
)


class CommitmentTests(SimpleTestCase):
    def test_mimc7_matches_circomlib_reference_vector(self):
        self.assertEqual(
            mimc7(123, 456),
            21760461763162189603535865847233033287687372043911874020153000189855727715861,
        )

    def test_commitment_is_stable_and_changes_with_dob_and_credential(self):
        first = credential_commitment("credential-a", 631152000)

        self.assertEqual(first, credential_commitment("credential-a", 631152000))
        self.assertNotEqual(first, credential_commitment("credential-a", 631152001))
        self.assertNotEqual(first, credential_commitment("credential-b", 631152000))
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.identity.tests_commitment --verbosity 1`

Expected: `ModuleNotFoundError: No module named 'apps.identity.services.commitment'`.

- [ ] **Step 3: Implement the commitment service**

Create `apps/identity/services/commitment.py` with:
- `FIELD_PRIME = 21888242871839275222246405745257275088548364400416034343698204186575808495617`
- `MIMC7_ROUNDS = 91`
- `MIMC7_CONSTANTS` copied exactly from the `c[91]` array in `node_modules/circomlib/circuits/mimc.circom`.
- `field_element_from_text(value)` hashes the UTF-8 text with SHA-256, converts the hex digest to an integer, and reduces it modulo `FIELD_PRIME`.
- `credential_secret(credential_hash)` returns `field_element_from_text(str(credential_hash))`.
- `credential_commitment(credential_hash, dob_ts)` returns `mimc7(int(dob_ts), credential_secret(credential_hash))`.
- `mimc7(x_in, k)` implements the circomlib loop exactly:

```python
t = (k + x_in) % FIELD_PRIME
previous = None
for round_index in range(MIMC7_ROUNDS):
    if round_index > 0:
        t = (k + previous + MIMC7_CONSTANTS[round_index]) % FIELD_PRIME
    t2 = (t * t) % FIELD_PRIME
    t4 = (t2 * t2) % FIELD_PRIME
    t6 = (t4 * t2) % FIELD_PRIME
    previous = (t6 * t) % FIELD_PRIME
    if round_index == MIMC7_ROUNDS - 1:
        return (t6 * t + k) % FIELD_PRIME
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.identity.tests_commitment --verbosity 1`

Expected: `Ran 2 tests ... OK`.

- [ ] **Step 5: Commit**

```bash
git add apps/identity/services/commitment.py apps/identity/tests_commitment.py
git commit -m "feat: add MiMC7 credential commitment"
```

---

### Task 2: Add the commitment to the circuit and rebuild artifacts

**Files:**
- Modify: `docs/age_over_18.circom`
- Modify: `docs/prover.js`
- Modify: `docs/verifier.js`
- Modify: `docs/test_zk_cases.js`
- Regenerate: `docs/zk_build/age_over_18.r1cs`, `docs/zk_build/age_over_18.sym`, `docs/zk_build/age_over_18_js/age_over_18.wasm`, `docs/zk_build/age_over_18_js/generate_witness.js`, `docs/zk_build/age_over_18_js/witness_calculator.js`, `docs/zk_build/age_over_18.zkey`, `docs/zk_build/age_over_18_vk.json`
- Update: `docs/age_over_18.zkey`
- Remove stale fixtures: `docs/zk_build/valid_*`, `docs/zk_build/underage_*`, `docs/zk_build/bad_*`, `docs/proof.json`, `docs/public.json`, `docs/proof_test-request.json`, `docs/tmp_input.json`, `docs/tmp_witness.json`, `docs/verified_test-request.json`

**Interfaces:**
- Consumes: `credential_secret` as a field-element string or integer from the Python prover.
- Produces: a fifth public signal, `credential_commitment`, at index 4.

- [ ] **Step 1: Add the private input and public output to the circuit**

In `docs/age_over_18.circom`:
- Add `include "../node_modules/circomlib/circuits/mimc.circom";` below the bitify include.
- Add `signal input credential_secret; // private` below `dob_ts`.
- Add the commitment component before the output declarations:

```circom
component commitment = MiMC7(91);
commitment.x_in <== dob_ts;
commitment.k <== credential_secret;
```

- Add `signal output out_credential_commitment;` after `out_challenge` and assign it:

```circom
out_credential_commitment <== commitment.out;
```

- Update the header comment to say `dob_ts` and `credential_secret` are private, and `credential_commitment` is public.

- [ ] **Step 2: Pass the secret through the JavaScript helpers**

In `docs/prover.js`, add `credential_secret: inputData.credential_secret,` to `circuitInput`.

In `docs/verifier.js`, add `credential_commitment: publicSignals[4],` to the array normalization and `String(normalizedSignals.credential_commitment ?? ''),` to the object-to-array conversion.

In `docs/test_zk_cases.js`, replace each `credential_id` witness field with a numeric `credential_secret`, for example `'12345'`, `'23456'`, and `'34567'`.

- [ ] **Step 3: Rebuild the circuit and PLONK artifacts**

Run:

```bash
test -x /tmp/opencode/circom || (curl -sL -o /tmp/opencode/circom https://github.com/iden3/circom/releases/download/v2.2.3/circom-linux-amd64 && chmod +x /tmp/opencode/circom)
/tmp/opencode/circom docs/age_over_18.circom --r1cs --wasm --sym -o docs/zk_build
node_modules/.bin/snarkjs r1cs info docs/zk_build/age_over_18.r1cs
node_modules/.bin/snarkjs plonk setup docs/zk_build/age_over_18.r1cs docs/zk_build/pot12_final.ptau docs/zk_build/age_over_18.zkey
node_modules/.bin/snarkjs zkey export verificationkey docs/zk_build/age_over_18.zkey docs/zk_build/age_over_18_vk.json
cp docs/zk_build/age_over_18.zkey docs/age_over_18.zkey
```

Expected: circom reports a successful compile, `r1cs info` reports fewer than 4096 constraints, and snarkjs writes both the zkey and verification key.

- [ ] **Step 4: Remove stale precomputed proof fixtures**

Run:

```bash
rm -f docs/zk_build/valid_* docs/zk_build/underage_* docs/zk_build/bad_*
rm -f docs/proof.json docs/public.json docs/proof_test-request.json docs/tmp_input.json docs/tmp_witness.json docs/verified_test-request.json
```

These files were generated for the old four-signal circuit and are not referenced by code or tests.

- [ ] **Step 5: Run the circuit smoke test**

Add assertions to `docs/test_zk_cases.js` after case 1:
- `out1.publicSignals.length === 5`
- `res1.verified === true`

Then run: `node docs/test_zk_cases.js`

Expected: case 1 verifies successfully, case 2 fails during proof generation as expected, and the script prints `Test script finished.`

- [ ] **Step 6: Commit**

```bash
git add -A docs
git commit -m "feat: bind age proof to credential commitment in circuit"
```

---

### Task 3: Wire the fifth public signal through Python

**Files:**
- Modify: `apps/identity/services/zk_prover.py`
- Modify: `apps/identity/services/zk_verifier.py`
- Modify: `apps/verification/services.py`
- Modify: `apps/verification/tests_zkp.py`

**Interfaces:**
- Consumes: `credential_secret` and `credential_commitment` from Task 1.
- Produces:
  - `Prover.generate_age_proof(credential_secret: int, dob_ts: int, verification_request_id: str, challenge: str, current_ts: int) -> dict`
  - `_normalize_public_signals` accepts five-element lists and dicts with `credential_commitment`.
  - `VerificationService.generate_and_verify_proof` passes the derived secret to the prover.

- [ ] **Step 1: Update the ZKP test helpers and write the failing commitment test**

In `apps/verification/tests_zkp.py`:
- Import `datetime` and `timezone as datetime_timezone` alongside `date` and `timedelta`.
- Import `credential_commitment` and `credential_secret` from `apps.identity.services.commitment`.
- Add a `_dob_ts` helper that converts a `date` to UTC epoch seconds using `datetime.combine(..., datetime.min.time(), tzinfo=datetime_timezone.utc)`.
- Change `generate_age_proof` to accept keyword-only `dob_ts=None` and `credential=None`, default `credential` to `self.credential`, and pass `credential_secret=credential_secret(credential.credential_hash)` to `Prover.generate_age_proof`.
- If `dob_ts` is omitted, use `self._dob_ts(self.credential.source_document.extracted_dob)`.
- Add `self.attach_verified_source_document()` to the tests that generate a proof without already attaching one: `test_valid_age_proof_is_cryptographically_verified`, `test_wrong_challenge_is_rejected_before_proof_verification`, `test_verification_without_consent_is_rejected`, `test_changed_request_signal_is_rejected`, and `test_request_transitions_only_after_successful_proof`.

Add this test:

```python
def test_prover_exposes_credential_commitment(self):
    self.attach_verified_source_document()
    request_id, challenge = self.create_request()

    proof = self.generate_age_proof(request_id, challenge)

    self.assertEqual(len(proof["publicSignals"]), 5)
    self.assertEqual(
        str(proof["publicSignals"][4]),
        str(
            credential_commitment(
                self.credential.credential_hash,
                self._dob_ts(self.credential.source_document.extracted_dob),
            )
        ),
    )
```

- [ ] **Step 2: Run the new test to verify it fails**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_zkp.ZKPIntegrationTests.test_prover_exposes_credential_commitment --verbosity 1`

Expected: `TypeError: generate_age_proof() got an unexpected keyword argument 'credential_secret'`.

- [ ] **Step 3: Update the Python prover and verifier**

In `apps/identity/services/zk_prover.py`:
- Replace the `credential_id` parameter with `credential_secret: int`.
- Put `"credential_secret": str(int(credential_secret))` in the witness.
- Keep the other witness fields unchanged.

In `apps/identity/services/zk_verifier.py`:
- Add `credential_commitment` as the fifth entry in the dict-to-list conversion.

In `apps/verification/services.py`:
- Change the list length check in `_normalize_public_signals` from 4 to 5.
- Add `credential_commitment: public_signals[4]` to the returned dict.
- Add `str(public_signals.get("credential_commitment", ""))` as the fifth verifier payload entry.
- Import `credential_secret` from `apps.identity.services.commitment`.
- In `generate_and_verify_proof`, pass `credential_secret=credential_secret(credential.credential_hash)` to `Prover.generate_age_proof`.

- [ ] **Step 4: Run the ZKP tests to verify they pass**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_zkp --verbosity 1`

Expected: all ZKP tests pass, including `test_prover_exposes_credential_commitment` and the existing holder proof tests.

- [ ] **Step 5: Commit**

```bash
git add apps/identity/services/zk_prover.py apps/identity/services/zk_verifier.py apps/verification/services.py apps/verification/tests_zkp.py
git commit -m "feat: wire credential commitment through prover and verifier"
```

---

### Task 4: Enforce the commitment and verified source document

**Files:**
- Modify: `apps/verification/services.py`
- Modify: `apps/verification/tests_zkp.py`
- Modify: `apps/verification/views.py`

**Interfaces:**
- Consumes: `credential_commitment` from Task 1 and the five-signal flow from Task 3.
- Produces: `VerificationService.verify_request` rejects a proof unless the request credential has a verified source DOB and the public commitment matches.

- [ ] **Step 1: Write the failing rejection tests**

Add these tests to `ZKPIntegrationTests`:

```python
def test_proof_with_different_dob_is_rejected(self):
    self.attach_verified_source_document()
    request_id, challenge = self.create_request()
    self.approve_request(request_id)
    proof = self.generate_age_proof(
        request_id,
        challenge,
        dob_ts=self._dob_ts(date(1991, 1, 15)),
    )

    response = self.submit_proof(request_id, proof)

    self.assertEqual(response.status_code, 400)
    self.assertIn("not bound", response.data["error"].lower())

def test_proof_from_another_credential_is_rejected(self):
    self.attach_verified_source_document()
    other_credential = VerifiableCredential.objects.create(
        user=self.user,
        credential_hash="other-proof-credential-hash",
        expires_at=timezone.now() + timedelta(days=30),
    )
    request_id, challenge = self.create_request()
    self.approve_request(request_id)
    proof = self.generate_age_proof(
        request_id,
        challenge,
        credential=other_credential,
    )

    response = self.submit_proof(request_id, proof)

    self.assertEqual(response.status_code, 400)
    self.assertIn("not bound", response.data["error"].lower())

def test_proof_with_manipulated_commitment_is_rejected(self):
    self.attach_verified_source_document()
    request_id, challenge = self.create_request()
    self.approve_request(request_id)
    proof = self.generate_age_proof(request_id, challenge)
    proof["publicSignals"][4] = "0"

    response = self.submit_proof(request_id, proof)

    self.assertEqual(response.status_code, 400)
    self.assertIn("not bound", response.data["error"].lower())

def test_bank_verification_requires_verified_source_document(self):
    request_id, challenge = self.create_request()
    self.approve_request(request_id)
    proof = self.generate_age_proof(
        request_id,
        challenge,
        dob_ts=int(timezone.now().timestamp()) - AGE_THRESHOLD_SECONDS - 1000,
    )

    response = self.submit_proof(request_id, proof)

    self.assertEqual(response.status_code, 400)
    self.assertIn("verified source document", response.data["error"])
```

- [ ] **Step 2: Run the new tests to verify they fail**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_zkp.ZKPIntegrationTests.test_proof_with_different_dob_is_rejected apps.verification.tests_zkp.ZKPIntegrationTests.test_proof_from_another_credential_is_rejected apps.verification.tests_zkp.ZKPIntegrationTests.test_proof_with_manipulated_commitment_is_rejected apps.verification.tests_zkp.ZKPIntegrationTests.test_bank_verification_requires_verified_source_document --verbosity 1`

Expected: the first three return `200` because the backend does not yet compare commitments; the last one fails because the backend does not yet require a source document.

- [ ] **Step 3: Enforce the commitment in `verify_request`**

In `apps/verification/services.py`:
- Import `credential_commitment` from `apps.identity.services.commitment`.
- Add a module-level helper:

```python
def _dob_timestamp(dob):
    return int(
        datetime.combine(
            dob,
            datetime.min.time(),
            tzinfo=datetime_timezone.utc,
        ).timestamp()
    )
```

- In `generate_and_verify_proof`, replace the inline DOB timestamp calculation with `dob_ts = _dob_timestamp(document.extracted_dob)`.
- In `verify_request`, change the credential query to `select_related("credential__source_document", "user")`.
- After the credential status checks and before the public-signal challenge check, require:

```python
document = credential.source_document
if (
    document is None
    or document.user_id != verification_request.user_id
    or document.status != VerificationStatus.VERIFIED
    or document.extracted_dob is None
):
    raise InvalidStateTransition(
        "A verified source document with a date of birth is required."
    )
```

- After `_normalize_public_signals`, compare:

```python
expected_commitment = credential_commitment(
    credential.credential_hash,
    _dob_timestamp(document.extracted_dob),
)
sent_commitment = public_signals.get("credential_commitment")
if sent_commitment is None or str(sent_commitment) != str(expected_commitment):
    raise ValueError("Proof is not bound to this credential.")
```

- [ ] **Step 4: Return the request's actual claim**

In `apps/verification/views.py`, change the `VerifyRequestView` success response from the hardcoded `"claim": "AGE_OVER_18"` to `"claim": verification_request.claim`.

- [ ] **Step 5: Run the new tests to verify they pass**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test apps.verification.tests_zkp --verbosity 1`

Expected: all ZKP tests pass, including the four rejection tests.

- [ ] **Step 6: Commit**

```bash
git add apps/verification/services.py apps/verification/tests_zkp.py apps/verification/views.py
git commit -m "feat: enforce credential-bound proof verification"
```

---

### Task 5: Full regression, live flow, and documentation

**Files:**
- Modify: `docs/ROADMAP.md`
- No product code changes unless a regression test exposes a defect.

**Interfaces:**
- Consumes: all previous tasks.
- Produces: verified end-to-end behavior and updated roadmap status.

- [ ] **Step 1: Run the full Django suite**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test --verbosity 1`

Expected: all tests pass, no system check issues, and no files left in `media/`.

- [ ] **Step 2: Run the circuit smoke test**

Run: `node docs/test_zk_cases.js`

Expected: the valid case verifies, the underage case fails during proof generation, and the script exits successfully.

- [ ] **Step 3: Run a live end-to-end proof flow**

Start a temporary Django server with a temporary SQLite database and `IDENTITY_OCR_PROVIDER=mock`. Register a user, upload a document, provision a bank, create an AGE_OVER_18 request, consent, generate the proof, and confirm the bank sees `VERIFIED`.

Also attempt a proof with a different DOB through the bank verification endpoint and confirm it returns `400` with `Proof is not bound to this credential.`

Stop the server and remove the temporary database, media artifacts, and `__pycache__` files.

- [ ] **Step 4: Update the roadmap**

In `docs/ROADMAP.md` Phase 3, add:

```markdown
- [x] Bind the AGE_OVER_18 proof to the credential's verified source DOB via a MiMC commitment
```

- [ ] **Step 5: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs: record credential-bound proof verification"
```

---

## Self-Review

- Spec coverage: Tasks 1–2 add the commitment to the circuit; Task 3 plumbs five signals; Task 4 enforces the binding and source document; Task 5 verifies the full flow.
- Type consistency: `credential_secret` is an `int` in Python and a field-element string in JS; `credential_commitment` is an `int` in Python and a string public signal.
- Review Focus: each listed failure mode has a test in Task 4 or an end-to-end check in Task 5.
- Proportion: the plan is mostly interfaces and test assertions; the only full algorithm is the 91-round MiMC7 loop, which the signature and reference vector do not determine.
