from django.db import connection
from django.http import JsonResponse
from django.utils import timezone


def health(request):
    return JsonResponse({"status": "ok"})


def readiness(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        return JsonResponse(
            {"status": "ready", "database": "ok", "timestamp": timezone.now().isoformat()}
        )
    except Exception:
        return JsonResponse(
            {"status": "not_ready", "database": "unavailable"},
            status=503,
        )
