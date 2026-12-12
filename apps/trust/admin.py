from django.contrib import admin

from .models import AnchorRecord, LedgerHead


class ReadOnlyLedgerAdmin(admin.ModelAdmin):
    readonly_fields = []

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(AnchorRecord)
class AnchorRecordAdmin(ReadOnlyLedgerAdmin):
    list_display = ("sequence", "event_type", "credential_hash", "anchor_hash", "created_at")
    list_filter = ("event_type", "source")
    search_fields = ("credential_hash", "anchor_hash", "chain_reference")
    readonly_fields = [field.name for field in AnchorRecord._meta.fields]


@admin.register(LedgerHead)
class LedgerHeadAdmin(ReadOnlyLedgerAdmin):
    list_display = ("id", "latest_sequence", "latest_hash", "updated_at")
    readonly_fields = [field.name for field in LedgerHead._meta.fields]
