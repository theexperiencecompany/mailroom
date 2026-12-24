import { describe, expect, test } from "vitest";
import { toMessages } from "../server/providers/cloudflare.ts";
import { connected, count, fakeProvider } from "./helpers.ts";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const ACCOUNT = "0123456789abcdef0123456789abcdef";

const row = (over: Partial<Parameters<typeof toMessages>[0][number]> = {}) => ({
  datetime: "2026-12-20T10:00:00Z",
  messageId: "<m1@send.example>",
  from: "Mail <hello@send.example>",
  to: "ada@inbox.example",
  envelopeTo: "ada@inbox.example",
  subject: "Hello",
  status: "delivered",
  errorCause: "",
  errorDetail: "",
  isLastEvent: 1,
  sampleInterval: 1,
  ...over,
});

describe("mapping", () => {
  test("joins the events of one delivery and keeps recipients apart", () => {
    const messages = toMessages(
      [
        row({ status: "sent", datetime: "2026-12-20T09:59:58Z", isLastEvent: 0 }),
        row(),
        row({ envelopeTo: "bob@inbox.example" }),
      ],
      new Set(),
    );
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      sentAt: Date.parse("2026-12-20T09:59:58Z"),
      events: [{ type: "sent" }, { type: "delivered" }],
    });
  });

  test("a final failure is a bounce with its reason, a failure being retried is a delay", () => {
    const errorDetail = "550 5.1.1 User unknown";
    const [final] = toMessages([row({ status: "deliveryFailed", errorDetail })], new Set());
    expect(final?.events[0]?.type).toBe("bounced");
    expect(final?.bounce).toEqual({ kind: "permanent", reply: errorDetail });
    const [retrying] = toMessages(
      [row({ status: "deliveryFailed", errorDetail: "451 4.2.0 Try later", isLastEvent: 0 })],
      new Set(),
    );
    expect(retrying?.events[0]?.type).toBe("delayed");
    expect(retrying?.bounce).toBeUndefined();
  });

  test.each([
    ["rejected", "suppressed"],
    ["spamRejection", "failed"],
    ["sent", "sent"],
  ])("%s becomes %s", (status, type) => {
    expect(toMessages([row({ status })], new Set())[0]?.events[0]?.type).toBe(type);
  });

  test("says when data was sampled or a status is new", () => {
    const warnings = new Set<string>();
    toMessages([row({ sampleInterval: 10 }), row({ status: "vaporised" })], warnings);
    expect([...warnings].join()).toMatch(/sampled.*vaporised/);
  });
});

/** Recorded from the live API on 2026-12-24, with addresses replaced. */
const live = {
  limits: {
    result: {
      quota: { value: 2000, unit: "day" },
      usage: { sent: 0, over_quota: false, resets_at: null },
      recipient_mode: "arbitrary",
    },
    success: true,
  },
  suppression: {
    id: "bd4cd28d-540f-4d33-9014-ff49d369c6b6",
    email: "ada@inbox.example",
    reason: "hard_bounce",
    created_at: "2026-11-29T03:17:52.363Z",
    expires_at: null,
    read_only: false,
    scope: { type: "sending_domain", value: "send.example" },
  },
  noAnalytics: {
    data: null,
    errors: [
      {
        message: "not authorized for that account",
        path: ["viewer", "accounts", "0", "emailSendingAdaptive"],
        extensions: { code: "authz" },
      },
    ],
  },
  noZones: { result: [], result_info: { page: 1, per_page: 50, total_pages: 0, count: 0 } },
};

const connect = (graphql: (query: string, variables: Record<string, string>) => unknown) => {
  const api = fakeProvider((url, body) => {
    if (url.pathname.endsWith("/graphql")) {
      const { query, variables } = JSON.parse(body);
      return Response.json(graphql(query, variables));
    }
    if (url.pathname.endsWith("/limits")) return Response.json(live.limits);
    if (url.pathname.endsWith("/suppressions")) {
      const second = url.searchParams.get("cursor") === "page 2";
      return Response.json({
        result: [{ ...live.suppression, id: second ? "b" : "a" }],
        result_info: { next_cursor: second ? null : "page 2" },
      });
    }
    return Response.json(live.noZones);
  });
  const credentials = { accountId: ACCOUNT, apiToken: "token" };
  return {
    api,
    ...connected({ provider: "cloudflare", credentials, fetch: api.fetch, now: () => NOW }),
  };
};

const events = (rows: unknown[]) => ({
  data: { viewer: { accounts: [{ emailSendingAdaptive: rows }] } },
  errors: null,
});
const noComplaints = {
  data: { viewer: { accounts: [{ emailComplaintsAdaptiveGroups: [] }] } },
};

describe("syncing", () => {
  test("a token without analytics still brings in what it can, and names the missing permission", async () => {
    const { db, id, engine } = connect(() => live.noAnalytics);
    await engine.sync(id);
    expect(db.prepare("SELECT used, allowed FROM quotas").get()).toEqual({
      used: 0,
      allowed: 2000,
    });
    expect(count(db, "suppressions")).toBe(2);
    const error = db.prepare("SELECT error_kind, error_message FROM streams WHERE name = ?");
    expect(error.get("messages")).toMatchObject({ error_kind: "forbidden" });
    expect((error.get("messages") as { error_message: string }).error_message).toContain(
      "Account Analytics: Read",
    );
    expect((error.get("domains") as { error_message: string }).error_message).toContain("Zone");
  });

  test("asks for spam reports from a first day Cloudflare still answers for", async () => {
    const spans: number[] = [];
    const { id, engine } = connect((query, { from = "" }) => {
      if (!query.includes("Complaints")) return events([]);
      // Cloudflare counts from the start of the first day, and refuses more than 31 days.
      spans.push((NOW - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
      return noComplaints;
    });
    await engine.sync(id);
    expect(spans).toHaveLength(1);
    expect(spans[0]).toBeLessThanOrEqual(31);
    expect(spans[0]).toBeGreaterThan(29);
  });

  test("covers every day once, and overlapping reads never count an event twice", async () => {
    const seen: string[] = [];
    const { db, id, engine } = connect((query, { from = "", to = "" }) => {
      if (query.includes("Complaints")) return noComplaints;
      seen.push(from);
      const at = "2026-12-20T10:00:00Z";
      return events(from <= at && at < to ? [row({ datetime: at })] : []);
    });
    await engine.sync(id);
    expect(seen).toHaveLength(31);
    db.exec("UPDATE streams SET last_full = NULL");
    await engine.sync(id);
    expect([count(db, "messages"), count(db, "events")]).toEqual([1, 1]);
  });

  test("goes on from the last row when a window holds more than one page", async () => {
    const start = Date.parse("2026-12-20T00:00:00Z");
    const all = Array.from({ length: 7000 }, (_, index) =>
      row({
        messageId: `<m${index}@send.example>`,
        datetime: `${new Date(start + index * 1000).toISOString().slice(0, 19)}Z`,
      }),
    );
    const { db, id, engine } = connect((query, { from = "", to = "" }) =>
      query.includes("Complaints")
        ? noComplaints
        : events(all.filter((r) => from <= r.datetime && r.datetime < to).slice(0, 5000)),
    );
    await engine.sync(id);
    expect(count(db, "messages")).toBe(7000);
  });
});
