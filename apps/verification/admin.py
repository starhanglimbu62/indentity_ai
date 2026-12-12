from django.contrib import admin

from .models import ConsentDecision


@admin.register(ConsentDecision)
class ConsentDecisionAdmin(admin.ModelAdmin):
    list_display = ("id", "verification_request", "user", "bank", "decision", "policy_version", "decided_at")
    list_filter = ("decision", "policy_version", "source")
    search_fields = ("verification_request__id", "user__username", "bank__name")
    readonly_fields = [field.name for field in ConsentDecision._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
