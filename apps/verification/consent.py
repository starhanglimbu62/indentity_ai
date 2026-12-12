import hashlib

CONSENT_POLICY_VERSION = "consent-v1"
CONSENT_POLICY_TEXT = (
    "I allow the requesting bank to receive only the result of the requested "
    "identity claim (for example, AGE_OVER_18) for this verification request. "
    "I understand the bank will not receive my identity document or date of birth."
)
CONSENT_POLICY_HASH = hashlib.sha256(CONSENT_POLICY_TEXT.encode("utf-8")).hexdigest()


def current_policy():
    return {
        "version": CONSENT_POLICY_VERSION,
        "hash": CONSENT_POLICY_HASH,
        "text": CONSENT_POLICY_TEXT,
    }
