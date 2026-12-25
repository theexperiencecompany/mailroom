import type { MessageDetail, MessagePage, MessageRow, TimelineEvent } from "../../shared/api.ts";
import type { BounceReason } from "../../shared/bounce.ts";
import { type Filters, STATUS_FILTERS, type StatusFilter } from "../../shared/filters.ts";
import type { BounceKind, EventType, Outcome } from "../../shared/status.ts";
import type { Db } from "../db/open.ts";
import { STATUS_SQL, where } from "./where.ts";

const PAGE_SIZE = 50;

interface Stored {
  id: number;
  connection_id: string;
  provider_id: string;
  recipient: string;
  test_recipient: number;
  addresses: string;
  subject: string;
  sender: string;
  tags: string;
  sent_at: number;
  outcome: Outcome;
  status: EventType;
  bounce_kind: BounceKind | null;
  bounce_reason: BounceReason | null;
  bounce_reply: string | null;
  type_id: number | null;
}

interface Addresses {
  to: string[];
  cc: string[];
  bcc: string[];
  replyTo: string[];
}

function toRow(row: Stored): MessageRow {
  const { to, cc, bcc } = JSON.parse(row.addresses) as Addresses;
  return {
    id: row.id,
    connectionId: row.connection_id,
    recipient: row.recipient,
    moreRecipients: Math.max(0, to.length + cc.length + bcc.length - 1),
    testRecipient: row.test_recipient === 1,
    subject: row.subject,
    sender: row.sender,
    sentAt: row.sent_at,
    outcome: row.outcome,
    status: row.status,
    bounceKind: row.bounce_kind,
    bounceReason: row.bounce_reason,
  };
}

export function listMessages(db: Db, filters: Filters, now: number): MessagePage {
  const everyStatus = where(filters, now, { status: false });
  const columns = STATUS_FILTERS.map((status) => `SUM(${STATUS_SQL[status]}) AS ${status}`);
  const { total: all, ...statuses } = db
    .prepare(
      `SELECT COUNT(*) AS total, ${columns.join(", ")} FROM messages WHERE ${everyStatus.sql}`,
    )
    .get(...everyStatus.values) as unknown as Record<StatusFilter, number | null> & {
    total: number;
  };
  const total = filters.status ? (statuses[filters.status] ?? 0) : all;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filters.page, pages);
  const { sql, values } = where(filters, now);
  const rows = db
    .prepare(`
      SELECT * FROM messages WHERE ${sql} ORDER BY sent_at DESC, id DESC LIMIT ? OFFSET ?
    `)
    .all(...values, PAGE_SIZE, (page - 1) * PAGE_SIZE) as unknown as Stored[];
  return {
    rows: rows.map(toRow),
    statuses: Object.fromEntries(
      STATUS_FILTERS.map((status) => [status, statuses[status] ?? 0]),
    ) as Record<StatusFilter, number>,
    total,
    page,
    pages,
    pageSize: PAGE_SIZE,
  };
}

/** One email with its story, and its neighbours in the list it was opened from. */
export function getMessage(
  db: Db,
  id: number,
  filters: Filters,
  now: number,
): MessageDetail | null {
  const row = db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as unknown as
    | Stored
    | undefined;
  if (!row) return null;
  const { sql, values } = where(filters, now);
  const neighbour = (compare: "<" | ">", order: "ASC" | "DESC") =>
    (
      db
        .prepare(`
          SELECT id FROM messages WHERE ${sql} AND (sent_at, id) ${compare} (?, ?)
          ORDER BY sent_at ${order}, id ${order} LIMIT 1
        `)
        .get(...values, row.sent_at, row.id) as { id: number } | undefined
    )?.id ?? null;
  return {
    ...toRow(row),
    ...(JSON.parse(row.addresses) as Addresses),
    // Providers that report each recipient separately have the address after the id.
    providerId: row.provider_id.split(" ")[0] ?? row.provider_id,
    tags: JSON.parse(row.tags) as { name: string; value: string }[],
    type: (db.prepare("SELECT id, name FROM types WHERE id = ?").get(row.type_id) ??
      null) as MessageDetail["type"],
    events: timeline(db, row.id),
    bounceReply: row.bounce_reply,
    newer: neighbour(">", "ASC"),
    older: neighbour("<", "DESC"),
  };
}

function timeline(db: Db, messageId: number): TimelineEvent[] {
  const rows = db
    .prepare(`
      SELECT type, timing, at, after, detail FROM events WHERE message_id = ?
      ORDER BY COALESCE(after, at), at
    `)
    .all(messageId) as {
    type: EventType;
    timing: "exact" | "window" | "noticed";
    at: number;
    after: number | null;
    detail: string | null;
  }[];
  return inOrder(
    rows.map(({ type, timing, at, after, detail }) => ({
      type,
      at: timing === "exact" ? at : null,
      between: timing === "exact" || after === null ? null : { after, by: at },
      noticed: timing === "noticed",
      detail,
    })),
  );
}

/** Events in the same hour have no order of their own, so put them in the order mail moves. */
const PROGRESS: EventType[] = [
  "scheduled",
  "queued",
  "sent",
  "delayed",
  "suppressed",
  "failed",
  "cancelled",
  "delivered",
  "bounced",
  "opened",
  "clicked",
  "complained",
];

function inOrder(events: TimelineEvent[]): TimelineEvent[] {
  const latest = (event: TimelineEvent) => event.at ?? event.between?.by ?? 0;
  const earliest = (event: TimelineEvent) => event.at ?? event.between?.after ?? 0;
  return events.sort((a, b) => {
    const overlap = earliest(a) <= latest(b) && earliest(b) <= latest(a);
    const progress = PROGRESS.indexOf(a.type) - PROGRESS.indexOf(b.type);
    return (overlap && progress) || latest(a) - latest(b);
  });
}
