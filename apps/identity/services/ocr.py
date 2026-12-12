import json
import os
import re
import threading
from html import unescape
from html.parser import HTMLParser
from typing import Any

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

from apps.identity.models import IdentityDocument


def _clean_text(value: Any) -> str:
    return str(value or "").strip()


class _HTMLTextExtractor(HTMLParser):
    """Convert Surya's block HTML into plain text for field extraction."""

    block_tags = {
        "address",
        "article",
        "br",
        "div",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "li",
        "ol",
        "p",
        "section",
        "table",
        "tbody",
        "thead",
        "tr",
        "ul",
    }
    cell_tags = {"td", "th"}
    skip_tags = {"script", "style"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self._parts: list[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag, attrs):
        if tag in self.skip_tags:
            self._skip_depth += 1
        elif tag in self.cell_tags:
            self._parts.append(" ")
        elif tag in self.block_tags:
            self._parts.append("\n")

    def handle_endtag(self, tag):
        if tag in self.skip_tags:
            if self._skip_depth:
                self._skip_depth -= 1
        elif tag in self.cell_tags:
            self._parts.append(" ")
        elif tag in self.block_tags:
            self._parts.append("\n")

    def handle_data(self, data):
        if not self._skip_depth and data:
            self._parts.append(data)

    def get_text(self) -> str:
        return "".join(self._parts)


def _html_to_text(value: str) -> str:
    parser = _HTMLTextExtractor()
    parser.feed(value or "")
    parser.close()
    text = unescape(parser.get_text())
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines()]
    return "\n".join(line for line in lines if line)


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


_SURYA_MANAGER = None
_SURYA_MANAGER_LOCK = threading.Lock()


class SuryaOCRProvider:
    """
    Optional Surya OCR provider (https://github.com/datalab-to/surya).

    Surya 2.x is a client for an OpenAI-compatible inference backend
    (vLLM, llama.cpp/llama-server, or MLX). It requires ``surya-ocr`` plus a
    reachable backend. When either is missing the provider falls back to
    ``document_text`` so uploads never silently pass validation.
    """

    name = "surya"

    @staticmethod
    def is_available() -> bool:
        import shutil

        try:
            import surya  # type: ignore  # noqa: F401
        except Exception:
            return False

        # Attaching to a running server avoids spawning a backend ourselves.
        if os.getenv("SURYA_INFERENCE_URL", "").strip():
            return True

        backend = os.getenv("SURYA_INFERENCE_BACKEND", "").strip().lower()
        if backend == "mlx":
            try:
                import mlx_vlm  # type: ignore  # noqa: F401
            except Exception:
                return False
            return True

        return any(
            shutil.which(binary)
            for binary in ("llama-server", "docker", "podman", "vllm")
        )

    @staticmethod
    def extract(document: IdentityDocument, file_path: str | None = None) -> dict:
        path = file_path or getattr(getattr(document, "document_file", None), "path", None)
        empty = {
            "name": "",
            "nid": "",
            "dob": None,
            "address": "",
            "confidence": 0.0,
            "provider": "surya",
            "raw_text": "",
        }
        if not path or not os.path.exists(path):
            return empty

        if not SuryaOCRProvider.is_available():
            data = DocumentTextOCRProvider.extract(document, path)
            data["provider"] = "surya_unavailable_fallback"
            return data

        try:
            text = SuryaOCRProvider._extract_text(path)
        except Exception:
            text = ""

        if not text.strip():
            data = DocumentTextOCRProvider.extract(document, path)
            data["provider"] = "surya_fallback"
            return data

        parsed = _parse_structured_text(text)
        name = parsed.get("name") or ""
        nid = parsed.get("nid") or ""
        dob = parsed.get("dob")
        address = parsed.get("address") or ""
        found = sum(1 for value in [name, nid, dob] if value)
        confidence = 0.94 if found == 3 else 0.80 if found == 2 else 0.50 if found == 1 else 0.10
        return {
            "name": name,
            "nid": nid,
            "dob": dob,
            "address": address,
            "confidence": confidence,
            "provider": "surya",
            "raw_text": text[:5000],
        }

    @staticmethod
    def _extract_text(path: str) -> str:
        images = SuryaOCRProvider._load_images(path)
        if not images:
            return ""
        return "\n".join(SuryaOCRProvider._ocr_images(images))

    @staticmethod
    def _load_images(path: str) -> list:
        from PIL import Image, ImageOps

        extension = os.path.splitext(path)[1].lower()
        if extension == ".pdf":
            import pypdfium2 as pdfium  # type: ignore

            max_pages = max(
                1, int(getattr(settings, "IDENTITY_OCR_MAX_PAGES", 3) or 3)
            )
            dpi = max(96, int(getattr(settings, "IDENTITY_OCR_PDF_DPI", 200) or 200))
            scale = dpi / 72.0
            images = []
            pdf = pdfium.PdfDocument(path)
            try:
                for index in range(min(len(pdf), max_pages)):
                    page = pdf[index]
                    try:
                        images.append(
                            page.render(scale=scale).to_pil().convert("RGB")
                        )
                    finally:
                        page.close()
            finally:
                pdf.close()
            return images

        with Image.open(path) as image:
            return [ImageOps.exif_transpose(image).convert("RGB")]

    @staticmethod
    def _manager():
        global _SURYA_MANAGER
        if _SURYA_MANAGER is None:
            with _SURYA_MANAGER_LOCK:
                if _SURYA_MANAGER is None:
                    from surya import SuryaInferenceManager  # type: ignore

                    _SURYA_MANAGER = SuryaInferenceManager()
        return _SURYA_MANAGER

    @staticmethod
    def _ocr_images(images: list) -> list[str]:
        from surya import RecognitionPredictor  # type: ignore

        predictor = RecognitionPredictor(SuryaOCRProvider._manager())
        predictions = predictor(images)
        texts: list[str] = []
        for page in predictions or []:
            for block in getattr(page, "blocks", None) or []:
                if getattr(block, "skipped", False) or getattr(block, "error", False):
                    continue
                text = _html_to_text(getattr(block, "html", "") or "")
                if text.strip():
                    texts.append(text)
        return texts


_PROVIDERS = {
    "mock": MockOCRProvider,
    "document_text": DocumentTextOCRProvider,
    "tesseract": TesseractOCRProvider,
    "surya": SuryaOCRProvider,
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
