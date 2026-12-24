import { describe, expect, test } from "vitest";
import { parseTime, resend, toMessage } from "../server/providers/resend.ts";
import { getMessage } from "../server/queries/messages.ts";
import { parseFilters } from "../shared/filters.ts";
import { connected, count, fakeProvider } from "./helpers.ts";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-24T12:00:00Z");

interface Email {
  id: string;
  created_at: string;
  last_event: string;
  to: string[];
}

const email = (index: number, last_event = "delivered"): Email => ({
  id: `email-${index}`,
  created_at: new Date(NOW - index * 3_600_000).toISOString().replace("T", " ").replace("Z", "+00"),
  last_event,
  to: [`person${index}@example.net`],
});

type Hour = {
  email_id: string;
  period: string;
  opened?: number;
  delivered?: number;
  bounced?: number;
};
const noCounts = {
  delivered: 0,
  delivery_delayed: 0,
  opened: 0,
  clicked: 0,
  bounced: 0,
  complained: 0,
  suppressed: 0,
  failed: 0,
};

/** Resend's read endpoints, paging by id exactly as documented. */
function resendApi(emails: Email[], options: { failAfterPages?: number; hours?: Hour[] } = {}) {
  let pages = 0;
  return fakeProvider((url) => {
    if (url.pathname === "/emails/metrics") {
      const asked = url.searchParams.get("email_id")?.split(",") ?? [];
      // Like the live API: an hour that began before start_date is left out.
      const start = Date.parse(url.searchParams.get("start_date") ?? "");
      const hours = (options.hours ?? []).filter(
        (hour) => asked.includes(hour.email_id) && Date.parse(`${hour.period}Z`) >= start,
      );
      return Response.json({ data: hours.map((hour) => ({ ...noCounts, ...hour })) });
    }
    if (url.pathname.startsWith("/emails/")) {
      const diagnosticCode = ["smtp; 550 5.4.4 Invalid domain"];
      return Response.json({ bounce: { type: "Transient", subType: "General", diagnosticCode } });
    }
    if (url.pathname !== "/emails") return Response.json({ has_more: false, data: [] });
    if (options.failAfterPages !== undefined && pages >= options.failAfterPages) {
      return Response.json({ message: "stop here" }, { status: 418 });
    }
    pages++;
    const after = url.searchParams.get("after");
    const start = after ? emails.findIndex((entry) => entry.id === after) + 1 : 0;
    const data = emails.slice(start, start + 100).map((entry) => ({
      ...entry,
      from: "Mail <hello@send.example>",
      subject: "Hello",
    }));
    return Response.json({ has_more: start + 100 < emails.length, data });
  });
}

const connect = (api: ReturnType<typeof resendApi>, now = () => NOW) =>
  connected({ provider: "resend", credentials: { apiKey: "re_test" }, fetch: api.fetch, now });

describe("mapping", () => {
  test("reads Resend's date format", () => {
    expect(parseTime("2026-04-03 22:13:42.674981+00")).toBe(Date.parse("2026-04-03T22:13:42.674Z"));
  });

  test("keeps the send time exact and leaves the latest state without a time", () => {
    const base = { from: "a@b.co", subject: null };
    const mapped = toMessage({ ...email(0, "clicked"), ...base }, []);
    expect(mapped.events).toEqual([
      { type: "sent", at: NOW },
      { type: "clicked", at: null },
    ]);
    expect(toMessage({ ...email(0, "delivery_delayed"), ...base }, []).events[1]?.type).toBe(
      "delayed",
    );
  });

  test("a status it does not know becomes a warning, not a guess", () => {
    const warnings: string[] = [];
    const mapped = toMessage({ ...email(0, "teleported"), from: "a@b.co", subject: "" }, warnings);
    expect(mapped.events.map(({ type }) => type)).toEqual(["sent"]);
    expect(warnings[0]).toContain("teleported");
  });
});

describe("syncing", () => {
  test("reads every page, and reading again adds nothing", async () => {
    const emails = Array.from({ length: 250 }, (_, index) => email(index));
    const { db, id, engine } = connect(resendApi(emails));
    await engine.sync(id);
    const before = [count(db, "messages"), count(db, "events")];
    await engine.sync(id);
    expect(before).toEqual([250, 500]);
    expect([count(db, "messages"), count(db, "events")]).toEqual(before);
  });

  test("continues where it stopped, without skipping mail that arrived in between", async () => {
    const emails = Array.from({ length: 450 }, (_, index) => email(index + 1));
    const broken = resendApi(emails, { failAfterPages: 2 });
    let current = broken.fetch;
    let now = NOW;
    const { db, id, engine } = connected({
      provider: "resend",
      credentials: { apiKey: "re_test" },
      fetch: (request) => current(request),
      now: () => now,
    });
    await engine.sync(id);
    expect(count(db, "messages")).toBe(200);

    const recovered = resendApi([email(0), ...emails]);
    current = recovered.fetch;
    now += 10 * DAY;
    await engine.sync(id);
    const firstPage = recovered.requests.find(({ url }) => url.searchParams.get("limit") === "100");
    expect(firstPage?.url.searchParams.get("after")).toBe("email-200");
    expect(count(db, "messages")).toBe(450);
    // The next sync must look back from when this walk began, not from when it was picked up.
    const { last_ok } = db.prepare("SELECT last_ok FROM streams WHERE name = 'messages'").get() as {
      last_ok: number;
    };
    expect(last_ok).toBe(NOW);
    await engine.sync(id);
    expect(count(db, "messages")).toBe(451);
  });

  test("a later state updates the email instead of adding one, and nothing is unlearned", async () => {
    const emails = [email(0, "delivered")];
    let now = NOW;
    const { db, id, engine } = connect(resendApi(emails), () => now);
    await engine.sync(id);
    (emails[0] as Email).last_event = "opened";
    now += 300_000;
    await engine.sync(id);
    expect(count(db, "messages")).toBe(1);
    expect(db.prepare("SELECT outcome, status, opened FROM messages").get()).toEqual({
      outcome: "delivered",
      status: "opened",
      opened: 1,
    });
    expect(db.prepare("SELECT timing, after, at FROM events WHERE type = 'opened'").get()).toEqual({
      timing: "noticed",
      after: NOW,
      at: NOW + 300_000,
    });
  });

  test("finds everything the latest state leaves out, and times it to the hour", async () => {
    const emails = [{ ...email(3, "delivered"), created_at: "2026-12-24 09:20:00+00" }];
    const hours: Hour[] = [
      { email_id: "email-3", period: "2026-12-24T09:00:00", delivered: 1 },
      { email_id: "email-3", period: "2026-12-24T10:00:00", opened: 4 },
      { email_id: "email-3", period: "2026-12-24T11:00:00", opened: 1 },
    ];
    const { db, id, engine } = connect(resendApi(emails, { hours }));
    await engine.sync(id);
    await engine.sync(id);
    expect(db.prepare("SELECT outcome, status, opened FROM messages").get()).toEqual({
      outcome: "delivered",
      status: "opened",
      opened: 1,
    });
    const at = (time: string) => Date.parse(`2026-12-24T${time}:00Z`);
    expect(db.prepare("SELECT type, timing, after, at FROM events ORDER BY rowid").all()).toEqual([
      { type: "sent", timing: "exact", after: null, at: at("09:20") },
      { type: "delivered", timing: "window", after: at("09:20"), at: at("10:00") },
      { type: "opened", timing: "window", after: at("10:00"), at: at("11:00") },
      { type: "opened", timing: "window", after: at("11:00"), at: at("12:00") },
    ]);
  });

  test("a precise time replaces the bare fact once Resend's metrics catch up", async () => {
    const hours: Hour[] = [];
    const { db, id, engine } = connect(resendApi([email(3, "opened")], { hours }));
    await engine.sync(id);
    hours.push({ email_id: "email-3", period: "2026-12-24T10:00:00", opened: 1 });
    await engine.sync(id);
    expect(db.prepare("SELECT timing FROM events WHERE type = 'opened'").all()).toEqual([
      { timing: "window" },
    ]);
  });

  test("asks why an email bounced once, and keeps the answer", async () => {
    const api = resendApi([email(0, "bounced"), email(1, "delivered")]);
    const { db, id, engine } = connect(api);
    await engine.sync(id);
    await engine.sync(id);
    expect(api.requests.filter(({ url }) => /^\/emails\/email-/.test(url.pathname))).toHaveLength(
      1,
    );
    expect(
      db
        .prepare(
          "SELECT outcome, bounce_kind, bounce_reason FROM messages WHERE outcome = 'bounced'",
        )
        .get(),
    ).toEqual({ outcome: "bounced", bounce_kind: "transient", bounce_reason: "no_domain" });
  });

  test("keeps the server's reply when a better time for the bounce arrives later", async () => {
    const hours: Hour[] = [];
    const { db, id, engine } = connect(resendApi([email(3, "bounced")], { hours }));
    await engine.sync(id);
    hours.push({ email_id: "email-3", period: "2026-12-24T10:00:00", bounced: 1 });
    await engine.sync(id);
    const { id: message } = db.prepare("SELECT id FROM messages").get() as { id: number };
    expect(getMessage(db, message, parseFilters(new URLSearchParams()), NOW)).toMatchObject({
      bounceReply: "550 5.4.4 Invalid domain",
      events: [{ type: "sent" }, { type: "bounced", noticed: false }],
    });
  });

  test("a normal sync only looks back a few days, a full one walks everything", async () => {
    const emails = Array.from({ length: 700 }, (_, index) => email(index));
    let now = NOW;
    const api = resendApi(emails);
    const { id, engine } = connect(api, () => now);
    const pages = async () => {
      const before = api.requests.length;
      await engine.sync(id);
      return api.requests
        .slice(before)
        .filter(({ url }) => url.pathname === "/emails" && url.searchParams.get("limit") === "100")
        .length;
    };
    expect(await pages()).toBe(7);
    now += 5 * 60_000;
    expect(await pages()).toBe(1);
    now += DAY;
    expect(await pages()).toBe(7);
  });

  test("only ever sends GET requests", async () => {
    const api = resendApi([email(0)]);
    const { id, engine } = connect(api);
    await engine.sync(id);
    expect(new Set(api.requests.map(({ method }) => method))).toEqual(new Set(["GET"]));
    const { context } = engine.open(id);
    await expect(
      context.transport.send({ method: "POST", url: "https://api.resend.com/emails", body: "{}" }),
    ).rejects.toThrow("Refused");
    expect(resend.allow.every((pattern) => pattern.source.startsWith("^GET "))).toBe(true);
  });

  // Recorded from the live API: a wrong key is a 400, not a 401.
  test("a refused key stops the sync and says so", async () => {
    const { db, id, engine } = connect(
      fakeProvider(() =>
        Response.json(
          { statusCode: 400, name: "validation_error", message: "API key is invalid" },
          { status: 400 },
        ),
      ),
    );
    await engine.sync(id);
    expect(db.prepare("SELECT error_kind, error_message FROM streams").all()).toEqual([
      { error_kind: "unauthorized", error_message: "API key is invalid" },
    ]);
    expect(engine.nextSync(id)).toBeNull();
  });
});
