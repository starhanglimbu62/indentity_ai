from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.identity.models import CredentialStatus, VerifiableCredential
from apps.trust.models import AnchorRecord, TrustAnchorEventType, TrustAnchorSource
from apps.trust.services import BlockchainService


class Command(BaseCommand):
    help = "Append trust anchors for credentials issued before the ledger was introduced."

    def handle(self, *args, **options):
        created_count = 0
        credentials = VerifiableCredential.objects.order_by("issued_at", "pk")

        for credential in credentials.iterator():
            issued_exists = AnchorRecord.objects.filter(
                credential_id=credential.pk,
                event_type=TrustAnchorEventType.CREDENTIAL_ISSUED,
            ).exists()
            revoked_exists = AnchorRecord.objects.filter(
                credential_id=credential.pk,
                event_type=TrustAnchorEventType.CREDENTIAL_REVOKED,
            ).exists()

            if revoked_exists and not issued_exists:
                continue

            if issued_exists and (
                credential.status != CredentialStatus.REVOKED or revoked_exists
            ):
                continue

            try:
                with transaction.atomic():
                    if not issued_exists:
                        BlockchainService.anchor_credential(
                            credential,
                            TrustAnchorEventType.CREDENTIAL_ISSUED,
                            source=TrustAnchorSource.BACKFILL,
                        )
                        created_count += 1

                    if (
                        credential.status == CredentialStatus.REVOKED
                        and not revoked_exists
                    ):
                        BlockchainService.anchor_credential(
                            credential,
                            TrustAnchorEventType.CREDENTIAL_REVOKED,
                            reason_code="OTHER",
                            source=TrustAnchorSource.BACKFILL,
                        )
                        created_count += 1
            except Exception as error:
                raise CommandError(
                    "Legacy credential backfill failed; no further credentials were processed."
                ) from error

        self.stdout.write(
            self.style.SUCCESS(
                f"Anchored {created_count} legacy credential event(s)."
            )
        )
