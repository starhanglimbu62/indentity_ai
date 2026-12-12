from rest_framework import serializers


class AnchorSummarySerializer(serializers.Serializer):
    credential_hash = serializers.CharField()
    status = serializers.CharField()
    sequence = serializers.IntegerField()
    anchor_hash = serializers.CharField()
    chain_reference = serializers.CharField()
    event_type = serializers.CharField()
    anchored_at = serializers.CharField()
    valid = serializers.BooleanField()


class ChainStatusSerializer(serializers.Serializer):
    valid = serializers.BooleanField()
    length = serializers.IntegerField()
    latest_hash = serializers.CharField()
    errors = serializers.ListField(child=serializers.CharField())
