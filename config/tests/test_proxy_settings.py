import json
import os
import subprocess
import sys
import unittest
from pathlib import Path


class ProxySettingsTests(unittest.TestCase):
    def test_secure_proxy_ssl_header_enabled_from_env(self):
        env = os.environ.copy()
        env.update({
            "DJANGO_SECRET_KEY": "test-secret",
            "DEBUG": "True",
            "SECURE_PROXY_SSL_HEADER": "True",
        })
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
                    "print(json.dumps(settings.SECURE_PROXY_SSL_HEADER))"
                ),
            ],
            cwd=Path(__file__).resolve().parents[2],
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        line = result.stdout.strip().splitlines()[-1]
        self.assertEqual(json.loads(line), ["HTTP_X_FORWARDED_PROTO", "https"])

    def test_secure_proxy_ssl_header_disabled_by_default(self):
        env = os.environ.copy()
        env.update({
            "DJANGO_SECRET_KEY": "test-secret",
            "DEBUG": "True",
        })
        env.pop("DATABASE_URL", None)
        env.pop("SECURE_PROXY_SSL_HEADER", None)
        result = subprocess.run(
            [
                sys.executable,
                "manage.py",
                "shell",
                "-c",
                (
                    "from django.conf import settings; "
                    "import json; "
                    "print(json.dumps(settings.SECURE_PROXY_SSL_HEADER))"
                ),
            ],
            cwd=Path(__file__).resolve().parents[2],
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        line = result.stdout.strip().splitlines()[-1]
        self.assertIsNone(json.loads(line))
