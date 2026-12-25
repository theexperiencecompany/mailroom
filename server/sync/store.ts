import { domainOf, parseAddress } from "../../shared/address.ts";
import type { QuotaWindow } from "../../shared/api.ts";
import { bounceReason } from "../../shared/bounce.ts";
import { type BounceKind, type EventType, isTestDomain, summarise } from "../../shared/status.ts";
import type { Db } from "../db/open.ts";
import type {
  ProviderBounce,
  ProviderDailyCount,
  ProviderDomain,
  ProviderEvent,
  ProviderMessage,
  ProviderSuppression,
} from "../providers/types.ts";
import { sortIntoTypes } from "../types.ts";

/**
 * Store messages so that storing the same ones again changes nothing.
 *
 * Events only ever accumulate: a provider that forgets or only shows the latest state can
 * never erase something we already know.
 */
export function storeMessages(
  db: Db,
  connectionId: string,
  messages: ProviderMessage[],
  checkedAt: number,
): void {
  const find = db.prepare(
    "SELECT checked_at FROM messages WHERE connection_id = ? AND provider_id = ?",
  );
  const upsert = db.prepare(`
    INSERT INTO messages (
      connection_id, provider_id, sender, sender_domain, recipient, recipient_domain,
      test_recipient, addresses, subject, tags, sent_at, checked_at,
      outcome, status, opened, clicked, complained, delayed
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'sent', 0, 0, 0, 0)
    ON CONFLICT (connection_id, provider_id) DO UPDATE SET
      sent_at = MIN(sent_at, excluded.sent_at), checked_at = excluded.checked_at
    RETURNING id
  `);
  const statements = prepareState(db);
  const stored: number[] = [];

  for (const message of messages) {
    const known = find.get(connectionId, message.providerId) as { checked_at: number } | undefined;
    const recipient = parseAddress(message.to[0] ?? "").address;
    const recipientDomain = domainOf(recipient);
    const { id } = upsert.get(
      connectionId,
      message.providerId,
      message.from,
      domainOf(parseAddress(message.from).address),
      recipient,
      recipientDomain,
      Number(isTestDomain(recipientDomain)),
      JSON.stringify({
        to: message.to,
        cc: message.cc ?? [],
        bcc: message.bcc ?? [],
        replyTo: message.replyTo ?? [],
      }),
      message.subject,
      JSON.stringify(message.tags ?? []),
      message.sentAt,
      checkedAt,
    ) as { id: number };
    stored.push(id);
    for (const event of message.events) {
      storeEvent(statements, id, event, known?.checked_at ?? message.sentAt, checkedAt);
    }
    if (message.bounce) {
      setBounce(statements, id, message.bounce);
    }
    refreshSummary(statements, id);
  }
  sortIntoTypes(db, stored);
}

/** Record why an email we already have bounced. */
export function storeBounce(
  db: Db,
  connectionId: string,
  providerId: string,
  bounce: ProviderBounce,
): void {
  const { id } = db
    .prepare("SELECT id FROM messages WHERE connection_id = ? AND provider_id = ?")
    .get(connectionId, providerId) as { id: number };
  const statements = prepareState(db);
  setBounce(statements, id, bounce);
  refreshSummary(statements, id);
}

function prepareState(db: Db) {
  return {
    add: db.prepare("INSERT OR IGNORE INTO events VALUES (?, ?, ?, ?, ?, ?)"),
    forgetNoticed: db.prepare(
      "DELETE FROM events WHERE message_id = ? AND type = ? AND timing = 'noticed'",
    ),
    has: db.prepare("SELECT 1 FROM events WHERE message_id = ? AND type = ?"),
    types: db.prepare("SELECT DISTINCT type FROM events WHERE message_id = ?"),
    bounceKind: db.prepare("SELECT bounce_kind FROM messages WHERE id = ?"),
    setBounce: db.prepare(
      "UPDATE messages SET bounce_kind = ?, bounce_reason = ?, bounce_reply = ? WHERE id = ?",
    ),
    setSummary: db.prepare(`
      UPDATE messages
      SET outcome = ?, status = ?, opened = ?, clicked = ?, complained = ?, delayed = ?
      WHERE id = ?
    `),
  };
}

type State = ReturnType<typeof prepareState>;

function setBounce(state: State, messageId: number, { kind, reply }: ProviderBounce): void {
  state.setBounce.run(kind, bounceReason(reply), reply || null, messageId);
}

/** Add one event. A better-timed event replaces the bare fact, and a bare fact never repeats. */
function storeEvent(
  state: State,
  messageId: number,
  event: ProviderEvent,
  lastChecked: number,
  checkedAt: number,
): void {
  const detail = event.detail ?? null;
  if ("by" in event) {
    state.forgetNoticed.run(messageId, event.type);
    state.add.run(messageId, event.type, "window", event.by, event.after, detail);
  } else if (event.at !== null) {
    state.forgetNoticed.run(messageId, event.type);
    state.add.run(messageId, event.type, "exact", event.at, null, detail);
  } else if (!state.has.get(messageId, event.type)) {
    state.add.run(messageId, event.type, "noticed", checkedAt, lastChecked, detail);
  }
}

/** Work out a message's state again from everything known about it. */
function refreshSummary(state: State, messageId: number): void {
  const types = state.types.all(messageId) as { type: EventType }[];
  const { bounce_kind: kind } = state.bounceKind.get(messageId) as {
    bounce_kind: BounceKind | null;
  };
  const summary = summarise(new Set(types.map(({ type }) => type)), kind);
  state.setSummary.run(
    summary.outcome,
    summary.status,
    Number(summary.opened),
    Number(summary.clicked),
    Number(summary.complained),
    Number(summary.delayed),
    messageId,
  );
}

const flag = (value: boolean | null | undefined) => (value == null ? null : Number(value));

export function storeDomains(db: Db, connectionId: string, domains: ProviderDomain[]): void {
  const upsert = db.prepare(`
    INSERT INTO domains (
      connection_id, provider_id, name, status, status_detail, region, created_at,
      tracks_opens, tracks_clicks, records
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (connection_id, provider_id) DO UPDATE SET
      name = excluded.name, status = excluded.status, status_detail = excluded.status_detail,
      region = excluded.region, created_at = excluded.created_at,
      tracks_opens = excluded.tracks_opens, tracks_clicks = excluded.tracks_clicks,
      records = excluded.records
  `);
  for (const domain of domains) {
    upsert.run(
      connectionId,
      domain.providerId,
      domain.name.toLowerCase(),
      domain.status,
      domain.statusDetail,
      domain.region ?? null,
      domain.createdAt ?? null,
      flag(domain.tracksOpens),
      flag(domain.tracksClicks),
      JSON.stringify(domain.records),
    );
  }
  db.prepare(`
    DELETE FROM domains
    WHERE connection_id = ? AND provider_id NOT IN (SELECT value FROM json_each(?))
  `).run(connectionId, JSON.stringify(domains.map((domain) => domain.providerId)));
}

export function storeSuppressions(
  db: Db,
  connectionId: string,
  suppressions: ProviderSuppression[],
): void {
  db.prepare("DELETE FROM suppressions WHERE connection_id = ?").run(connectionId);
  const insert = db.prepare("INSERT OR REPLACE INTO suppressions VALUES (?, ?, ?, ?, ?, ?, ?)");
  for (const entry of suppressions) {
    insert.run(
      connectionId,
      entry.providerId,
      entry.address,
      entry.reason,
      entry.scope ?? null,
      entry.createdAt,
      entry.expiresAt ?? null,
    );
  }
}

export function storeQuota(db: Db, connectionId: string, windows: QuotaWindow[], now: number) {
  db.prepare("DELETE FROM quotas WHERE connection_id = ?").run(connectionId);
  const insert = db.prepare("INSERT INTO quotas VALUES (?, ?, ?, ?, ?, ?)");
  for (const { period, used, allowed, resetsAt } of windows) {
    insert.run(connectionId, period, used, allowed, resetsAt, now);
  }
}

/** Each day arrives as a full count, so the newest reading replaces the old one. */
export function storeDailyCounts(db: Db, connectionId: string, counts: ProviderDailyCount[]) {
  const insert = db.prepare("INSERT OR REPLACE INTO daily_counts VALUES (?, ?, ?, ?, ?)");
  for (const { day, domain, metric, count } of counts) {
    insert.run(connectionId, day, domain.toLowerCase(), metric, count);
  }
}
