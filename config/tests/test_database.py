import unittest

from django.core.exceptions import ImproperlyConfigured

from config.database import build_database_config


class DatabaseConfigurationTests(unittest.TestCase):
    def test_postgresql_url_preserves_encoded_credentials_and_options(self):
        config = build_database_config(
            "postgresql://identityai:secret%3Avalue%40db@db.example:5432/identityai?sslmode=require",
            debug=False,
            local_database={},
        )

        self.assertEqual(config["ENGINE"], "django.db.backends.postgresql")
        self.assertEqual(config["USER"], "identityai")
        self.assertEqual(config["PASSWORD"], "secret:value@db")
        self.assertEqual(config["NAME"], "identityai")
        self.assertEqual(config["OPTIONS"]["sslmode"], "require")
        self.assertEqual(config["CONN_MAX_AGE"], 60)
        self.assertIs(config["CONN_HEALTH_CHECKS"], True)

    def test_debug_mode_uses_existing_local_database_config(self):
        local_database = {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": "/local/db.sqlite3",
            "USER": "",
            "PASSWORD": "",
            "HOST": "",
            "PORT": "",
        }

        config = build_database_config(
            None,
            debug=True,
            local_database=local_database,
        )

        self.assertEqual(config, local_database)

    def test_production_requires_database_url(self):
        for database_url in (None, "", "   "):
            with self.subTest(database_url=database_url):
                with self.assertRaises(ImproperlyConfigured):
                    build_database_config(
                        database_url,
                        debug=False,
                        local_database={},
                    )

    def test_production_rejects_non_postgresql_url(self):
        with self.assertRaises(ImproperlyConfigured):
            build_database_config(
                "sqlite:////tmp/identityai.sqlite3",
                debug=False,
                local_database={},
            )


if __name__ == "__main__":
    unittest.main()
