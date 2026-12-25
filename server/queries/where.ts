import type { Filters, StatusFilter } from "../../shared/filters.ts";
import { rangeBounds } from "../../shared/range.ts";

export type Value = string | number | null;

export interface Where {
  sql: string;
  values: Value[];
}

/** What each status filter means. Milestones, so they agree with the numbers on the overview. */
export const STATUS_SQL: Record<StatusFilter, string> = {
  delivered: "outcome = 'delivered'",
  opened: "outcome = 'delivered' AND opened = 1",
  clicked: "outcome = 'delivered' AND clicked = 1",
  unopened: "outcome = 'delivered' AND opened = 0",
  complained: "complained = 1",
  bounced: "outcome = 'bounced'",
  delayed: "delayed = 1",
  pending: "outcome = 'pending'",
  suppressed: "outcome = 'suppressed'",
  failed: "outcome = 'failed'",
};

/** Turn filters into SQL over the messages table. Every value is bound, never pasted in. */
export function where(filters: Filters, now: number, options: { status?: boolean } = {}): Where {
  const { start, end } = rangeBounds(filters.range, now);
  const parts = ["sent_at >= ? AND sent_at < ?", ...scope(filters).parts];
  const values: Value[] = [start, end, ...scope(filters).values];
  if (filters.query) {
    parts.push(
      "(recipient LIKE ? ESCAPE '\\' OR subject LIKE ? ESCAPE '\\' OR sender LIKE ? ESCAPE '\\' OR substr(provider_id, 1, instr(provider_id || ' ', ' ') - 1) = ?)",
    );
    const like = `%${filters.query.replace(/[\\%_]/g, "\\$&")}%`;
    values.push(like, like, like, filters.query);
  }
  if (filters.recipient) {
    parts.push("recipient_domain = ?");
    values.push(filters.recipient);
  }
  if (filters.reason) {
    parts.push("outcome = 'bounced' AND COALESCE(bounce_reason, 'unknown') = ?");
    values.push(filters.reason);
  }
  if (filters.status && options.status !== false) parts.push(STATUS_SQL[filters.status]);
  return { sql: parts.join(" AND "), values };
}

/** The filters that also make sense outside one list: where it was sent from, its type, and test mail. */
export function scope(filters: Filters): { parts: string[]; values: Value[] } {
  const parts: string[] = [];
  const values: Value[] = [];
  if (filters.connection) {
    parts.push("connection_id = ?");
    values.push(filters.connection);
  }
  if (filters.sender) {
    parts.push("sender_domain = ?");
    values.push(filters.sender);
  }
  if (filters.type === "none") parts.push("type_id IS NULL");
  else if (filters.type !== null) {
    parts.push("type_id = ?");
    values.push(filters.type);
  }
  if (filters.hideTest) parts.push("test_recipient = 0");
  return { parts, values };
}
