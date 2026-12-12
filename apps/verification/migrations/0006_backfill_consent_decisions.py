from django.db import migrations
from django.db.models import Exists, OuterRef


def backfill_consent_decisions(apps, schema_editor):
    VerificationRequest = apps.get_model("verification", "VerificationRequest")
    ConsentDecision = apps.get_model("verification", "ConsentDecision")

    existing = ConsentDecision.objects.filter(verification_request_id=OuterRef("pk"))
    requests = (
        VerificationRequest.objects.filter(
            status__in=["APPROVED", "VERIFIED"],
            user_consented_at__isnull=False,
        )
        .annotate(has_decision=Exists(existing))
        .filter(has_decision=False)
        .iterator()
    )

    rows = []
    for request in requests:
        rows.append(
            ConsentDecision(
                verification_request_id=request.pk,
                user_id=request.user_id,
                bank_id=request.bank_id,
                claim=request.claim,
                decision="APPROVED",
                decided_at=request.user_consented_at,
                policy_version="legacy-pre-ledger",
                policy_hash="",
                source="LEGACY_BACKFILL",
            )
        )
    ConsentDecision.objects.bulk_create(rows, batch_size=500)


class Migration(migrations.Migration):

    dependencies = [
        ("verification", "0005_alter_consentdecision_ordering"),
    ]

    operations = [
        migrations.RunPython(backfill_consent_decisions, migrations.RunPython.noop),
    ]
