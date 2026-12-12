import io
import json
import os
import shutil
import tempfile
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.audit.models import AuditEvent
from apps.identity.models import IdentityDocument, VerificationStatus, VerifiableCredential
from apps.identity.services import IdentityService
from apps.identity.services.credential import CredentialService
from apps.identity.services.failure_analysis import IdentityFailureAnalysisService
from apps.identity.services.nidmc import NIDMCService
from apps.identity.services.ocr import OCRService, SuryaOCRProvider, _html_to_text
from apps.identity.services.preprocessing import ImagePreprocessingService
from apps.identity.services.validation import IdentityValidationService
from django.test import override_settings


class TemporaryMediaRootMixin:
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls._media_root = tempfile.mkdtemp(prefix="identityai-media-")
        cls._media_override = override_settings(MEDIA_ROOT=cls._media_root)
        cls._media_override.enable()

    @classmethod
    def tearDownClass(cls):
        cls._media_override.disable()
        shutil.rmtree(cls._media_root, ignore_errors=True)
        super().tearDownClass()


class IdentityPipelineTests(TemporaryMediaRootMixin, TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="StrongPass!123",
            first_name="Alice Example",
        )

    @staticmethod
    def _png_bytes():
        from PIL import Image

        buffer = io.BytesIO()
        Image.new("RGB", (300, 200), "white").save(buffer, format="PNG")
        return buffer.getvalue()

    @staticmethod
    def _preprocessed_path(document):
        return (
            Path(settings.MEDIA_ROOT)
            / "identity_documents"
            / "preprocessed"
            / f"{document.id}.jpg"
        )

    def _text_document(
        self,
        *,
        user=None,
        name="Alice Example",
        nid="1234567890",
        dob="1990-01-15",
    ):
        payload = json.dumps(
            {
                "name": name,
                "nid": nid,
                "dob": dob,
                "address": "Kathmandu",
            }
        ).encode("utf-8")
        return IdentityDocument.objects.create(
            user=user or self.user,
            document_file=SimpleUploadedFile(
                "id.png",
                payload,
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )

    def test_valid_upload(self):
        client = APIClient()
        client.force_authenticate(user=self.user)

        response = client.post(
            "/api/identity/documents/",
            {
                "document_file": SimpleUploadedFile("citizen.png", b"validpng", content_type="image/png"),
                "document_type": "CITIZENSHIP",
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(VerifiableCredential.objects.filter(user=self.user).exists())

        document = IdentityDocument.objects.get(user=self.user)
        self.assertEqual(document.status, VerificationStatus.VERIFIED)
        self.assertTrue(document.user.is_identity_verified)
        self.assertFalse(document.document_file.name)

    def test_invalid_extension(self):
        client = APIClient()
        client.force_authenticate(user=self.user)

        response = client.post(
            "/api/identity/documents/",
            {
                "document_file": SimpleUploadedFile("citizen.txt", b"not-an-image", content_type="text/plain"),
                "document_type": "CITIZENSHIP",
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)

    def test_invalid_mime_type(self):
        client = APIClient()
        client.force_authenticate(user=self.user)

        response = client.post(
            "/api/identity/documents/",
            {
                "document_file": SimpleUploadedFile("citizen.png", b"payload", content_type="application/octet-stream"),
                "document_type": "CITIZENSHIP",
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)

    def test_oversized_file(self):
        client = APIClient()
        client.force_authenticate(user=self.user)

        response = client.post(
            "/api/identity/documents/",
            {
                "document_file": SimpleUploadedFile(
                    "large.png",
                    b"a" * (10 * 1024 * 1024 + 1),
                    content_type="image/png",
                ),
                "document_type": "CITIZENSHIP",
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)

    def test_ocr_extraction(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile("citizen.png", b"image-bytes", content_type="image/png"),
            document_type="CITIZENSHIP",
        )

        data = OCRService.extract(document)
        self.assertIn("name", data)
        self.assertIn("nid", data)
        self.assertIn("dob", data)

    def test_missing_required_field(self):
        with self.assertRaises(ValueError):
            IdentityValidationService.validate({"name": "Alice", "nid": "1234567890"})

    def test_invalid_nid(self):
        with self.assertRaises(ValueError):
            IdentityValidationService.validate({
                "name": "Alice",
                "nid": "INVALIDNID",
                "dob": "1990-01-01",
                "confidence": 0.90,
            })

    def test_failed_nidmc_verification(self):
        self.assertFalse(NIDMCService.verify_identity("INVALIDNID"))
        self.assertFalse(NIDMCService.verify_identity("0000000000"))

    def test_successful_identity_verification(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile("citizen.png", b"image-bytes", content_type="image/png"),
            document_type="CITIZENSHIP",
        )

        credential = IdentityService.process_document(document)

        self.assertIsNotNone(credential)
        self.assertEqual(document.status, VerificationStatus.VERIFIED)
        self.assertTrue(document.user.is_identity_verified)

    def test_credential_creation(self):
        credential = CredentialService.create_credential(self.user, "1234567890")

        self.assertIsNotNone(credential)
        self.assertEqual(credential.user, self.user)

    def test_credential_list_is_user_scoped_and_does_not_disclose_hash(self):
        credential = CredentialService.create_credential(self.user, "1234567890")
        other_user = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="test-password",
        )
        CredentialService.create_credential(other_user, "0987654321")

        client = APIClient()
        client.force_authenticate(user=self.user)
        response = client.get("/api/identity/credentials/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], str(credential.id))
        self.assertEqual(response.data[0]["status"], credential.status)
        self.assertNotIn("credential_hash", response.data[0])
        self.assertNotIn("source_document", response.data[0])

    def test_credential_list_requires_authentication(self):
        response = APIClient().get("/api/identity/credentials/")

        self.assertEqual(response.status_code, 401)

    def test_credential_source_document_must_belong_to_owner(self):
        other_user = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="test-password",
        )
        document = IdentityDocument.objects.create(user=other_user)

        with self.assertRaises(ValueError):
            CredentialService.create_credential(
                self.user,
                "1234567890",
                source_document=document,
            )

    def test_document_deletion(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile("citizen.png", b"image-bytes", content_type="image/png"),
            document_type="CITIZENSHIP",
        )

        IdentityService.process_document(document)

        document.refresh_from_db()
        self.assertFalse(document.document_file.name)

    def test_preprocessing_creates_preprocessed_image(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "citizen.png",
                self._png_bytes(),
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )

        prepared_path = ImagePreprocessingService.preprocess(document)

        self.assertTrue(Path(prepared_path).exists())

    def test_preprocessed_image_is_deleted_after_successful_verification(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "citizen.png",
                self._png_bytes(),
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="mock"):
            IdentityService.process_document(document)

        document.refresh_from_db()
        self.assertEqual(document.status, VerificationStatus.VERIFIED)
        self.assertFalse(self._preprocessed_path(document).exists())

    def test_preprocessed_image_is_deleted_after_failed_verification(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "citizen.png",
                self._png_bytes(),
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )

        # document_text cannot read identity fields from a real PNG, so it fails safely.
        with override_settings(IDENTITY_OCR_PROVIDER="document_text"):
            with self.assertRaises(ValueError):
                IdentityService.process_document(document)

        document.refresh_from_db()
        self.assertEqual(document.status, VerificationStatus.FAILED)
        self.assertFalse(self._preprocessed_path(document).exists())

    def test_same_nid_cannot_be_reused_by_another_account(self):
        first_document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "citizen.png",
                self._png_bytes(),
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )
        with override_settings(IDENTITY_OCR_PROVIDER="mock"):
            IdentityService.process_document(first_document)

        other_user = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="StrongPass!123",
            first_name="Bob Example",
        )
        second_document = IdentityDocument.objects.create(
            user=other_user,
            document_file=SimpleUploadedFile(
                "citizen.png",
                self._png_bytes(),
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="mock"):
            with self.assertRaisesMessage(ValueError, "already linked to another account"):
                IdentityService.process_document(second_document)

        second_document.refresh_from_db()
        self.assertEqual(second_document.status, VerificationStatus.FAILED)
        self.assertFalse(
            VerifiableCredential.objects.filter(user=other_user).exists()
        )

    def test_same_user_can_reverify_with_same_nid(self):
        for _ in range(2):
            document = IdentityDocument.objects.create(
                user=self.user,
                document_file=SimpleUploadedFile(
                    "citizen.png",
                    self._png_bytes(),
                    content_type="image/png",
                ),
                document_type="CITIZENSHIP",
            )
            with override_settings(IDENTITY_OCR_PROVIDER="mock"):
                credential = IdentityService.process_document(document)

            self.assertIsNotNone(credential)

        self.assertEqual(
            VerifiableCredential.objects.filter(user=self.user).count(),
            2,
        )

    def test_document_name_must_match_account_legal_name(self):
        document = self._text_document(name="Mallory Fraud")

        with override_settings(IDENTITY_OCR_PROVIDER="document_text"):
            with self.assertRaisesMessage(ValueError, "does not match the legal name"):
                IdentityService.process_document(document)

        document.refresh_from_db()
        self.assertEqual(document.status, VerificationStatus.FAILED)
        self.assertFalse(
            VerifiableCredential.objects.filter(user=self.user).exists()
        )

    def test_document_name_match_ignores_case_and_spacing(self):
        document = self._text_document(name="   alice   EXAMPLE  ")

        with override_settings(IDENTITY_OCR_PROVIDER="document_text"):
            credential = IdentityService.process_document(document)

        self.assertIsNotNone(credential)
        self.assertEqual(
            VerifiableCredential.objects.filter(user=self.user).count(),
            1,
        )

    def test_preprocessing_service_handles_invalid_images(self):
        """Test that preprocessing gracefully handles non-image files."""
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile("citizen.png", b"not-valid-png", content_type="image/png"),
            document_type="CITIZENSHIP",
        )

        # Should gracefully fall back to original file when PIL can't process it
        processed_path = ImagePreprocessingService.preprocess(document)

        self.assertIsNotNone(processed_path)
        self.assertTrue(os.path.exists(processed_path))

    def test_failure_analysis_returns_actionable_recommendations(self):
        analysis = IdentityFailureAnalysisService.analyze(
            "NIDMC verification failed",
            {"nid": "INVALIDNID", "confidence": 0.61},
        )

        self.assertIn("reason", analysis)
        self.assertIn("recommendation", analysis)
        self.assertIn("recoverable", analysis)
        self.assertFalse(analysis["recoverable"])

    def test_audit_event_creation(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile("citizen.png", b"image-bytes", content_type="image/png"),
            document_type="CITIZENSHIP",
        )

        IdentityService.process_document(document)

        self.assertTrue(AuditEvent.objects.filter(event_type="DOCUMENT_DELETED").exists())
        self.assertTrue(AuditEvent.objects.filter(event_type="CREDENTIAL_CREATED").exists())


class OCRProviderTests(TemporaryMediaRootMixin, TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="ocr-user",
            email="ocr-user@example.com",
            password="StrongPass!123",
            first_name="Jane Doe",
        )

    def test_document_text_provider_extracts_json_payload(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "id.json.txt",
                b'{"name":"Jane Doe","nid":"1234567890","dob":"1990-01-15","address":"Kathmandu"}',
                content_type="text/plain",
            ),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="document_text"):
            data = OCRService.extract(document, document.document_file.path)

        self.assertEqual(data["name"], "Jane Doe")
        self.assertEqual(data["nid"], "1234567890")
        self.assertEqual(data["dob"], "1990-01-15")
        self.assertEqual(data["address"], "Kathmandu")
        self.assertGreaterEqual(data["confidence"], 0.75)

    def test_document_text_provider_extracts_key_value_text(self):
        content = b"Name: Jane Doe\nNID Number: 1234567890\nDOB: 1990-01-15\nAddress: Kathmandu, Nepal\n"
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile("scan.txt", content, content_type="text/plain"),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="document_text"):
            data = OCRService.extract(document, document.document_file.path)

        self.assertEqual(data["nid"], "1234567890")
        self.assertEqual(data["dob"], "1990-01-15")
        self.assertEqual(data["name"], "Jane Doe")
        self.assertIn("Kathmandu", data["address"])
        self.assertGreaterEqual(data["confidence"], 0.75)

    def test_document_text_provider_returns_low_confidence_for_unreadable_binary(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile("scan.png", b"\x89PNG\r\n\x1a\n\x00\x00", content_type="image/png"),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="document_text"):
            data = OCRService.extract(document, document.document_file.path)

        self.assertIn("confidence", data)
        self.assertLess(data["confidence"], 0.75)
        self.assertIn("name", data)
        self.assertIn("nid", data)
        self.assertIn("dob", data)

    def test_mock_provider_remains_available(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile("citizen.png", b"image-bytes", content_type="image/png"),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="mock"):
            data = OCRService.extract(document)

        self.assertEqual(data["nid"], "1234567890")
        self.assertEqual(data["confidence"], 0.94)

    def test_unknown_provider_fails_closed(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile("citizen.png", b"image-bytes", content_type="image/png"),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="tesserac"):
            with self.assertRaisesMessage(
                ImproperlyConfigured,
                "Unknown IDENTITY_OCR_PROVIDER",
            ):
                OCRService.extract(document)

    def test_tesseract_provider_is_used_when_runtime_is_available(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile("citizen.png", b"image-bytes", content_type="image/png"),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="tesseract"):
            data = OCRService.extract(document)

        self.assertEqual(data["provider"], "tesseract")

    def test_tesseract_provider_extracts_identity_text_from_real_image(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (900, 450), "white")
        draw = ImageDraw.Draw(image)
        draw.text((40, 40), "Name: Jane Doe", fill="black")
        draw.text((40, 110), "NID Number: 1234567890", fill="black")
        draw.text((40, 180), "DOB: 1990-01-15", fill="black")
        draw.text((40, 250), "Address: Kathmandu, Nepal", fill="black")
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")

        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "identity.png",
                buffer.getvalue(),
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="tesseract"):
            data = OCRService.extract(document, document.document_file.path)

        self.assertEqual(data["provider"], "tesseract")
        self.assertEqual(data["nid"], "1234567890")
        self.assertEqual(data["dob"], "1990-01-15")
        self.assertIn("Jane Doe", data["name"])
        self.assertGreaterEqual(data["confidence"], 0.75)

    def test_document_text_provider_works_through_identity_pipeline(self):
        # JSON payload embedded in an uploaded document file (deterministic/local OCR mode).
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "id.png",
                b'{"name":"Jane Doe","nid":"1234567890","dob":"1990-01-15","address":"Kathmandu"}',
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="document_text"):
            credential = IdentityService.process_document(document)

        document.refresh_from_db()
        self.user.refresh_from_db()
        self.assertIsNotNone(credential)
        self.assertEqual(document.status, VerificationStatus.VERIFIED)
        self.assertEqual(document.extracted_nid, "1234567890")
        self.assertEqual(str(document.extracted_dob), "1990-01-15")
        self.assertTrue(self.user.is_identity_verified)

    def test_document_text_provider_does_not_substitute_account_name(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "id.png",
                b'{"name":"","nid":"1234567890","dob":"1990-01-15","address":"Kathmandu"}',
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="document_text"):
            with self.assertRaises(ValueError):
                IdentityService.process_document(document)

        document.refresh_from_db()
        self.assertEqual(document.status, VerificationStatus.FAILED)
        self.assertFalse(
            VerifiableCredential.objects.filter(user=self.user).exists()
        )

    def test_document_text_provider_fails_safely_for_unreadable_scan(self):
        document = IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "scan.png",
                b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR",
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )

        with override_settings(IDENTITY_OCR_PROVIDER="document_text"):
            with self.assertRaises(ValueError):
                IdentityService.process_document(document)

        document.refresh_from_db()
        self.assertEqual(document.status, VerificationStatus.FAILED)


class SuryaOCRProviderTests(TemporaryMediaRootMixin, TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="surya-user",
            email="surya-user@example.com",
            password="StrongPass!123",
            first_name="Jane Doe",
        )

    def _image_document(self):
        from PIL import Image

        buffer = io.BytesIO()
        Image.new("RGB", (300, 200), "white").save(buffer, format="PNG")
        return IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "identity.png",
                buffer.getvalue(),
                content_type="image/png",
            ),
            document_type="CITIZENSHIP",
        )

    def _text_document(self):
        payload = (
            b'{"name":"Jane Doe","nid":"1234567890",'
            b'"dob":"1990-01-15","address":"Kathmandu"}'
        )
        return IdentityDocument.objects.create(
            user=self.user,
            document_file=SimpleUploadedFile(
                "id.json.txt",
                payload,
                content_type="text/plain",
            ),
            document_type="CITIZENSHIP",
        )

    def test_surya_provider_parses_recognized_blocks(self):
        document = self._image_document()

        with override_settings(IDENTITY_OCR_PROVIDER="surya"), patch.object(
            SuryaOCRProvider, "is_available", return_value=True
        ), patch.object(
            SuryaOCRProvider, "_load_images", return_value=[object()]
        ), patch.object(
            SuryaOCRProvider,
            "_ocr_images",
            return_value=[
                "Name: Jane Doe\nNID Number: 1234567890\n"
                "DOB: 1990-01-15\nAddress: Kathmandu, Nepal"
            ],
        ):
            data = OCRService.extract(document, document.document_file.path)

        self.assertEqual(data["provider"], "surya")
        self.assertEqual(data["name"], "Jane Doe")
        self.assertEqual(data["nid"], "1234567890")
        self.assertEqual(data["dob"], "1990-01-15")
        self.assertIn("Kathmandu", data["address"])
        self.assertGreaterEqual(data["confidence"], 0.75)

    def test_surya_block_html_is_converted_to_text(self):
        html = (
            "<p>Name: Jane Doe</p>"
            "<p>NID Number: 1234567890</p>"
            "<table><tr><th>DOB</th><td>1990-01-15</td></tr></table>"
        )

        text = _html_to_text(html)

        self.assertNotIn("<p>", text)
        self.assertIn("Name: Jane Doe", text)
        self.assertIn("1990-01-15", text)
        self.assertGreaterEqual(len(text.splitlines()), 2)

    def test_surya_unavailable_falls_back_to_document_text(self):
        document = self._text_document()

        with override_settings(IDENTITY_OCR_PROVIDER="surya"), patch.object(
            SuryaOCRProvider, "is_available", return_value=False
        ):
            data = OCRService.extract(document, document.document_file.path)

        self.assertEqual(data["provider"], "surya_unavailable_fallback")
        self.assertEqual(data["name"], "Jane Doe")
        self.assertEqual(data["nid"], "1234567890")

    def test_surya_empty_output_falls_back_safely(self):
        document = self._image_document()

        with override_settings(IDENTITY_OCR_PROVIDER="surya"), patch.object(
            SuryaOCRProvider, "is_available", return_value=True
        ), patch.object(
            SuryaOCRProvider, "_extract_text", return_value=""
        ):
            data = OCRService.extract(document, document.document_file.path)

        self.assertEqual(data["provider"], "surya_fallback")
        self.assertLess(data["confidence"], 0.75)

    def test_surya_output_without_fields_has_low_confidence(self):
        document = self._image_document()

        with override_settings(IDENTITY_OCR_PROVIDER="surya"), patch.object(
            SuryaOCRProvider, "is_available", return_value=True
        ), patch.object(
            SuryaOCRProvider, "_extract_text", return_value="Unreadable scan"
        ):
            data = OCRService.extract(document, document.document_file.path)

        self.assertEqual(data["provider"], "surya")
        self.assertEqual(data["confidence"], 0.10)
