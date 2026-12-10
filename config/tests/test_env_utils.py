import unittest

from config.env import csv_env


class CsvEnvTests(unittest.TestCase):
    def test_splits_and_strips_values(self):
        self.assertEqual(
            csv_env("MISSING", "https://a.example.com, https://b.example.com"),
            ["https://a.example.com", "https://b.example.com"],
        )

    def test_ignores_empty_items(self):
        self.assertEqual(csv_env("MISSING", ",,a,,b,,"), ["a", "b"])

    def test_empty_default_returns_empty_list(self):
        self.assertEqual(csv_env("MISSING", ""), [])
