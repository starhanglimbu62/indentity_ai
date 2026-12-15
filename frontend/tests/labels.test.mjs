import assert from "node:assert/strict";
import test from "node:test";

import {
  claimLabel,
  requestStatusLabel,
  requestStatusTone,
} from "../src/lib/labels.mjs";

test("claim labels are human readable", () => {
  assert.equal(claimLabel("AGE_OVER_18"), "Over 18");
  assert.equal(claimLabel("CUSTOM_CLAIM"), "CUSTOM_CLAIM");
});

test("consumer statuses explain what to do", () => {
  assert.equal(requestStatusLabel("PENDING", "consumer"), "Needs your review");
  assert.equal(requestStatusLabel("APPROVED", "consumer"), "Consent given");
  assert.equal(requestStatusLabel("VERIFIED", "consumer"), "Verified");
  assert.equal(requestStatusLabel("DENIED", "consumer"), "Denied");
  assert.equal(requestStatusLabel("EXPIRED", "consumer"), "Expired");
});

test("bank statuses describe customer progress", () => {
  assert.equal(requestStatusLabel("PENDING", "bank"), "Awaiting customer");
  assert.equal(requestStatusLabel("APPROVED", "bank"), "Consent received");
  assert.equal(requestStatusLabel("VERIFIED", "bank"), "Verified");
  assert.equal(requestStatusLabel("DENIED", "bank"), "Declined");
  assert.equal(requestStatusLabel("EXPIRED", "bank"), "Expired");
});

test("status tones map to badge tones", () => {
  assert.equal(requestStatusTone("PENDING"), "warning");
  assert.equal(requestStatusTone("APPROVED"), "info");
  assert.equal(requestStatusTone("VERIFIED"), "success");
  assert.equal(requestStatusTone("DENIED"), "danger");
  assert.equal(requestStatusTone("EXPIRED"), "neutral");
  assert.equal(requestStatusTone("UNKNOWN"), "neutral");
});
