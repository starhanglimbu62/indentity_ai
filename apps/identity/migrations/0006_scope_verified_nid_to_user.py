from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("identity", "0005_unique_verified_identity_nid"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="identitydocument",
            name="unique_verified_identity_nid",
        ),
        migrations.AddConstraint(
            model_name="identitydocument",
            constraint=models.UniqueConstraint(
                fields=("user", "extracted_nid"),
                condition=models.Q(("status", "VERIFIED")),
                name="unique_verified_user_nid",
            ),
        ),
    ]
