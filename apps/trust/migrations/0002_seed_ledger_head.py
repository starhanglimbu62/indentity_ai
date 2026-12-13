from django.db import migrations


def seed_ledger_head(apps, schema_editor):
    LedgerHead = apps.get_model("trust", "LedgerHead")
    LedgerHead.objects.get_or_create(pk=1)


class Migration(migrations.Migration):

    dependencies = [
        ("trust", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(seed_ledger_head, migrations.RunPython.noop),
    ]
