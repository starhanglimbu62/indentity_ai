import assert from "node:assert/strict";
import test from "node:test";

import {
  canonicalUrl,
  getSeo,
  isIndexable,
  normalisePath,
} from "../src/lib/seo.mjs";

test("only the landing and bank portal are indexable", () => {
  assert.equal(isIndexable("/"), true);
  assert.equal(isIndexable("/bank"), true);
  assert.equal(isIndexable("/dashboard"), false);
  assert.equal(isIndexable("/verification/consent/abc"), false);
  assert.equal(isIndexable("/bank/requests/abc"), false);
  assert.equal(isIndexable("/unknown-route"), false);
});

test("private routes render noindex metadata", () => {
  assert.equal(getSeo("/login").noindex, true);
  assert.equal(getSeo("/dashboard/notifications").noindex, true);
  assert.equal(getSeo("/identity/upload").noindex, true);
  assert.equal(getSeo("/bank/login").noindex, true);
});

test("dynamic consent and result routes are classified private", () => {
  assert.equal(getSeo("/verification/consent/abc").noindex, true);
  assert.equal(getSeo("/verification/result/abc").noindex, true);
  assert.equal(getSeo("/bank/requests/abc").noindex, true);
});

test("titles match the route map", () => {
  assert.equal(getSeo("/").title, "IdentityAI — Privacy-first digital identity");
  assert.equal(getSeo("/bank").title, "Bank verification portal · IdentityAI");
  assert.equal(
    getSeo("/verification/result/abc").title,
    "Verification result · IdentityAI"
  );
});

test("canonical URLs normalise slashes", () => {
  assert.equal(canonicalUrl("/", "https://example.com/"), "https://example.com/");
  assert.equal(
    canonicalUrl("/dashboard/", "https://example.com"),
    "https://example.com/dashboard"
  );
  assert.equal(normalisePath("/requests/?tab=all"), "/requests");
});
