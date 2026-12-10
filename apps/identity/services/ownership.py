import unicodedata

from apps.identity.models import IdentityDocument, VerificationStatus


NAME_MISMATCH_MESSAGE = (
    "The name on the document does not match the legal name on your account."
)
MISSING_LEGAL_NAME_MESSAGE = (
    "Add your legal name to your account before verifying your identity."
)
DUPLICATE_NID_MESSAGE = (
    "This identity document is already linked to another account."
)


def _normalize_name(value) -> str:
    normalized = unicodedata.normalize("NFKC", str(value or "")).casefold()
    cleaned = "".join(
        character if character.isalnum() else " " for character in normalized
    )
    return " ".join(cleaned.split())


class IdentityOwnershipService:
    """Ensure a document actually belongs to the account submitting it."""

    @staticmethod
    def assert_name_matches(user, extracted_name: str) -> None:
        legal_name = _normalize_name(user.get_full_name())
        document_name = _normalize_name(extracted_name)

        if not legal_name:
            raise ValueError(MISSING_LEGAL_NAME_MESSAGE)
        if not document_name or document_name != legal_name:
            raise ValueError(NAME_MISMATCH_MESSAGE)

    @staticmethod
    def assert_nid_is_available(document: IdentityDocument, nid: str) -> None:
        duplicate = (
            IdentityDocument.objects.filter(
                extracted_nid=nid,
                status=VerificationStatus.VERIFIED,
            )
            .exclude(user_id=document.user_id)
            .exists()
        )
        if duplicate:
            raise ValueError(DUPLICATE_NID_MESSAGE)
