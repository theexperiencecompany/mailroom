import { z } from "zod";
import type { BounceKind, EventType } from "../../shared/status.ts";
import { ProviderError } from "./errors.ts";
import type {
  AdapterContext,
  DnsRecord,
  Page,
  ProviderAdapter,
  ProviderDomain,
  ProviderEvent,
  ProviderMessage,
} from "./types.ts";

const API = "https://api.resend.com";
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const PAGE_SIZE = 100;
const HOUR = 60 * MINUTE;

const EVENTS: Record<string, EventType> = {
  scheduled: "scheduled",
  queued: "queued",
  sent: "sent",
  delivery_delayed: "delayed",
  delivered: "delivered",
  opened: "opened",
  clicked: "clicked",
  complained: "complained",
  bounced: "bounced",
  suppressed: "suppressed",
  failed: "failed",
  canceled: "cancelled",
};

const addresses = z.array(z.string()).nullish();
const emailSchema = z.object({
  id: z.string(),
  to: z.array(z.string()),
  from: z.string(),
  created_at: z.string(),
  subject: z.string().nullish(),
  cc: addresses,
  bcc: addresses,
  reply_to: addresses,
  last_event: z.string(),
  scheduled_at: z.string().nullish(),
});
const list = <T extends z.ZodType>(item: T) =>
  z.object({ has_more: z.boolean(), data: z.array(item) });
const emailList = list(emailSchema);
/** What the metrics count, and what each count means here. */
const HOURLY = {
  delivered: "delivered",
  delivery_delayed: "delayed",
  opened: "opened",
  clicked: "clicked",
  bounced: "bounced",
  complained: "complained",
  suppressed: "suppressed",
  failed: "failed",
} as const satisfies Record<string, EventType>;
const hourList = z.object({
  data: z.array(
    z.object({
      email_id: z.string(),
      period: z.string(),
      delivered: z.number(),
      delivery_delayed: z.number(),
      opened: z.number(),
      clicked: z.number(),
      bounced: z.number(),
      complained: z.number(),
      suppressed: z.number(),
      failed: z.number(),
    }),
  ),
});

const contentSchema = z.object({ html: z.string().nullish(), text: z.string().nullish() });
/** Not in the API reference, but sent with every bounced email. */
const bounceSchema = z.object({
  bounce: z.object({
    type: z.enum(["Permanent", "Transient", "Undetermined"]),
    subType: z.string(),
    diagnosticCode: z.array(z.string()),
  }),
});
const domainSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  created_at: z.string(),
  region: z.string().nullish(),
  open_tracking: z.boolean().nullish(),
  click_tracking: z.boolean().nullish(),
});
const recordSchema = z.object({
  record: z.string(),
  type: z.string(),
  name: z.string(),
  value: z.string(),
  status: z.string().nullish(),
});
const domainDetail = domainSchema.extend({ records: z.array(recordSchema) });
const suppressionList = list(
  z.object({
    id: z.string(),
    email: z.string(),
    origin: z.enum(["bounce", "complaint", "manual"]),
    created_at: z.string(),
  }),
);

/** Resend writes "2026-04-03 22:13:42.674981+00", which Date.parse does not accept as is. */
export function parseTime(value: string): number {
  const iso = value.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
  const time = Date.parse(iso);
  if (Number.isNaN(time)) throw new ProviderError("unexpected", "Resend sent an unreadable date.");
  return time;
}

function get({ credentials, transport }: AdapterContext) {
  const headers = { Authorization: `Bearer ${credentials.apiKey}` };
  return <T>(path: string, schema: z.ZodType<T>) =>
    transport.jsonWithHeaders({ url: `${API}${path}`, headers }, schema);
}

async function all<T extends { id: string }>(
  context: AdapterContext,
  path: string,
  schema: z.ZodType<{ has_more: boolean; data: T[] }>,
): Promise<T[]> {
  const read = get(context);
  const items: T[] = [];
  for (let after = ""; ; ) {
    const { data } = await read(`${path}?limit=${PAGE_SIZE}${after}`, schema);
    items.push(...data.data);
    const last = data.data.at(-1);
    if (!data.has_more || !last) return items;
    after = `&after=${encodeURIComponent(last.id)}`;
  }
}

export function toMessage(email: z.infer<typeof emailSchema>, warnings: string[]): ProviderMessage {
  const createdAt = parseTime(email.created_at);
  const latest = EVENTS[email.last_event];
  if (!latest)
    warnings.push(`Resend reported a status Mailroom does not know: ${email.last_event}`);
  const waiting = latest === "scheduled" || latest === "queued" || latest === "cancelled";
  const events: ProviderMessage["events"] = [
    { type: waiting ? "scheduled" : "sent", at: createdAt },
  ];
  if (latest && latest !== events[0]?.type) events.push({ type: latest, at: null });
  return {
    providerId: email.id,
    from: email.from,
    to: email.to,
    cc: email.cc ?? [],
    bcc: email.bcc ?? [],
    replyTo: email.reply_to ?? [],
    subject: email.subject ?? "",
    sentAt: email.scheduled_at ? parseTime(email.scheduled_at) : createdAt,
    events,
  };
}

/**
 * The hours in which things happened to these emails.
 *
 * The email list only holds the latest state. The metrics keep every event, to the hour.
 */
async function hourlyEvents(
  context: AdapterContext,
  emails: z.infer<typeof emailSchema>[],
): Promise<Map<string, ProviderEvent[]>> {
  const events = new Map<string, ProviderEvent[]>();
  if (emails.length === 0) return events;
  const created = new Map(emails.map(({ id, created_at }) => [id, parseTime(created_at)]));
  const query = new URLSearchParams({
    // Hours are left out unless they begin inside the range.
    start_date: new Date(Math.floor(Math.min(...created.values()) / HOUR) * HOUR).toISOString(),
    dimensions: "email,period",
    granularity: "hourly",
    metrics: Object.keys(HOURLY).join(","),
    email_id: [...created.keys()].join(","),
  });
  const { data } = await get(context)(`/emails/metrics?${query}`, hourList);
  for (const row of data.data) {
    const sent = created.get(row.email_id);
    if (sent === undefined) continue;
    const hour = Date.parse(`${row.period}Z`);
    const known = events.get(row.email_id) ?? [];
    for (const metric of Object.keys(HOURLY) as (keyof typeof HOURLY)[]) {
      if (row[metric] === 0) continue;
      known.push({ type: HOURLY[metric], after: Math.max(hour, sent), by: hour + HOUR });
    }
    events.set(row.email_id, known);
  }
  return events;
}

async function* messages(
  context: AdapterContext,
  walk: { since: number | null; resume: string | null },
): AsyncGenerator<Page<ProviderMessage>> {
  const read = get(context);
  // Newest first. Pages are keyed by email id, so mail sent while we read never shifts them.
  for (let after = walk.resume; ; ) {
    const cursor = after ? `&after=${encodeURIComponent(after)}` : "";
    const { data } = await read(`/emails?limit=${PAGE_SIZE}${cursor}`, emailList);
    const last = data.data.at(-1);
    const reachedWindow = walk.since !== null && last && parseTime(last.created_at) < walk.since;
    const done = !data.has_more || !last || reachedWindow;
    const warnings: string[] = [];
    const hourly = await hourlyEvents(context, data.data);
    yield {
      items: data.data.map((email) => {
        const message = toMessage(email, warnings);
        // The untimed latest state goes last, so it only counts when no timed event covers it.
        const [sent, ...latest] = message.events as [ProviderEvent, ...ProviderEvent[]];
        return { ...message, events: [sent, ...(hourly.get(email.id) ?? []), ...latest] };
      }),
      resume: done ? null : last.id,
      warnings,
    };
    if (done) return;
    after = last.id;
  }
}

/** From "smtp; 550 5.4.4 Invalid domain<CRLF>" to "550 5.4.4 Invalid domain". */
function readable(diagnostic: string): string {
  return diagnostic
    .replace(/^smtp;\s*/i, "")
    .replaceAll("<CRLF>", " ")
    .trim();
}

function recordStatus(status: string | null | undefined): DnsRecord["status"] {
  if (status === "verified") return "verified";
  if (status === "pending" || status === "not_started") return "pending";
  if (status === "failed" || status === "temporary_failure") return "failed";
  return "unknown";
}

function domainStatus(status: string): ProviderDomain["status"] {
  if (status === "verified" || status === "partially_verified") return "verified";
  return status === "not_started" || status === "pending" ? "pending" : "failed";
}

async function domains(context: AdapterContext): Promise<ProviderDomain[]> {
  const read = get(context);
  const found: ProviderDomain[] = [];
  for (const { id } of await all(context, "/domains", list(domainSchema))) {
    const { data } = await read(`/domains/${encodeURIComponent(id)}`, domainDetail);
    found.push({
      providerId: data.id,
      name: data.name,
      status: domainStatus(data.status),
      statusDetail: data.status.replaceAll("_", " "),
      region: data.region ?? null,
      createdAt: parseTime(data.created_at),
      tracksOpens: data.open_tracking ?? null,
      tracksClicks: data.click_tracking ?? null,
      records: data.records.map((record) => ({
        purpose: record.record,
        type: record.type,
        name: record.name,
        value: record.value,
        status: recordStatus(record.status),
      })),
    });
  }
  return found;
}

export const resend: ProviderAdapter = {
  id: "resend",
  name: "Resend",
  mark: "M14.679 0c4.648 0 7.413 2.765 7.413 6.434s-2.765 6.434-7.413 6.434H12.33L24 24h-8.245l-8.88-8.44c-.636-.588-.93-1.273-.93-1.86 0-.831.587-1.565 1.713-1.883l4.574-1.224c1.737-.465 2.936-1.81 2.936-3.572 0-2.153-1.761-3.4-3.939-3.4H0V0z",
  color: 1,
  capabilities: {
    opens: true,
    clicks: true,
    complaints: true,
    eventTimes: "Resend reports the hour something happened, not the exact time",
    content: true,
    domains: true,
    suppressions: true,
    quota: "Resend does not share plan limits through its API",
    historyDays: 30,
  },
  connect: {
    fields: [
      {
        name: "apiKey",
        label: "API key",
        placeholder: "re_",
        secret: true,
        pattern: "^re_\\S+$",
        patternHint: "Resend keys start with re_",
      },
    ],
    steps: [
      "Open API keys in Resend and create a key named mailroom.",
      "Choose Full access. Resend has no read-only key, and a sending key cannot read history.",
      "Copy the key. Resend shows it once.",
    ],
    keysUrl: "https://resend.com/api-keys",
    promise:
      "Mailroom only ever reads. It cannot send, change or delete anything in Resend, even though the key could.",
  },
  allow: [/^GET https:\/\/api\.resend\.com\/(emails|domains|suppressions)(\/|$)/],
  // Resend allows 10 requests a second for the whole team, shared with your own sending.
  pace: 400,
  // A wrong key is answered with 400, and a revoked or suspended one with 403.
  classify: (status, message) => (status < 404 && /api key/i.test(message) ? "unauthorized" : null),
  refresh: { every: 5 * MINUTE, lookback: 3 * DAY, fullEvery: 6 * 60 * MINUTE },

  async verify(context) {
    await get(context)("/emails?limit=1", emailList);
  },
  messages,
  domains,

  async suppressions(context) {
    return (await all(context, "/suppressions", suppressionList)).map((entry) => ({
      providerId: entry.id,
      address: entry.email,
      reason: entry.origin,
      createdAt: parseTime(entry.created_at),
    }));
  },

  async *bounces(context, providerIds) {
    for (const providerId of providerIds) {
      const path = `/emails/${encodeURIComponent(providerId)}`;
      const { bounce } = (await get(context)(path, bounceSchema)).data;
      yield {
        providerId,
        bounce: {
          kind: bounce.type.toLowerCase() as BounceKind,
          reply: bounce.diagnosticCode.map(readable).join(" "),
        },
      };
    }
  },

  async content(context, providerId) {
    const { data } = await get(context)(`/emails/${encodeURIComponent(providerId)}`, contentSchema);
    return { html: data.html ?? null, text: data.text ?? null };
  },
};
