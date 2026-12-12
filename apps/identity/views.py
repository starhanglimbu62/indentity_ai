from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.exceptions import InvalidStateTransition
from apps.identity.models import VerifiableCredential
from apps.trust.services import REVOCATION_REASON_CODES

from .models import IdentityDocument
from .serializers import CredentialSerializer, IdentityDocumentSerializer
from .services import IdentityService
from .services.credential import CredentialService


class RevokeCredentialRequestSerializer(serializers.Serializer):
    reason_code = serializers.ChoiceField(
        choices=tuple((reason, reason) for reason in sorted(REVOCATION_REASON_CODES)),
        required=False,
        default="OTHER",
    )


class CredentialListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        credentials = CredentialService.list_for_user(request.user)
        serializer = CredentialSerializer(credentials, many=True)
        return Response(serializer.data)


class CredentialRevokeView(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request, credential_id):
        request_serializer = RevokeCredentialRequestSerializer(data=request.data)
        request_serializer.is_valid(raise_exception=True)
        credential = get_object_or_404(VerifiableCredential, pk=credential_id)

        try:
            credential = CredentialService.revoke_credential(
                credential,
                reason_code=request_serializer.validated_data["reason_code"],
            )
        except (InvalidStateTransition, ValueError) as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(CredentialSerializer(credential).data, status=status.HTTP_200_OK)


class IdentityDocumentUploadView(APIView):

    permission_classes = [
        IsAuthenticated
    ]

    def post(self, request):

        serializer = IdentityDocumentSerializer(
            data=request.data
        )

        serializer.is_valid(
            raise_exception=True
        )

        document = serializer.save(
            user=request.user
        )

        try:

            credential = IdentityService.process_document(
                document
            )

        except ValueError as exc:

            return Response(
                {
                    "error": str(exc)
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            {
                "status": "verified",
                "credential_id": credential.id
            },
            status=status.HTTP_201_CREATED
        )