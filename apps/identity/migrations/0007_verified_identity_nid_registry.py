import django.db.models.deletion
import uuid

from django.conf import settings
from django.db import migrations, models


def backfill_verified_identity_registry(apps, schema_editor):
    IdentityDocument = apps.get_model("identity", "IdentityDocument")
    VerifiedIdentity = apps.get_model("identity", "VerifiedIdentity")

    for document in (
        IdentityDocument.objects.exclude(extracted_nid=None)
        .exclude(extracted_nid="")
        .filter(status="VERIFIED")
        .order_by("created_at", "id")
        .iterator()
    ):
        existing = VerifiedIdentity.objects.filter(nid=document.extracted_nid).first()
        if existing is not None and existing.user_id != document.user_id:
            raise RuntimeError(
                "Verified NID ownership conflict exists across multiple accounts."
            )
        if existing is None:
            VerifiedIdentity.objects.create(
                nid=document.extracted_nid,
                user_id=document.user_id,
            )


def reverse_verified_identity_registry(apps, schema_editor):
    VerifiedIdentity = apps.get_model("identity", "VerifiedIdentity")
    VerifiedIdentity.objects.all().delete()


class Migration(migrations.Migration):
    dependencies = [
        ("identity", "0006_scope_verified_nid_to_user"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="identitydocument",
            name="unique_verified_user_nid",
        ),
        migrations.CreateModel(
            name="VerifiedIdentity",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("nid", models.CharField(max_length=100, unique=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="verified_identities",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
        ),
        migrations.RunPython(
            backfill_verified_identity_registry,
            reverse_verified_identity_registry,
        ),
    ]
