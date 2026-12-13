import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest.mock import patch
from urllib.error import URLError

from identityai_bank_sdk import BankAPIError, BankClient


class RecordingHTTPServer(HTTPServer):
    response_status = 200
    response_body = b'{"ok": true}'
    requests = []


class RequestHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        self._respond()

    def do_POST(self):
        self._respond()

    def _respond(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        self.server.requests.append(
            {
                "method": self.command,
                "path": self.path,
                "headers": self.headers,
                "body": body,
            }
        )
        self.send_response(self.server.response_status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(self.server.response_body)

    def log_message(self, format, *args):
        pass


class BankClientTransportTests(unittest.TestCase):
    def setUp(self):
        self.server = RecordingHTTPServer(("127.0.0.1", 0), RequestHandler)
        self.server.requests = []
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self._stop_server)
        self.base_url = f"http://127.0.0.1:{self.server.server_port}"
        self.api_key = "bank-secret-key"
        self.client = BankClient(self.base_url, self.api_key)

    def _stop_server(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def test_get_adds_api_key_header_and_decodes_json(self):
        result = self.client._request("GET", "/api/banks/info/")

        self.assertEqual(result, {"ok": True})
        request = self.server.requests[0]
        self.assertEqual(request["headers"]["X-Bank-API-Key"], self.api_key)

    def test_http_error_preserves_json_payload(self):
        self.server.response_status = 403
        self.server.response_body = b'{"error":"forbidden"}'

        with self.assertRaises(BankAPIError) as raised:
            self.client._request("GET", "/api/banks/info/")

        self.assertEqual(raised.exception.status_code, 403)
        self.assertEqual(raised.exception.payload, {"error": "forbidden"})

    def test_http_error_preserves_text_and_empty_payloads(self):
        self.server.response_status = 502
        self.server.response_body = b"upstream unavailable"

        with self.assertRaises(BankAPIError) as text_error:
            self.client._request("GET", "/api/banks/info/")
        self.assertEqual(text_error.exception.payload, "upstream unavailable")

        self.server.response_body = b""
        with self.assertRaises(BankAPIError) as empty_error:
            self.client._request("GET", "/api/banks/info/")
        self.assertIsNone(empty_error.exception.payload)

    def test_http_error_message_does_not_expose_api_key(self):
        self.server.response_status = 401
        self.server.response_body = json.dumps({"error": self.api_key}).encode()

        with self.assertRaises(BankAPIError) as raised:
            self.client._request("GET", "/api/banks/info/")

        self.assertNotIn(self.api_key, str(raised.exception))

    def test_success_with_invalid_json_raises_json_decode_error(self):
        self.server.response_body = b"not-json"

        with self.assertRaises(json.JSONDecodeError):
            self.client._request("GET", "/api/banks/info/")

    def test_success_with_invalid_utf8_raises_json_decode_error(self):
        self.server.response_body = b"\xff"

        with self.assertRaises(json.JSONDecodeError):
            self.client._request("GET", "/api/banks/info/")

    def test_transport_error_propagates(self):
        error = URLError("connection failed")

        with patch("urllib.request.urlopen", side_effect=error):
            with self.assertRaises(URLError) as raised:
                self.client._request("GET", "/api/banks/info/")

        self.assertIs(raised.exception, error)

    def test_request_uses_configured_timeout(self):
        client = BankClient(self.base_url, self.api_key, timeout=2.5)

        with patch("urllib.request.urlopen") as urlopen:
            urlopen.return_value.__enter__.return_value.read.return_value = b'{"ok": true}'
            result = client._request("GET", "/api/banks/info/")

        self.assertEqual(result, {"ok": True})
        self.assertEqual(urlopen.call_args.kwargs["timeout"], 2.5)

    def test_get_bank_info_uses_bank_info_route(self):
        self.server.response_body = b'{"id":"bank-1","name":"Example Bank"}'

        result = self.client.get_bank_info()

        self.assertEqual(result, {"id": "bank-1", "name": "Example Bank"})
        self._assert_request("GET", "/api/banks/info/")

    def test_create_verification_request_uses_account_reference(self):
        self.server.response_body = b'{"id":"request-1","status":"PENDING"}'

        result = self.client.create_verification_request(
            "00000000-0000-4000-8000-000000000000"
        )

        self.assertEqual(result, {"id": "request-1", "status": "PENDING"})
        self._assert_request(
            "POST",
            "/api/verification/request/",
            {
                "account_reference": "00000000-0000-4000-8000-000000000000",
                "claim": "AGE_OVER_18",
            },
        )

    def test_list_verification_requests_returns_decoded_list(self):
        self.server.response_body = b'[{"id":"request-1"},{"id":"request-2"}]'

        result = self.client.list_verification_requests()

        self.assertEqual(result, [{"id": "request-1"}, {"id": "request-2"}])
        self.assertIsInstance(result, list)
        self._assert_request("GET", "/api/verification/bank-requests/")

    def test_get_verification_request_uses_detail_route(self):
        self.server.response_body = b'{"id":"123e4567-e89b-12d3-a456-426614174000"}'

        result = self.client.get_verification_request(
            "123e4567-e89b-12d3-a456-426614174000"
        )

        self.assertEqual(result["id"], "123e4567-e89b-12d3-a456-426614174000")
        self._assert_request(
            "GET",
            "/api/verification/bank-requests/123e4567-e89b-12d3-a456-426614174000/",
        )

    def test_request_challenge_posts_without_a_body(self):
        self.server.response_body = b'{"challenge":"challenge-token"}'

        result = self.client.request_challenge(
            "123e4567-e89b-12d3-a456-426614174000"
        )

        self.assertEqual(result, {"challenge": "challenge-token"})
        self._assert_request(
            "POST",
            "/api/verification/123e4567-e89b-12d3-a456-426614174000/challenge/",
        )

    def test_verify_request_sends_public_signals_field(self):
        self.server.response_body = b'{"verified":true}'
        proof = {"proof": ["proof-value"]}
        public_signals = ["signal-value"]

        result = self.client.verify_request(
            "123e4567-e89b-12d3-a456-426614174000",
            proof,
            public_signals,
        )

        self.assertEqual(result, {"verified": True})
        self._assert_request(
            "POST",
            "/api/verification/123e4567-e89b-12d3-a456-426614174000/verify/",
            {"proof": proof, "publicSignals": public_signals},
        )

    def _assert_request(self, method, path, body=None):
        request = self.server.requests[-1]
        self.assertEqual(request["method"], method)
        self.assertEqual(request["path"], path)
        self.assertEqual(request["headers"]["X-Bank-API-Key"], self.api_key)
        if body is None:
            self.assertEqual(request["body"], b"")
            self.assertIsNone(request["headers"].get("Content-Type"))
        else:
            self.assertEqual(json.loads(request["body"]), body)
            self.assertEqual(request["headers"]["Content-Type"], "application/json")


if __name__ == "__main__":
    unittest.main()
