import uuid

from django.db import migrations, models


def assign_account_references(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    for user in User.objects.filter(account_reference__isnull=True).iterator():
        user.account_reference = uuid.uuid4()
        user.save(update_fields=["account_reference"])


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0002_user_bank"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="account_reference",
            field=models.UUIDField(null=True),
        ),
        migrations.RunPython(
            assign_account_references,
            migrations.RunPython.noop,
        ),
        migrations.AlterField(
            model_name="user",
            name="account_reference",
            field=models.UUIDField(
                default=uuid.uuid4,
                editable=False,
                unique=True,
            ),
        ),
    ]
