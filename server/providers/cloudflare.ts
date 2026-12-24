import PostalMime from "postal-mime";
import { z } from "zod";
import type { BounceKind, EventType } from "../../shared/status.ts";
import { ProviderError } from "./errors.ts";
import type {
  AdapterContext,
  Page,
  ProviderAdapter,
  ProviderDomain,
  ProviderMessage,
  ProviderSuppression,
  Walk,
} from "./types.ts";

const API = "https://api.cloudflare.com/client/v4";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Cloudflare refuses queries that start more than 31 days ago, so stay just inside. */
const HISTORY = 31 * DAY - HOUR;
const WINDOW = DAY;
const ROWS = 5000;

/** Delivery statuses, compared without case or separators. */
const EVENTS: Record<string, EventType> = {
  queued: "queued",
  sent: "sent",
  deferred: "delayed",
  delivered: "delivered",
  deliveryfailed: "bounced",
  bounced: "bounced",
  rejected: "suppressed",
  spamrejection: "failed",
  failed: "failed",
};

const rowSchema = z.object({
  datetime: z.string(),
  messageId: z.string(),
  from: z.string(),
  to: z.string(),
  envelopeTo: z.string(),
  subject: z.string(),
  status: z.string(),
  errorCause: z.string(),
  errorDetail: z.string(),
  isLastEvent: z.number(),
  sampleInterval: z.number(),
});
type Row = z.infer<typeof rowSchema>;

const graph = <T extends z.ZodType>(account: T) =>
  z.object({
    data: z.object({ viewer: z.object({ accounts: z.array(account) }) }).nullable(),
    errors: z
      .array(
        z.object({
          message: z.string(),
          extensions: z.object({ code: z.string().optional() }).nullish(),
        }),
      )
      .nullish(),
  });

const EVENTS_QUERY = `
  query ($account: string!, $from: Time!, $to: Time!) {
    viewer {
      accounts(filter: { accountTag: $account }) {
        emailSendingAdaptive(
          filter: { datetime_geq: $from, datetime_lt: $to }
          limit: ${ROWS}
          orderBy: [datetime_ASC]
        ) {
          datetime messageId from to envelopeTo subject status
          errorCause errorDetail isLastEvent sampleInterval
        }
      }
    }
  }`;

const COMPLAINTS_QUERY = `
  query ($account: string!, $from: Date!, $to: Date!) {
    viewer {
      accounts(filter: { accountTag: $account }) {
        emailComplaintsAdaptiveGroups(filter: { date_geq: $from, date_leq: $to }, limit: 10000) {
          count
          dimensions { deliveryDate sendingDomain }
        }
      }
    }
  }`;

const auth = ({ credentials }: AdapterContext) => ({
  Authorization: `Bearer ${credentials.apiToken}`,
});

const get = <T>(context: AdapterContext, path: string, schema: z.ZodType<T>) =>
  context.transport.json({ url: `${API}${path}`, headers: auth(context) }, schema);

const accountPath = ({ credentials }: AdapterContext) => `/accounts/${credentials.accountId}`;

async function query<T>(
  context: AdapterContext,
  text: string,
  variables: Record<string, string>,
  account: z.ZodType<T>,
): Promise<T> {
  const reply = await context.transport.json(
    {
      method: "POST",
      url: `${API}/graphql`,
      headers: { ...auth(context), "Content-Type": "application/json" },
      body: JSON.stringify({
        query: text,
        variables: { account: context.credentials.accountId, ...variables },
      }),
    },
    graph(account),
  );
  const failure = reply.errors?.[0];
  if (failure?.extensions?.code === "authz") {
    throw new ProviderError(
      "forbidden",
      "This token cannot read sending events. Add Account Analytics: Read to it.",
    );
  }
  const found = reply.data?.viewer.accounts[0];
  if (failure || !found) {
    throw new ProviderError("unexpected", failure?.message ?? "Cloudflare returned no account.");
  }
  return found;
}

const isoSeconds = (time: number) => `${new Date(time).toISOString().slice(0, 19)}Z`;

function bounceKind(reply: string): BounceKind {
  const code = /\b([45])\d\d\b/.exec(reply)?.[1];
  return code === "5" ? "permanent" : code === "4" ? "transient" : "undetermined";
}

/** One email per recipient: Cloudflare reports each recipient's delivery on its own. */
export function toMessages(rows: Row[], warnings: Set<string>): ProviderMessage[] {
  const messages = new Map<string, ProviderMessage>();
  for (const row of rows) {
    if (row.sampleInterval > 1) {
      warnings.add("Cloudflare sampled its data, so these counts are lower than the truth");
    }
    let type = EVENTS[row.status.toLowerCase().replace(/[^a-z]/g, "")];
    if (!type) {
      warnings.add(`Cloudflare reported a status Mailroom does not know: ${row.status}`);
      type = "sent";
    }
    // A failed attempt with more to come is a delay, not a bounce.
    if (type === "bounced" && row.isLastEvent === 0) type = "delayed";

    const at = Date.parse(row.datetime);
    const reply = [row.errorDetail, row.errorCause].find(Boolean);
    const id = `${row.messageId} ${row.envelopeTo}`;
    const message = messages.get(id) ?? {
      providerId: id,
      from: row.from,
      to: [row.envelopeTo || row.to],
      subject: row.subject,
      sentAt: at,
      events: [],
    };
    message.sentAt = Math.min(message.sentAt, at);
    message.events.push({ type, at, detail: reply });
    if (type === "bounced") message.bounce = { kind: bounceKind(reply ?? ""), reply: reply ?? "" };
    messages.set(id, message);
  }
  return [...messages.values()];
}

/** Events arrive in time order and never change, so walk forward through short windows. */
async function* messages(
  context: AdapterContext,
  walk: Walk,
): AsyncGenerator<Page<ProviderMessage>> {
  const end = context.now();
  const account = z.object({ emailSendingAdaptive: z.array(rowSchema) });
  let from = Math.max(walk.resume ? Number(walk.resume) : (walk.since ?? 0), end - HISTORY);
  while (from < end) {
    const to = Math.min(end, from + WINDOW);
    const range = { from: isoSeconds(from), to: isoSeconds(to + 1000) };
    const { emailSendingAdaptive: rows } = await query(context, EVENTS_QUERY, range, account);
    const last = rows.at(-1);
    // A full page may stop mid-window: go on from its last row. Repeated rows change nothing.
    const cut = rows.length === ROWS && last ? Date.parse(last.datetime) : null;
    if (cut !== null && cut <= from) {
      throw new ProviderError("unexpected", `Cloudflare holds over ${ROWS} events in one second.`);
    }
    from = cut ?? to;
    const warnings = new Set<string>();
    yield {
      items: toMessages(rows, warnings),
      resume: from < end ? String(from) : null,
      warnings: [...warnings],
    };
  }
}

const limitsSchema = z.object({
  result: z.object({
    quota: z.object({ value: z.number(), unit: z.string() }),
    usage: z.object({ sent: z.number(), resets_at: z.string().nullable() }),
  }),
});

const suppressionPage = z.object({
  result: z.array(
    z.object({
      id: z.string(),
      email: z.string(),
      reason: z.string(),
      created_at: z.string(),
      expires_at: z.string().nullable(),
      scope: z.object({ type: z.string(), value: z.string().nullish() }),
    }),
  ),
  result_info: z.object({ next_cursor: z.string().nullable() }),
});

const paged = <T extends z.ZodType>(item: T) =>
  z.object({
    result: z.array(item).nullish(),
    result_info: z.object({ total_pages: z.number().optional() }).nullish(),
  });
const zonePage = paged(z.object({ id: z.string() }));
const senderPage = paged(
  z.object({
    tag: z.string(),
    name: z.string(),
    enabled: z.boolean(),
    created: z.string().nullish(),
  }),
);
const recordPage = paged(z.object({ type: z.string(), name: z.string(), content: z.string() }));

async function allPages<T>(
  context: AdapterContext,
  path: string,
  schema: z.ZodType<{ result?: T[] | null; result_info?: { total_pages?: number } | null }>,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const join = path.includes("?") ? "&" : "?";
    const reply = await get(context, `${path}${join}page=${page}&per_page=50`, schema);
    items.push(...(reply.result ?? []));
    if (page >= (reply.result_info?.total_pages ?? 1)) return items;
  }
}

function purposeOf(record: { type: string; name: string; content: string }): string {
  if (/_domainkey/i.test(record.name)) return "DKIM";
  if (/_dmarc/i.test(record.name)) return "DMARC";
  if (/v=spf1/i.test(record.content)) return "SPF";
  return record.type === "MX" ? "Return path" : "Other";
}

async function domains(context: AdapterContext): Promise<ProviderDomain[]> {
  const zones = await allPages(
    context,
    `/zones?account.id=${context.credentials.accountId}`,
    zonePage,
  );
  if (zones.length === 0) {
    throw new ProviderError(
      "forbidden",
      "This token cannot see your domains. Add Zone: Read to it.",
    );
  }
  const found: ProviderDomain[] = [];
  for (const zone of zones) {
    const base = `/zones/${zone.id}/email/sending/subdomains`;
    for (const sender of await allPages(context, base, senderPage)) {
      const records = await allPages(context, `${base}/${sender.tag}/dns`, recordPage);
      found.push({
        providerId: sender.tag,
        name: sender.name,
        status: sender.enabled ? "verified" : "pending",
        statusDetail: sender.enabled ? "enabled for sending" : "sending is off",
        createdAt: sender.created ? Date.parse(sender.created) : null,
        records: records.map((record) => ({
          purpose: purposeOf(record),
          type: record.type,
          name: record.name,
          value: record.content,
          status: "unknown",
        })),
      });
    }
  }
  return found;
}

async function suppressions(context: AdapterContext): Promise<ProviderSuppression[]> {
  const found: ProviderSuppression[] = [];
  const path = `${accountPath(context)}/email/sending/suppressions?per_page=1000`;
  for (let cursor = ""; ; ) {
    const page = await get(context, `${path}${cursor}`, suppressionPage);
    for (const entry of page.result) {
      found.push({
        providerId: entry.id,
        address: entry.email,
        reason: /bounce/.test(entry.reason)
          ? "bounce"
          : /complaint|spam/.test(entry.reason)
            ? "complaint"
            : "manual",
        scope: entry.scope.value ?? null,
        createdAt: Date.parse(entry.created_at),
        expiresAt: entry.expires_at ? Date.parse(entry.expires_at) : null,
      });
    }
    if (!page.result_info.next_cursor) return found;
    cursor = `&cursor=${encodeURIComponent(page.result_info.next_cursor)}`;
  }
}

export const cloudflare: ProviderAdapter = {
  id: "cloudflare",
  name: "Cloudflare",
  mark: "M16.5088 16.8447c.1475-.5068.0908-.9707-.1553-1.3154-.2246-.3164-.6045-.499-1.0615-.5205l-8.6592-.1123a.1559.1559 0 0 1-.1333-.0713c-.0283-.042-.0351-.0986-.021-.1553.0278-.084.1123-.1484.2036-.1562l8.7359-.1123c1.0351-.0489 2.1601-.8868 2.5537-1.9136l.499-1.3013c.0215-.0561.0293-.1128.0147-.168-.5625-2.5463-2.835-4.4453-5.5499-4.4453-2.5039 0-4.6284 1.6177-5.3876 3.8614-.4927-.3658-1.1187-.5625-1.794-.499-1.2026.119-2.1665 1.083-2.2861 2.2856-.0283.31-.0069.6128.0635.894C1.5683 13.171 0 14.7754 0 16.752c0 .1748.0142.3515.0352.5273.0141.083.0844.1475.1689.1475h15.9814c.0909 0 .1758-.0645.2032-.1553l.12-.4268zm2.7568-5.5634c-.0771 0-.1611 0-.2383.0112-.0566 0-.1054.0415-.127.0976l-.3378 1.1744c-.1475.5068-.0918.9707.1543 1.3164.2256.3164.6055.498 1.0625.5195l1.8437.1133c.0557 0 .1055.0263.1329.0703.0283.043.0351.1074.0214.1562-.0283.084-.1132.1485-.204.1553l-1.921.1123c-1.041.0488-2.1582.8867-2.5527 1.914l-.1406.3585c-.0283.0713.0215.1416.0986.1416h6.5977c.0771 0 .1474-.0489.169-.126.1122-.4082.1757-.837.1757-1.2803 0-2.6025-2.125-4.727-4.7344-4.727",
  color: 2,
  capabilities: {
    opens: "Cloudflare does not track opens",
    clicks: "Cloudflare does not track clicks",
    complaints: "Cloudflare counts complaints by day, without saying which email they were about",
    eventTimes: true,
    content: true,
    domains: true,
    suppressions: true,
    quota: true,
    historyDays: 31,
  },
  connect: {
    fields: [
      {
        name: "accountId",
        label: "Account ID",
        placeholder: "32 characters",
        secret: false,
        pattern: "^[0-9a-f]{32}$",
        patternHint: "An account ID is 32 letters and digits",
      },
      { name: "apiToken", label: "API token", placeholder: "Token", secret: true },
    ],
    steps: [
      "Create a custom token in Cloudflare.",
      "Give it Account, Email Sending: Read and Account Analytics: Read.",
      "Add Zone: Read to see your domains here too.",
      "Your account ID is in the address bar of the Cloudflare dashboard.",
    ],
    keysUrl: "https://dash.cloudflare.com/profile/api-tokens",
    promise: "Mailroom only ever reads. A read-only token is all it needs.",
  },
  allow: [
    /^GET https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/[0-9a-f]{32}\/email\/sending\//,
    /^GET https:\/\/api\.cloudflare\.com\/client\/v4\/zones(\/|$)/,
    // GraphQL reads are sent as POST. The schema has no mutations.
    /^POST https:\/\/api\.cloudflare\.com\/client\/v4\/graphql$/,
  ],
  pace: 300,
  classify: (status, message) =>
    status === 400 && /authenticat|authorization/i.test(message) ? "unauthorized" : null,
  refresh: { every: 5 * MINUTE, lookback: 2 * HOUR, fullEvery: DAY },

  async verify(context) {
    await get(context, `${accountPath(context)}/email/sending/limits`, limitsSchema);
  },
  messages,
  domains,
  suppressions,

  async quota(context) {
    const path = `${accountPath(context)}/email/sending/limits`;
    const { quota, usage } = (await get(context, path, limitsSchema)).result;
    if (quota.unit !== "day") {
      throw new ProviderError("unexpected", `Cloudflare now counts by ${quota.unit}, not by day.`);
    }
    const resetsAt = usage.resets_at ? Date.parse(usage.resets_at) : null;
    return [{ period: "day", used: usage.sent, allowed: quota.value, resetsAt }];
  },

  async dailyCounts(context, since) {
    const day = (time: number) => new Date(time).toISOString().slice(0, 10);
    const { emailComplaintsAdaptiveGroups: groups } = await query(
      context,
      COMPLAINTS_QUERY,
      // Counted from midnight of the first day, so a day less keeps it inside the history.
      { from: day(Math.max(since, context.now() - HISTORY + DAY)), to: day(context.now()) },
      z.object({
        emailComplaintsAdaptiveGroups: z.array(
          z.object({
            count: z.number(),
            dimensions: z.object({ deliveryDate: z.string(), sendingDomain: z.string() }),
          }),
        ),
      }),
    );
    return groups.map(({ count, dimensions }) => ({
      day: dimensions.deliveryDate,
      domain: dimensions.sendingDomain,
      metric: "complained",
      count,
    }));
  },

  async content(context, providerId) {
    const [messageId = ""] = providerId.split(" ");
    const { text: raw } = await context.transport.send({
      url: `${API}${accountPath(context)}/email/sending/messages/${encodeURIComponent(messageId)}`,
      headers: auth(context),
    });
    const { html, text } = await PostalMime.parse(raw);
    return { html: html ?? null, text: text ?? null };
  },
};
