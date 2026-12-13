import json
import urllib.error
import urllib.request

from .exceptions import BankAPIError


class BankClient:
    def __init__(self, base_url: str, api_key: str, timeout: float = 10.0):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.timeout = timeout

    def get_bank_info(self) -> object:
        return self._request("GET", "/api/banks/info/")

    def create_verification_request(
        self,
        account_reference: str,
        claim: str = "AGE_OVER_18",
    ) -> object:
        return self._request(
            "POST",
            "/api/verification/request/",
            {"account_reference": account_reference, "claim": claim},
        )

    def list_verification_requests(self) -> object:
        return self._request("GET", "/api/verification/bank-requests/")

    def get_verification_request(self, request_id: str) -> object:
        return self._request(
            "GET",
            f"/api/verification/bank-requests/{request_id}/",
        )

    def request_challenge(self, request_id: str) -> object:
        return self._request(
            "POST",
            f"/api/verification/{request_id}/challenge/",
        )

    def verify_request(
        self,
        request_id: str,
        proof: object,
        public_signals: object,
    ) -> object:
        return self._request(
            "POST",
            f"/api/verification/{request_id}/verify/",
            {"proof": proof, "publicSignals": public_signals},
        )

    def _request(
        self,
        method: str,
        path: str,
        data: object | None = None,
    ) -> object:
        body = None if data is None else json.dumps(data).encode("utf-8")
        headers = {
            "Accept": "application/json",
            "X-Bank-API-Key": self.api_key,
        }
        if body is not None:
            headers["Content-Type"] = "application/json"

        request = urllib.request.Request(
            f"{self.base_url}{path}",
            data=body,
            headers=headers,
            method=method,
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                body = response.read()
                try:
                    return json.loads(body)
                except UnicodeDecodeError:
                    raise json.JSONDecodeError(
                        "Response is not valid UTF-8",
                        "",
                        0,
                    ) from None
        except urllib.error.HTTPError as error:
            payload = self._decode_error_payload(error.read())
            raise BankAPIError(error.code, payload) from None

    @staticmethod
    def _decode_error_payload(body: bytes) -> object | None:
        if not body:
            return None
        try:
            return json.loads(body)
        except (json.JSONDecodeError, UnicodeDecodeError):
            return body.decode("utf-8", errors="replace")
