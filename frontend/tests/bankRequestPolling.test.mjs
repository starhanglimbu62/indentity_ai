import assert from "node:assert/strict";
import test from "node:test";

import {
  BANK_REQUEST_POLL_INTERVAL_MS,
  shouldPollBankRequest,
} from "../src/lib/bankRequestPolling.mjs";

test("polls active bank requests every ten seconds", () => {
  assert.equal(BANK_REQUEST_POLL_INTERVAL_MS, 10_000);
});

test("should poll pending and approved requests", () => {
  assert.equal(shouldPollBankRequest("PENDING"), true);
  assert.equal(shouldPollBankRequest("APPROVED"), true);
});

test("should not poll terminal request statuses", () => {
  assert.equal(shouldPollBankRequest("DENIED"), false);
  assert.equal(shouldPollBankRequest("VERIFIED"), false);
  assert.equal(shouldPollBankRequest("EXPIRED"), false);
});
