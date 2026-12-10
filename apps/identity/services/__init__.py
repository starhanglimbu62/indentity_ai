from django.db import transaction
from django.utils import timezone

from apps.audit.services import AuditService
from apps.identity.models import IdentityDocument, VerifiableCredential, VerificationStatus

from .credential import CredentialService
from .document_handling import DocumentHandlingService
from .extraction import IdentityExtractionService
from .failure_analysis import IdentityFailureAnalysisService
from .nidmc import NIDMCService
from .ocr import OCRService
from .ownership import IdentityOwnershipService
from .preprocessing import ImagePreprocessingService
from .validation import IdentityValidationService


class IdentityService:
    @staticmethod
    def process_document(document: IdentityDocument) -> VerifiableCredential:
        try:
            with transaction.atomic():
                return IdentityService._process_document_atomic(document)
        except ValueError as exc:
            # The atomic block rolled back field updates; persist failure state.
            document.refresh_from_db()
            if document.status != VerificationStatus.FAILED:
                document.status = VerificationStatus.FAILED
                document.processed_at = timezone.now()
                document.save(update_fields=["status", "processed_at"])
            DocumentHandlingService.delete_raw_document(document)
            raise

    @staticmethod
    def _process_document_atomic(document: IdentityDocument) -> VerifiableCredential:
        DocumentHandlingService.validate_document(document)

        document.status = VerificationStatus.PROCESSING
        document.save(update_fields=["status"])

        AuditService.record_event(
            user=document.user,
            event_type="DOCUMENT_UPLOADED",
            entity_type="identity_document",
            entity_id=document.id,
            metadata={"document_type": document.document_type},
        )
        AuditService.record_event(
            user=document.user,
            event_type="OCR_STARTED",
            entity_type="identity_document",
            entity_id=document.id,
            metadata={"document_type": document.document_type},
        )

        prepared_path = ImagePreprocessingService.preprocess(document)
        try:
            ocr_data = OCRService.extract(document, prepared_path)
            extracted = IdentityExtractionService.extract(ocr_data)
        except ValueError as exc:
            failure_analysis = IdentityFailureAnalysisService.analyze(
                str(exc),
                {"confidence": 0.0},
            )
            IdentityService._mark_failed(document, failure_analysis, extracted=None)
            raise ValueError(failure_analysis["recommendation"]) from exc
        finally:
            # The preprocessed copy is only needed for OCR; never keep it on disk.
            ImagePreprocessingService.cleanup_preprocessed(prepared_path)

        try:
            validated = IdentityValidationService.validate(extracted)
        except ValueError as exc:
            failure_analysis = IdentityFailureAnalysisService.analyze(
                str(exc),
                {
                    "nid": str(extracted.get("nid", "")).strip(),
                    "confidence": float(extracted.get("confidence", 0.0) or 0.0),
                },
            )
            IdentityService._mark_failed(document, failure_analysis, extracted=extracted)
            raise ValueError(failure_analysis["recommendation"]) from exc

        try:
            IdentityOwnershipService.assert_name_matches(
                document.user,
                validated["name"],
            )
            IdentityOwnershipService.assert_nid_is_available(
                document,
                validated["nid"],
            )
        except ValueError as exc:
            failure_analysis = IdentityFailureAnalysisService.analyze(
                str(exc),
                {
                    "nid": validated["nid"],
                    "confidence": validated.get("confidence", 0.0),
                },
            )
            IdentityService._mark_failed(document, failure_analysis, extracted=validated)
            raise ValueError(failure_analysis["recommendation"]) from exc

        AuditService.record_event(
            user=document.user,
            event_type="OCR_COMPLETED",
            entity_type="identity_document",
            entity_id=document.id,
            metadata={"confidence": validated.get("confidence", 0.0)},
        )

        AuditService.record_event(
            user=document.user,
            event_type="IDENTITY_CHECK_STARTED",
            entity_type="identity_document",
            entity_id=document.id,
        )

        if not NIDMCService.verify_identity(validated["nid"]):
            failure_analysis = IdentityFailureAnalysisService.analyze(
                "NIDMC verification failed",
                {
                    "nid": validated["nid"],
                    "confidence": validated.get("confidence", 0.0),
                },
            )
            IdentityService._mark_failed(document, failure_analysis, extracted=validated)
            raise ValueError(failure_analysis["recommendation"])

        document.extracted_nid = validated["nid"]
        document.extracted_name = validated["name"]
        document.extracted_dob = validated["dob"]
        document.save(update_fields=["extracted_nid", "extracted_name", "extracted_dob"])

        credential = CredentialService.create_credential(
            document.user,
            validated["nid"],
            source_document=document,
        )

        document.status = VerificationStatus.VERIFIED
        document.processed_at = timezone.now()
        document.save(
            update_fields=[
                "status",
                "extracted_nid",
                "extracted_name",
                "extracted_dob",
                "processed_at",
            ]
        )

        document.user.is_identity_verified = True
        document.user.save(update_fields=["is_identity_verified"])

        AuditService.record_event(
            user=document.user,
            event_type="IDENTITY_CHECK_COMPLETED",
            entity_type="identity_document",
            entity_id=document.id,
            metadata={"credential_id": str(credential.id)},
        )
        AuditService.record_event(
            user=document.user,
            event_type="CREDENTIAL_CREATED",
            entity_type="credential",
            entity_id=credential.id,
        )
        DocumentHandlingService.delete_raw_document(document)

        return credential

    @staticmethod
    def _mark_failed(document, failure_analysis, *, extracted):
        document.status = VerificationStatus.FAILED
        if extracted:
            document.extracted_nid = str(extracted.get("nid", "")).strip() or None
            document.extracted_name = str(extracted.get("name", "")).strip() or None
            dob = extracted.get("dob")
            document.extracted_dob = dob or None
        document.processed_at = timezone.now()
        update_fields = ["status", "processed_at"]
        if extracted:
            update_fields.extend(["extracted_nid", "extracted_name", "extracted_dob"])
        document.save(update_fields=update_fields)
        AuditService.record_event(
            user=document.user,
            event_type="IDENTITY_VERIFICATION_FAILED",
            entity_type="identity_document",
            entity_id=document.id,
            metadata=failure_analysis,
        )
