from django.contrib import admin
from django.urls import path, include


urlpatterns = [

    path(
        "admin/",
        admin.site.urls
    ),

    path(
        "api/",
        include("apps.common.urls")
    ),

    path(
        "api/accounts/",
        include("apps.accounts.urls")
    ),

    path(
        "api/banks/",
        include("apps.banks.urls")
    ),

    path(
        "api/identity/",
        include("apps.identity.urls")
    ),

    path(
        "api/verification/",
        include("apps.verification.urls")
    ),

    path(
        "api/trust/",
        include("apps.trust.urls")
    ),
]