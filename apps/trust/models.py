import uuid

from django.db import models
from django.utils import timezone


class TrustAnchorEventType(models.TextChoices):
    CREDENTIAL_ISSUED = "CREDENTIAL_ISSUED", "Credential issued"
    CREDENTIAL_REVOKED = "CREDENTIAL_REVOKED", "Credential revoked"


class TrustAnchorSource(models.TextChoices):
    LIVE = "LIVE", "Live"
    BACKFILL = "BACKFILL", "Backfill"


class LedgerHead(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1)
    latest_sequence = models.PositiveBigIntegerField(default=0)
    latest_hash = models.CharField(max_length=64, default="0" * 64)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(id=1),
                name="trust_ledgerhead_singleton_id",
            ),
        ]


class AnchorRecordQuerySet(models.QuerySet):
    def update(self, *args, **kwargs):
        raise ValueError("Trust anchors are immutable.")

    def delete(self):
        raise ValueError("Trust anchors are immutable.")

    def bulk_update(self, objs, fields, batch_size=None):
        raise ValueError("Trust anchors are immutable.")


class AnchorRecord(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    sequence = models.PositiveBigIntegerField(unique=True)
    event_type = models.CharField(max_length=32, choices=TrustAnchorEventType.choices)
    source = models.CharField(
        max_length=16,
        choices=TrustAnchorSource.choices,
        default=TrustAnchorSource.LIVE,
    )
    credential_id = models.UUIDField(db_index=True)
    credential_hash = models.CharField(max_length=64, db_index=True)
    payload = models.JSONField()
    payload_hash = models.CharField(max_length=64)
    previous_hash = models.CharField(max_length=64)
    anchor_hash = models.CharField(max_length=64, unique=True)
    chain_reference = models.CharField(max_length=255)
    reason_code = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    objects = AnchorRecordQuerySet.as_manager()

    class Meta:
        ordering = ["sequence"]
        constraints = [
            models.UniqueConstraint(
                fields=["credential_id", "event_type"],
                name="trust_anchor_credential_event_unique",
            ),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError("Trust anchors are immutable.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError("Trust anchors are immutable.")

    def __str__(self):
        return f"{self.sequence}: {self.event_type}"
