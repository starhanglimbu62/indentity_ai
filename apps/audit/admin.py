from django.contrib import admin

from .models import AuditEvent


@admin.register(AuditEvent)
class AuditEventAdmin(admin.ModelAdmin):
    readonly_fields = [
        "id",
        "user",
        "event_type",
        "entity_type",
        "entity_id",
        "metadata",
        "created_at",
    ]
    list_display = ["event_type", "entity_type", "entity_id", "created_at"]
    list_filter = ["event_type", "created_at"]
    search_fields = ["entity_id", "entity_type", "event_type"]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
