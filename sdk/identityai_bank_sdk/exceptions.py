class BankAPIError(Exception):
    def __init__(self, status_code: int, payload: object | None):
        self.status_code = status_code
        self.payload = payload
        super().__init__(f"Bank API request failed with status {status_code}")
