/** Why an email bounced, in one vocabulary for every provider. */
export const BOUNCE_REASONS = {
  no_domain: "Domain does not exist",
  no_mailbox: "Mailbox does not exist",
  full: "Mailbox is full",
  refused: "Refused by the server",
  no_answer: "Server did not answer",
  unknown: "No reason given",
} as const;
export type BounceReason = keyof typeof BOUNCE_REASONS;

/**
 * Read the reason from the receiving server's reply.
 *
 * The enhanced status codes are defined in RFC 3463. An expired message carries the code of the
 * last attempt after its own, so specific codes are looked for before "expired" ones.
 */
export function bounceReason(reply: string): BounceReason {
  const codes = [...reply.matchAll(/\b[45]\.(\d{1,3})\.(\d{1,3})\b/g)].map(
    ([, subject, detail]) => `${subject}.${detail}`,
  );
  const has = (...wanted: string[]) => wanted.some((code) => codes.includes(code));

  if (has("4.4", "1.2") || /invalid domain|domain not found|nxdomain/i.test(reply)) {
    return "no_domain";
  }
  if (has("2.2") || /over ?quota|mailbox (is )?full|out of storage/i.test(reply)) return "full";
  if (
    has("1.1", "1.0", "1.3", "1.6", "2.1") ||
    /user unknown|no such user|does not exist/i.test(reply)
  ) {
    return "no_mailbox";
  }
  if (codes.some((code) => code.startsWith("7.")) || /spam|blocked|policy/i.test(reply)) {
    return "refused";
  }
  if (has("4.1", "4.7", "4.2") || /timed? ?out|unable to connect|expired/i.test(reply)) {
    return "no_answer";
  }
  return codes.length > 0 || /\b5\d\d\b/.test(reply) ? "refused" : "unknown";
}
