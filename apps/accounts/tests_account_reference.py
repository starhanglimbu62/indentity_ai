import importlib
import uuid

from django.test import SimpleTestCase, TestCase

from .models import User


class AccountReferenceModelTests(TestCase):
    def test_reference_is_a_generated_uuid(self):
        user = User.objects.create_user(
            username="ref-one",
            email="ref-one@example.com",
            password="pass",
        )

        self.assertIsInstance(user.account_reference, uuid.UUID)

    def test_references_are_unique_and_stable(self):
        first = User.objects.create_user(
            username="ref-two",
            email="ref-two@example.com",
            password="pass",
        )
        second = User.objects.create_user(
            username="ref-three",
            email="ref-three@example.com",
            password="pass",
        )

        self.assertNotEqual(first.account_reference, second.account_reference)
        original = first.account_reference
        first.first_name = "Changed"
        first.save(update_fields=["first_name"])
        first.refresh_from_db()
        self.assertEqual(first.account_reference, original)


class AccountReferenceBackfillTests(SimpleTestCase):
    def test_backfill_assigns_distinct_references_to_every_row(self):
        migration = importlib.import_module(
            "apps.accounts.migrations.0003_user_account_reference"
        )

        class Row:
            def __init__(self):
                self.account_reference = None

            def save(self, update_fields=None):
                pass

        rows = [Row(), Row(), Row()]

        class Manager:
            def filter(self, **kwargs):
                return self

            def iterator(self):
                return iter(rows)

        class FakeUser:
            objects = Manager()

        class FakeApps:
            def get_model(self, app_label, model_name):
                return FakeUser

        migration.assign_account_references(FakeApps(), None)

        references = [row.account_reference for row in rows]
        self.assertTrue(all(isinstance(value, uuid.UUID) for value in references))
        self.assertEqual(len(set(references)), len(references))
