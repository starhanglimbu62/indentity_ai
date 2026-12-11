# ZK Proof-to-Credential Binding

**Date:** 2026-12-10
**Status:** Proposed

## Intent

Close the last critical trust gap in the AGE_OVER_18 flow: today the circuit proves that a caller-supplied `dob_ts` is older than 18, but it does not prove that the DOB belongs to the credential stored on the verification request. The proof must be bound to the verified source document behind the credential.

## Goals

- Add a commitment to the circuit that is derived from the document DOB and a credential-specific secret.
- Reject any proof whose commitment does not match the credential and its verified source document.
- Require a verified source document with a DOB for both proof generation and bank-side proof verification.
- Add regression tests showing that a proof made with a different DOB, or with another credential's secret, is rejected.
- Keep the existing PLONK/snarkjs flow and all current tests passing.

## Non-goals

- Client-side proof generation or a self-sovereign holder wallet.
- Replacing the mock NIDMC integration.
- Credential revocation, rotation, or expiry redesign beyond the existing checks.
- Removing the server-side prover secret from the backend process.
- Production key management or trusted-setup ceremony changes.

## Constraints

- Circuit is Circom 2.x, compiled to WASM, with a PLONK zkey and verification key.
- Existing setup uses `docs/zk_build/pot12_final.ptau`; regenerate with the same powers-of-tau.
- No database migration if the credential secret is derived from the existing unique `credential_hash`.
- Node and snarkjs are already required for proof generation and verification.
- Tests must use a temporary media root and leave no generated files behind.

## Approaches Considered

1. **MiMC commitment (selected).** Add a private `credential_secret` and a public `credential_commitment = MiMC7(dob_ts, credential_secret)`. Derive the secret from `credential_hash`. Uses circomlib's MiMC7 and a small pure-Python implementation. No new dependency.
2. **Poseidon commitment.** Same shape, but needs an extra JS/Python implementation path or Node helper. More moving parts for a prototype.
3. **Signed credential only.** Verifies a credential signature in Django but does not constrain DOB inside the circuit, so it does not close the gap.

## Selected Design

### Commitment

- Derive the field-element secret as `SHA-256(credential_hash)` modulo the BN254 scalar field. Hashing the existing string keeps the design valid for all credential hashes, including test fixtures.
- Compute `credential_commitment = MiMC7(x_in=dob_ts, k=credential_secret)`.
- The circuit keeps `dob_ts` and `credential_secret` private, and exposes `credential_commitment` as a public output.

### Public signals

The public signal order becomes:

1. `current_ts`
2. `verification_request_id`
3. `claim_id`
4. `challenge`
5. `credential_commitment`

All Python and JavaScript normalization paths must accept five signals.

### Proof generation

- `Prover.generate_age_proof` accepts `credential_secret` instead of the unused `credential_id`.
- `docs/prover.js` passes `credential_secret` and `dob_ts` into the circuit; the circuit produces the commitment.
- `VerificationService.generate_and_verify_proof` derives the secret from the request credential and passes it to the prover.

### Proof verification

- `VerificationService.verify_request` loads the credential's `source_document` and requires it to belong to the request user, be `VERIFIED`, and have an `extracted_dob`.
- It derives the expected commitment from the credential hash and the document DOB.
- It compares the public `credential_commitment` with the expected value and rejects mismatches.
- Existing checks for request binding, challenge, claim, timestamp, credential status, and proof validity remain in place.

### Circuit artifacts

- Update `docs/age_over_18.circom` to include `mimc.circom` and add the commitment output.
- Recompile the WASM, R1CS, and symbol files.
- Re-run the PLONK setup with the existing `pot12_final.ptau`.
- Export a new verification key.
- Update the legacy `docs/age_over_18.zkey` copy for consistency.

## Testing

- Unit test the Python MiMC7 implementation against a known circomlibjs vector.
- Integration tests:
  - A valid proof for the credential's own DOB is accepted.
  - A proof using a different DOB is rejected.
  - A proof generated with another credential's secret is rejected.
  - A proof missing or carrying a manipulated commitment is rejected.
  - Existing challenge, consent, claim, credential, and timestamp tests still pass.
- Full Django suite must pass.
- Live check with the real prover and verifier if the rebuilt artifacts load correctly.

## Risks

- The credential hash doubles as the commitment secret. It is not exposed by the credential API, but it is not a dedicated secret. This is acceptable for the prototype; a dedicated secret can replace it later.
- The prover is server-side, so the backend knows the secret. This closes the proof-forgery gap but is not a full self-sovereign holder proof.
- Regenerating the zkey changes proof artifacts. All proof examples and tests must use the new artifacts.

## Open Decisions

None. The approach and design are settled by this document.
