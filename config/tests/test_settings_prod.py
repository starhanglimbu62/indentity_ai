import os
import unittest
from unittest import mock

from django.conf import settings


class ProductionSettingsTests(unittest.TestCase):
    def test_static_root_is_configured(self):
        self.assertTrue(settings.STATIC_ROOT)

    def test_csrf_trusted_origins_setting_exists(self):
        self.assertIsInstance(settings.CSRF_TRUSTED_ORIGINS, list)
