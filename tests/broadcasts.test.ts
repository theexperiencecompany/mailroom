import { randomBytes } from "node:crypto";
import { Hono } from "hono";
import { beforeEach, describe, expect, test } from "vitest";
import { createApi } from "../server/api/routes.ts";
import { heldBecause, holdRisky, riskOf } from "../server/broadcasts/holds.ts";
import { Passkeys } from "../server/broadcasts/passkey.ts";
import { broadcastResults } from "../server/broadcasts/results.ts";
import { BroadcastService } from "../server/broadcasts/service.ts";
import { type Db, openDb } from "../server/db/open.ts";
import type { ProviderMessage } from "../server/providers/types.ts";
import { NO_COUNTS } from "../server/queries/counts.ts";
import { storeDailyCounts, storeMessages } from "../server/sync/store.ts";
import { Vault } from "../server/vault.ts";
import { createWorkspace } from "../server/workspace.ts";
import type { BroadcastDetail } from "../shared/broadcasts.ts";
import { authenticator } from "./authenticator.ts";
import { fakeProvider } from "./helpers.ts";

const ORIGIN = "https://mail.tidewater.demo";
const TOKEN = "broadcast-token-for-tests";
const HOUR = 3_600_000;
const now = Date.UTC(2026, 11, 20, 12);

const broadcast: BroadcastDetail = {
  id: "b1",
  key: "news",
  name: "News",
  subject: "What changed",
  audience_id: "a1",
  status: "sending",
  per_day: 500,
  waiting: 100,
  owed: 0,
  skipped: 0,
  created_at: new Date(now - 48 * HOUR).toISOString(),
  updated_at: new Date(now - 48 * HOUR).toISOString(),
  started_at: new Date(now - 24 * HOUR).toISOString(),
  finished_at: null,
  html: "<p>Hello</p>",
  source: null,
};

let db: Db;
let held: BroadcastDetail;
let remote: ReturnType<typeof fakeProvider>;
let service: BroadcastService;
let api: Hono;

beforeEach(() => {
  db = openDb(":memory:");
  held = broadcast;
  remote = fakeProvider(({ pathname }) => {
    if (pathname === "/broadcasts") return Response.json([held]);
    if (pathname === "/broadcasts/gone") {
      return Response.json({ message: "No such broadcast." }, { status: 404 });
    }
    return Response.json(held);
  });
  service = new BroadcastService({
    url: "https://service.demo/",
    token: TOKEN,
    fetch: remote.fetch,
  });
  const brand = {
    name: "Tidewater",
    address: "4 Harbour Row",
    logo: null,
    color: "#0f6fde",
  };
  const workspace = createWorkspace({
    mode: "live",
    db,
    vault: new Vault(randomBytes(32)),
    fetch: remote.fetch,
    desk: { service, brand, passkeys: new Passkeys(db, ORIGIN) },
  });
  api = new Hono().route("/", createApi(workspace));
});

const call = async <T>(method: string, path: string, body?: unknown) => {
  const reply = await api.request(`/broadcasts${path}`, {
    method,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: reply.status, body: (await reply.json().catch(() => null)) as T };
};
const reached = (path: string) =>
  remote.requests.filter(({ url, method }) => method === "POST" && url.pathname === path).length;

interface Asked {
  challenge: string;
}
async function setUp(finger = authenticator(ORIGIN)) {
  const { body } = await call<Asked>("POST", "/passkey/ask");
  const { status } = await call("POST", "/passkey", finger.register(body.challenge));
  return { finger, status };
}
const ask = async (people: number, id = "b1") =>
  (await call<Asked>("POST", `/${id}/send/ask`, { people })).body.challenge;

describe("sending", () => {
  test("goes ahead once, for the person whose finger approved it", async () => {
    const { finger } = await setUp();
    const answer = finger.approve(await ask(100));
    expect((await call("POST", "/b1/send", { people: 100, answer })).status).toBe(200);
    expect(reached("/broadcasts/b1/send")).toBe(1);
    expect(JSON.parse(remote.requests.at(-1)?.body ?? "")).toEqual({
      people: 100,
      updated_at: broadcast.updated_at,
    });
    expect((await call("POST", "/b1/send", { people: 100, answer })).status).toBe(403);
    expect(reached("/broadcasts/b1/send")).toBe(1);
  });

  test("is refused without a finger, and the service never hears of it", async () => {
    await setUp();
    await ask(100);
    const { status, body } = await call("POST", "/b1/send", { people: 100 });
    expect(status).toBe(403);
    expect(body).toMatchObject({ kind: "passkey" });
    expect(reached("/broadcasts/b1/send")).toBe(0);
  });

  test("is refused when the approval was for another number of people", async () => {
    const { finger } = await setUp();
    const answer = finger.approve(await ask(100));
    expect((await call("POST", "/b1/send", { people: 5000, answer })).status).toBe(403);
    expect(reached("/broadcasts/b1/send")).toBe(0);
  });

  test("is refused when the email changed after it was approved", async () => {
    const { finger } = await setUp();
    const answer = finger.approve(await ask(100));
    held = { ...held, updated_at: new Date(now).toISOString() };
    expect((await call("POST", "/b1/send", { people: 100, answer })).status).toBe(403);
    expect(reached("/broadcasts/b1/send")).toBe(0);
  });

  test("is refused to a key Mailroom does not know", async () => {
    await setUp();
    const answer = authenticator(ORIGIN).approve(await ask(100));
    expect((await call("POST", "/b1/send", { people: 100, answer })).status).toBe(403);
    expect(reached("/broadcasts/b1/send")).toBe(0);
  });

  test("needs Touch ID to be set up before it can even be asked", async () => {
    expect((await call("POST", "/b1/send/ask", { people: 100 })).status).toBe(403);
  });
});

test("carrying on after a pause needs a finger too, and pausing never does", async () => {
  const { finger } = await setUp();
  expect((await call("POST", "/b1/pause")).status).toBe(200);
  expect((await call("POST", "/b1/resume", {})).status).toBe(403);
  expect(reached("/broadcasts/b1/resume")).toBe(0);
  const { body } = await call<Asked>("POST", "/b1/resume/ask", {});
  const answer = finger.approve(body.challenge);
  expect((await call("POST", "/b1/resume", { answer })).status).toBe(200);
  expect(reached("/broadcasts/b1/resume")).toBe(1);
});

describe("the first Touch ID", () => {
  test("is the only one: nobody can add theirs next to it", async () => {
    expect((await setUp()).status).toBe(204);
    expect((await setUp()).status).toBe(403);
  });

  test("must come from this website, with a finger and not only a click", async () => {
    expect((await setUp(authenticator("https://elsewhere.demo"))).status).toBe(403);
    expect((await setUp(authenticator(ORIGIN, 0x01))).status).toBe(403);
    expect((await call("GET", "/desk")).body).toMatchObject({ locked: true, ready: false });
  });
});

describe("a draft", () => {
  test("is saved with the email made from its words, under the service's own key", async () => {
    const source = { preview: "", heading: "Hello", body: "Hi {{name}}", button: null };
    expect((await call("PUT", "/b1", { subject: "New", source })).status).toBe(200);
    const [saved] = remote.requests;
    expect(saved).toMatchObject({ method: "PUT" });
    const { html, ...rest } = JSON.parse(saved?.body ?? "{}") as Record<string, string>;
    expect(rest).toEqual({ subject: "New", source });
    expect(html).toContain("Hi {{name}}");
    expect(html).toContain("4 Harbour Row");
  });

  test.each([
    [{ subject: "Hi {{name}}" }, /Only the email itself/],
    [{ subject: " " }, /Write a subject/],
    [
      {
        source: {
          preview: "",
          heading: "",
          body: "",
          button: { label: "Go", url: "javascript:alert(1)" },
        },
      },
      /must start with https/,
    ],
  ])("refuses %j and says why", async (change, words) => {
    const { status, body } = await call<{ message: string }>("PUT", "/b1", change);
    expect(status).toBe(422);
    expect(body.message).toMatch(words);
    expect(remote.requests).toHaveLength(0);
  });
});

test("what the service says reaches the page, and its key does not", async () => {
  const { status, body } = await call("GET", "/gone");
  expect(status).toBe(404);
  expect(body).toEqual({ kind: "missing", message: "No such broadcast." });
  expect(JSON.stringify([body, (await call("GET", "/desk")).body])).not.toContain(TOKEN);
});

describe("how it went", () => {
  let sent = 0;
  const send = (
    count: number,
    type: "delivered" | "bounced",
    more: Partial<ProviderMessage> = {},
  ) =>
    storeMessages(
      db,
      "c",
      Array.from({ length: count }, (): ProviderMessage => {
        sent += 1;
        return {
          providerId: `m-${sent}`,
          from: "Tidewater <hello@news.tidewater.demo>",
          to: ["amara@fernmail.demo"],
          subject: broadcast.subject,
          sentAt: now - HOUR,
          events: [{ type, at: now - HOUR / 2 }],
          ...more,
        };
      }),
      now,
    );

  beforeEach(() => {
    db.prepare("INSERT INTO connections VALUES ('c', 'cloudflare', 'Cloudflare', x'00', 0)").run();
  });

  test("counts its own emails: not a test, an older one or another subject", () => {
    send(3, "delivered");
    send(1, "bounced");
    send(2, "delivered", { subject: "[Test] What changed" });
    send(2, "delivered", { sentAt: now - 30 * HOUR });
    expect(broadcastResults(db, broadcast, now)).toMatchObject({
      sent: 4,
      delivered: 3,
      bounced: 1,
      complained: 0,
    });
    expect(broadcastResults(db, { ...broadcast, started_at: null }, now)).toEqual(NO_COUNTS);
  });

  test("counts spam reports a provider only gives by day, for its own sender only", () => {
    send(3, "delivered");
    const day = (time: number) => new Date(time).toISOString().slice(0, 10);
    const spam = (domain: string, at: number, count: number) => ({
      day: day(at),
      domain,
      metric: "complained" as const,
      count,
    });
    storeDailyCounts(db, "c", [
      spam("news.tidewater.demo", now, 2),
      spam("tidewater.demo", now, 7),
      spam("news.tidewater.demo", now - 96 * HOUR, 5),
    ]);
    expect(broadcastResults(db, broadcast, now).complained).toBe(2);
  });

  test.each([
    [{ sent: 199, bounced: 100 }, null],
    [{ sent: 200, delivered: 193, bounced: 7 }, null],
    [
      { sent: 200, delivered: 192, bounced: 8 },
      "8 of 200 emails bounced. Providers step in at 4%.",
    ],
    [{ sent: 5000, delivered: 5000, complained: 3 }, null],
    [
      { sent: 5000, delivered: 5000, complained: 4 },
      "4 of 5000 people marked it as spam. Providers step in at 0.08%.",
    ],
  ])("%j is stopped for: %s", (counts, reason) => {
    expect(riskOf({ ...NO_COUNTS, ...counts })).toBe(reason);
  });

  test("a bad one is paused by itself once, and then left to the person", async () => {
    send(180, "delivered");
    await holdRisky(db, service, now);
    expect(reached("/broadcasts/b1/pause")).toBe(0);
    send(20, "bounced");
    await holdRisky(db, service, now);
    await holdRisky(db, service, now);
    expect(reached("/broadcasts/b1/pause")).toBe(1);
    expect(heldBecause(db, "b1")).toMatch(/^20 of 200 emails bounced/);
  });

  test("one that is not being sent is left alone", async () => {
    send(200, "bounced");
    held = { ...held, status: "paused" };
    await holdRisky(db, service, now);
    expect(reached("/broadcasts/b1/pause")).toBe(0);
  });
});
