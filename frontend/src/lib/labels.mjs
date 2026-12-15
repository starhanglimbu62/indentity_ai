/**
 * @typedef {"PENDING" | "APPROVED" | "DENIED" | "VERIFIED" | "EXPIRED" | string} RequestStatus
 * @typedef {"consumer" | "bank"} RequestAudience
 * @typedef {"neutral" | "info" | "success" | "warning" | "danger"} StatusTone
 */

const CONSUMER_STATUS = {
  PENDING: "Needs your review",
  APPROVED: "Consent given",
  VERIFIED: "Verified",
  DENIED: "Denied",
  EXPIRED: "Expired",
};

const BANK_STATUS = {
  PENDING: "Awaiting customer",
  APPROVED: "Consent received",
  VERIFIED: "Verified",
  DENIED: "Declined",
  EXPIRED: "Expired",
};

const STATUS_TONE = {
  PENDING: "warning",
  APPROVED: "info",
  VERIFIED: "success",
  DENIED: "danger",
  EXPIRED: "neutral",
};

/** @param {string} claim */
export function claimLabel(claim) {
  if (claim === "AGE_OVER_18") return "Over 18";
  return claim;
}

/**
 * @param {RequestStatus} status
 * @param {RequestAudience} [audience]
 */
export function requestStatusLabel(status, audience = "bank") {
  const map = audience === "consumer" ? CONSUMER_STATUS : BANK_STATUS;
  return map[status] ?? status;
}

/** @param {RequestStatus} status @returns {StatusTone} */
export function requestStatusTone(status) {
  return STATUS_TONE[status] ?? "neutral";
}
