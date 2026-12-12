from django.urls import path

from .views import AnchorLookupView, ChainStatusView


urlpatterns = [
    path("anchors/<str:credential_hash>/", AnchorLookupView.as_view(), name="trust-anchor"),
    path("chain/status/", ChainStatusView.as_view(), name="trust-chain-status"),
]
