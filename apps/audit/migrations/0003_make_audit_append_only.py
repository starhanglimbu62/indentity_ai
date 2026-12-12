import warnings

from django.db import migrations


def install_immutability_trigger(apps, schema_editor):
    vendor = schema_editor.connection.vendor
    if vendor == "sqlite":
        statements = [
            """
            CREATE TRIGGER IF NOT EXISTS audit_auditevent_no_update
            BEFORE UPDATE ON audit_auditevent
            BEGIN
                SELECT RAISE(ABORT, 'Audit events are immutable');
            END;
            """,
            """
            CREATE TRIGGER IF NOT EXISTS audit_auditevent_no_delete
            BEFORE DELETE ON audit_auditevent
            BEGIN
                SELECT RAISE(ABORT, 'Audit events are immutable');
            END;
            """,
        ]
    elif vendor == "postgresql":
        statements = [
            """
            CREATE OR REPLACE FUNCTION prevent_auditevent_mutation()
            RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'Audit events are immutable';
            END;
            $$ LANGUAGE plpgsql;
            """,
            "DROP TRIGGER IF EXISTS audit_auditevent_no_update ON audit_auditevent;",
            """
            CREATE TRIGGER audit_auditevent_no_update
            BEFORE UPDATE ON audit_auditevent
            FOR EACH ROW EXECUTE FUNCTION prevent_auditevent_mutation();
            """,
            "DROP TRIGGER IF EXISTS audit_auditevent_no_delete ON audit_auditevent;",
            """
            CREATE TRIGGER audit_auditevent_no_delete
            BEFORE DELETE ON audit_auditevent
            FOR EACH ROW EXECUTE FUNCTION prevent_auditevent_mutation();
            """,
        ]
    else:
        warnings.warn(
            "AuditEvent immutability triggers are not supported on this database backend.",
            RuntimeWarning,
        )
        statements = []
    for statement in statements:
        schema_editor.execute(statement)


def remove_immutability_trigger(apps, schema_editor):
    vendor = schema_editor.connection.vendor
    if vendor == "sqlite":
        statements = [
            "DROP TRIGGER IF EXISTS audit_auditevent_no_update;",
            "DROP TRIGGER IF EXISTS audit_auditevent_no_delete;",
        ]
    elif vendor == "postgresql":
        statements = [
            "DROP TRIGGER IF EXISTS audit_auditevent_no_update ON audit_auditevent;",
            "DROP TRIGGER IF EXISTS audit_auditevent_no_delete ON audit_auditevent;",
            "DROP FUNCTION IF EXISTS prevent_auditevent_mutation();",
        ]
    else:
        statements = []
    for statement in statements:
        schema_editor.execute(statement)


class Migration(migrations.Migration):
    dependencies = [
        ("audit", "0002_alter_auditevent_event_type"),
    ]

    operations = [
        migrations.RunPython(
            install_immutability_trigger,
            remove_immutability_trigger,
        ),
    ]
