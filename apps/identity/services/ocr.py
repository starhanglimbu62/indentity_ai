import json
import os
import re
from typing import Any

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

from apps.identity.models import IdentityDocument


def _clean_text(value: Any) -> str:
    return str(value or "").strip()


def _normalize_dob(value: Any) -> str | None:
    raw = _clean_text(value)
    if not raw:
        return None
    compact = re.search(r"\b(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})\b", raw)
    if compact:
        return f"{compact.group(1)}-{compact.group(2)}-{compact.group(3)}"
    # Accept ISO-like YYYY-MM-DD
    m = re.search(r"\b(\d{4})-(\d{2})-(\d{2})\b", raw)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    # Accept DD/MM/YYYY or DD-MM-YYYY
    m = re.search(r"\b(\d{2})[/-](\d{2})[/-](\d{4})\b", raw)
    if m:
        return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
    return raw


def _parse_structured_text(text: str) -> dict[str, Any]:
    # JSON payload support (useful for deterministic OCR pipelines / tests / imports)
    stripped = text.strip()
    if stripped.startswith("{") and stripped.endswith("}"):
        try:
            payload = json.loads(stripped)
            if isinstance(payload, dict):
                return {
                    "name": _clean_text(payload.get("name")),
                    "nid": _clean_text(payload.get("nid") or payload.get("nid_number")),
                    "dob": _normalize_dob(payload.get("dob") or payload.get("date_of_birth")),
                    "address": _clean_text(payload.get("address")),
                }
        except Exception:
            pass

    # Key-value extraction
    patterns = {
        "name": [
            r"(?im)^\s*(?:full\s+name|name)\s*[:\-]\s*(.+?)\s*$",
        ],
        "nid": [
            r"(?im)^\s*(?:nid(?:\s*number)?|citizenship\s*(?:no|number))\s*[:\-]\s*([A-Za-z0-9-]+)\s*$",
            r"(?i)\bNID\b\s*[:\-]?\s*([0-9]{6,20})\b",
        ],
        "dob": [
            r"(?im)^\s*(?:dob|d\.?o\.?b|date\s+of\s+birth|birth\s+date|ob)\s*[:\-\s]\s*(.+?)\s*$",
            r"(?i)\b(?:dob|date\s+of\s+birth|birth\s+date)\b\s*(\d{4}[-/.]?\d{2}[-/.]?\d{2}|\d{2}[-/.]\d{2}[-/.]\d{4})",
        ],
        "address": [
            r"(?im)^\s*(?:address)\s*[:\-]\s*(.+?)\s*$",
        ],
    }

    result: dict[str, Any] = {"name": "", "nid": "", "dob": None, "address": ""}
    for field, field_patterns in patterns.items():
        for pattern in field_patterns:
            match = re.search(pattern, text)
            if match:
                value = match.group(1).strip()
                result[field] = _normalize_dob(value) if field == "dob" else value
                break

    # Fallback NID: first long digit sequence
    if not result["nid"]:
        m = re.search(r"\b(\d{10,20})\b", text)
        if m:
            result["nid"] = m.group(1)

    return result


def _read_text_file(path: str) -> str:
    # Try utf-8 then latin-1; if it's binary garbage, return ''.
    try:
        with open(path, "rb") as f:
            raw = f.read()
    except Exception:
        return ""
    if not raw:
        return ""
    # Heuristic: if lots of NUL bytes, treat as binary
    if raw.count(b"\x00") > 0:
        # but still allow if mostly text
        sample = raw[:1024]
        if sample.count(b"\x00") > 2:
            return ""
    for encoding in ("utf-8", "utf-8-sig", "latin-1"):
        try:
            return raw.decode(encoding)
        except Exception:
            continue
    return ""


class MockOCRProvider:
    name = "mock"

    @staticmethod
    def extract(document: IdentityDocument, file_path: str | None = None) -> dict:
        file_name = getattr(document.document_file, "name", "") or ""
        base_name = os.path.basename(file_name)

        name = document.user.get_full_name() or document.user.username or "Jane Doe"
        dob = "1990-01-15"
        address = "Kathmandu, Bagmati Province"

        nid = "1234567890"
        if "invalid" in base_name.lower():
            nid = "INVALIDNID"

        return {
            "name": name,
            "nid": nid,
            "dob": dob,
            "address": address,
            "confidence": 0.94,
            "provider": "mock",
            "raw_text": "",
        }


class DocumentTextOCRProvider:
    """
    Deterministic/local OCR provider.

    - Reads text/JSON sidecar-style uploads or text-based documents.
    - For PDFs, attempts to extract text with pdftotext if available.
    - For images/binaries without extractable text, returns low confidence so
      IdentityValidationService fails safely (no fake verification).
    """

    name = "document_text"

    @staticmethod
    def extract(document: IdentityDocument, file_path: str | None = None) -> dict:
        path = file_path or getattr(getattr(document, "document_file", None), "path", None)
        file_name = getattr(getattr(document, "document_file", None), "name", "") or ""
        extension = os.path.splitext(file_name or (path or ""))[1].lower()

        text = ""
        if path and os.path.exists(path):
            if extension == ".pdf":
                text = DocumentTextOCRProvider._extract_pdf_text(path)
            else:
                text = _read_text_file(path)

        parsed = _parse_structured_text(text) if text else {"name": "", "nid": "", "dob": None, "address": ""}

        name = parsed.get("name") or ""
        nid = parsed.get("nid") or ""
        dob = parsed.get("dob")
        address = parsed.get("address") or ""

        # Confidence is based on whether required fields were actually found.
        found = sum(1 for v in [name, nid, dob] if v)
        if text and found == 3:
            confidence = 0.95
        elif text and found >= 2:
            confidence = 0.82
        elif text and found >= 1:
            confidence = 0.60
        else:
            confidence = 0.20

        # No extracted text means no usable OCR result; keep confidence low.
        if not text.strip():
            confidence = min(confidence, 0.20)

        return {
            "name": name,
            "nid": nid,
            "dob": dob,
            "address": address,
            "confidence": confidence,
            "provider": "document_text",
            "raw_text": text[:5000],
        }

    @staticmethod
    def _extract_pdf_text(path: str) -> str:
        # Use pdftotext if present (available on this system). No hard dependency.
        import shutil
        import subprocess

        pdftotext = shutil.which("pdftotext")
        if not pdftotext:
            return _read_text_file(path)
        try:
            proc = subprocess.run(
                [pdftotext, "-layout", path, "-"],
                capture_output=True,
                text=True,
                timeout=15,
                check=False,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                return proc.stdout
        except Exception:
            return ""
        return ""


class TesseractOCRProvider:
    """Optional real OCR provider using pytesseract/Pillow when installed."""

    name = "tesseract"

    @staticmethod
    def is_available() -> bool:
        import shutil
        if not shutil.which("tesseract"):
            return False
        try:
            import PIL  # type: ignore
            import pytesseract  # type: ignore
        except Exception:
            return False
        return True

    @staticmethod
    def extract(document: IdentityDocument, file_path: str | None = None) -> dict:
        path = file_path or getattr(getattr(document, "document_file", None), "path", None)
        if not path or not os.path.exists(path):
            return {
                "name": "",
                "nid": "",
                "dob": None,
                "address": "",
                "confidence": 0.0,
                "provider": "tesseract",
                "raw_text": "",
            }
        try:
            import pytesseract  # type: ignore
            from PIL import Image, ImageEnhance, ImageOps  # type: ignore
        except Exception:
            # Safe fallback to document_text provider behavior
            data = DocumentTextOCRProvider.extract(document, path)
            data["provider"] = "tesseract_unavailable_fallback"
            return data

        if not TesseractOCRProvider.is_available():
            data = DocumentTextOCRProvider.extract(document, path)
            data["provider"] = "tesseract_unavailable_fallback"
            return data

        try:
            extension = os.path.splitext(path)[1].lower()
            images = []
            if extension == ".pdf":
                try:
                    from pdf2image import convert_from_path  # type: ignore
                    images = convert_from_path(path, dpi=300, first_page=1, last_page=3, timeout=30)
                except Exception:
                    images = []
            else:
                with Image.open(path) as image:
                    images = [TesseractOCRProvider._prepare_image(image)]

            text_parts = []
            language = str(getattr(settings, "IDENTITY_OCR_LANG", "eng") or "eng").strip()
            psm = str(getattr(settings, "IDENTITY_OCR_PSM", "6") or "6").strip()
            for image in images:
                prepared = TesseractOCRProvider._prepare_image(image)
                page_text = pytesseract.image_to_string(
                    prepared,
                    lang=language,
                    config=f"--oem 3 --psm {psm}",
                    timeout=30,
                )
                if page_text.strip():
                    text_parts.append(page_text)
            text = "\n".join(text_parts)
        except Exception:
            text = ""

        parsed = _parse_structured_text(text)
        name = parsed.get("name") or ""
        nid = parsed.get("nid") or ""
        dob = parsed.get("dob")
        address = parsed.get("address") or ""
        found = sum(1 for v in [name, nid, dob] if v)
        confidence = 0.92 if found == 3 else 0.78 if found == 2 else 0.45 if found == 1 else 0.1
        return {
            "name": name,
            "nid": nid,
            "dob": dob,
            "address": address,
            "confidence": confidence,
            "provider": "tesseract",
            "raw_text": text[:5000],
        }

    @staticmethod
    def _prepare_image(image):
        from PIL import ImageEnhance, ImageOps

        normalized = ImageOps.exif_transpose(image).convert("L")
        max_dimension = 3000
        if max(normalized.size) > max_dimension:
            normalized.thumbnail((max_dimension, max_dimension))
        normalized = ImageOps.autocontrast(normalized)
        normalized = ImageEnhance.Contrast(normalized).enhance(1.5)
        normalized = normalized.resize(
            (normalized.width * 2, normalized.height * 2),
        )
        return normalized


_PROVIDERS = {
    "mock": MockOCRProvider,
    "document_text": DocumentTextOCRProvider,
    "tesseract": TesseractOCRProvider,
}


class OCRService:
    @staticmethod
    def extract(document: IdentityDocument, file_path=None) -> dict:
        provider_name = str(
            getattr(settings, "IDENTITY_OCR_PROVIDER", "mock")
        ).strip().lower()
        provider = _PROVIDERS.get(provider_name)
        if provider is None:
            supported = ", ".join(sorted(_PROVIDERS))
            raise ImproperlyConfigured(
                f"Unknown IDENTITY_OCR_PROVIDER: {provider_name!r}. "
                f"Supported values: {supported}."
            )
        return provider.extract(document, file_path=file_path)
