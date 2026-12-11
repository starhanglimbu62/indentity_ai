from django.test import SimpleTestCase

from apps.identity.services.commitment import (
    credential_commitment,
    mimc7,
)


class CommitmentTests(SimpleTestCase):
    def test_mimc7_matches_circomlib_reference_vector(self):
        self.assertEqual(
            mimc7(123, 456),
            21760461763162189603535865847233033287687372043911874020153000189855727715861,
        )

    def test_commitment_is_stable_and_changes_with_dob_and_credential(self):
        first = credential_commitment("credential-a", 631152000)

        self.assertEqual(first, credential_commitment("credential-a", 631152000))
        self.assertNotEqual(first, credential_commitment("credential-a", 631152001))
        self.assertNotEqual(first, credential_commitment("credential-b", 631152000))
