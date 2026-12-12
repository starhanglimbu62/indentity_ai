from django.test import SimpleTestCase, override_settings
from django.test import TestCase

from apps.identity.services.nidmc import NIDMCService
from apps.identity.services.validation import DocumentValidationService
from apps.audit.models import AuditEvent
from apps.accounts.models import User
from apps.identity.models import IdentityDocument, VerificationStatus
from apps.identity.services.ownership import (
    DUPLICATE_NID_MESSAGE,
    IdentityOwnershipService,
)


class ProductionSafetyTests(SimpleTestCase):
    def test_mock_nidmc_is_available_in_debug(self):
        with override_settings(DEBUG=True, IDENTITY_NIDMC_PROVIDER="mock"):
            self.assertTrue(NIDMCService.verify_identity("1234567890"))

    def test_document_validation_rejects_mismatched_signature(self):
        class UploadedFile:
            name = "photo.jpg"
            content_type = "image/jpeg"
            size = 8

            def chunks(self):
                yield b"not-a-jpeg"

        with override_settings(IDENTITY_DOCUMENT_SIGNATURE_VALIDATION=True):
            with self.assertRaisesMessage(ValueError, "document content"):
                DocumentValidationService.validate_file(UploadedFile())


class AuditAppendOnlyTests(TestCase):
    def test_audit_event_updates_and_deletes_are_blocked(self):
        event = AuditEvent.objects.create(
            event_type="CREDENTIAL_CREATED",
            entity_type="credential",
        )

        with self.assertRaisesMessage(ValueError, "Audit events are immutable"):
            event.save(update_fields=["entity_type"])

        with self.assertRaisesMessage(ValueError, "Audit events are immutable"):
            event.delete()


class IdentityUniquenessTests(TestCase):
    def test_verified_nid_is_unique_across_accounts(self):
        first = User.objects.create_user(
            username="nid-first",
            email="nid-first@example.com",
            password="test-password",
        )
        second = User.objects.create_user(
            username="nid-second",
            email="nid-second@example.com",
            password="test-password",
        )
        first_document = IdentityDocument.objects.create(
            user=first,
            status=VerificationStatus.VERIFIED,
            extracted_nid="1234567890",
        )
        IdentityOwnershipService.assert_nid_is_available(
            first_document,
            "1234567890",
        )
        second_document = IdentityDocument.objects.create(
            user=second,
            status=VerificationStatus.PENDING,
        )

        with self.assertRaisesMessage(ValueError, DUPLICATE_NID_MESSAGE):
            IdentityOwnershipService.assert_nid_is_available(
                second_document,
                "1234567890",
            )
