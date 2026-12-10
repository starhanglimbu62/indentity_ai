import os
import subprocess
import sys
import unittest
from pathlib import Path


class SettingsEnvIntegrationTests(unittest.TestCase):
    def test_cors_and_csrf_trusted_origins_read_from_env(self):
        env = os.environ.copy()
        env.update({
            "DJANGO_SECRET_KEY": "test-secret",
            "DEBUG": "True",
            "CORS_ALLOWED_ORIGINS": "https://app.example.com, https://admin.example.com",
            "CSRF_TRUSTED_ORIGINS": "https://app.example.com,https://api.example.com",
        })
        # Remove DATABASE_URL to use local default
        env.pop("DATABASE_URL", None)
        result = subprocess.run(
            [
                sys.executable,
                "manage.py",
                "shell",
                "-c",
                (
                    "from django.conf import settings; "
                    "import json; "
                    "print(json.dumps({"
                    "'cors': settings.CORS_ALLOWED_ORIGINS, "
                    "'csrf': settings.CSRF_TRUSTED_ORIGINS"
                    "}))"
                ),
            ],
            cwd=Path(__file__).resolve().parents[2],
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        # last line
        line = result.stdout.strip().splitlines()[-1]
        import json
        data = json.loads(line)
        self.assertEqual(data["cors"], ["https://app.example.com", "https://admin.example.com"])
        self.assertEqual(data["csrf"], ["https://app.example.com", "https://api.example.com"])
