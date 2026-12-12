import re

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


class NIDMCService:
    @staticmethod
    def verify_identity(nid: str) -> bool:
        provider = getattr(settings, "IDENTITY_NIDMC_PROVIDER", "mock")
        if provider != "mock":
            raise ImproperlyConfigured(
                "The configured NIDMC provider is not implemented."
            )
        if not nid:
            return False

        normalized_nid = str(nid).strip()
        if re.fullmatch(r"\d{10,20}", normalized_nid) is None:
            return False

        if normalized_nid in {"0000000000", "INVALIDNID"}:
            return False

        return True
