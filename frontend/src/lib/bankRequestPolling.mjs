/**
 * @typedef {"PENDING" | "APPROVED" | "DENIED" | "VERIFIED" | "EXPIRED"} BankRequestStatus
 */

export const BANK_REQUEST_POLL_INTERVAL_MS = 10_000;

/**
 * @param {BankRequestStatus} status
 */
export function shouldPollBankRequest(status) {
  return status === "PENDING" || status === "APPROVED";
}
