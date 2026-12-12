from django.utils import timezone

from apps.common.exceptions import InvalidStateTransition

from .consent import current_policy
from .models import ConsentDecision


class ConsentService:
    @staticmethod
    def record_decision(*, verification_request, decision, source=ConsentDecision.Source.USER_PORTAL, decided_at=None):
        policy = current_policy()
        return ConsentDecision.objects.create(
            verification_request=verification_request,
            user=verification_request.user,
            bank=verification_request.bank,
            claim=verification_request.claim,
            decision=decision,
            decided_at=decided_at or timezone.now(),
            policy_version=policy["version"],
            policy_hash=policy["hash"],
            source=source,
        )

    @staticmethod
    def latest_decision(verification_request):
        prefetched = getattr(
            verification_request, "prefetched_consent_decisions", None
        )
        if prefetched is not None:
            return prefetched[0] if prefetched else None
        return verification_request.consent_decisions.order_by("-decided_at", "-created_at", "-id").first()

    @staticmethod
    def current_approved_consent(verification_request):
        policy = current_policy()
        decision = ConsentService.latest_decision(verification_request)
        if decision is None:
            return None
        if (
            decision.decision != ConsentDecision.Decision.APPROVED
            or decision.claim != verification_request.claim
            or decision.policy_version != policy["version"]
            or decision.policy_hash != policy["hash"]
        ):
            return None
        if verification_request.expires_at and decision.decided_at >= verification_request.expires_at:
            return None
        return decision

    @staticmethod
    def require_current_approved_consent(verification_request):
        decision = ConsentService.current_approved_consent(verification_request)
        if decision is None:
            raise InvalidStateTransition("An explicit user consent record is required.")
        return decision

    @staticmethod
    def consent_summary(verification_request):
        decision = ConsentService.latest_decision(verification_request)
        if decision is None:
            return None
        return {
            "id": str(decision.id),
            "decision": decision.decision,
            "decided_at": decision.decided_at,
            "policy_version": decision.policy_version,
        }
