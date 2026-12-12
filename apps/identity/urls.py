from django.urls import path

from .views import CredentialListView, CredentialRevokeView, IdentityDocumentUploadView


urlpatterns = [
    path(
        "credentials/<uuid:credential_id>/revoke/",
        CredentialRevokeView.as_view(),
        name="credential-revoke",
    ),
    path(
        "credentials/",
        CredentialListView.as_view(),
        name="credential-list",
    ),
    path(
        "documents/",
        IdentityDocumentUploadView.as_view(),
        name="identity-document-upload",
    ),
]