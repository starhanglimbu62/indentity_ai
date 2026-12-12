from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import AnchorSummarySerializer, ChainStatusSerializer
from .services import BlockchainService


class AnchorLookupView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, credential_hash):
        summary = BlockchainService.anchor_summary(credential_hash)
        if summary is None:
            return Response(status=404)
        serializer = AnchorSummarySerializer(summary)
        return Response(serializer.data)


class ChainStatusView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        serializer = ChainStatusSerializer(BlockchainService.verify_chain())
        return Response(serializer.data)
