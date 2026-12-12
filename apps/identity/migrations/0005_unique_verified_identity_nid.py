from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("identity", "0004_verifiablecredential_source_document"),
    ]

    operations = [
        migrations.AddConstraint(
            model_name="identitydocument",
            constraint=models.UniqueConstraint(
                fields=("extracted_nid",),
                condition=models.Q(("status", "VERIFIED")),
                name="unique_verified_identity_nid",
            ),
        ),
    ]
