import { randomBytes } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { Hono } from "hono";
import { beforeEach, expect, test } from "vitest";
import { openDb } from "../server/db/open.ts";
import { createDemoDesk } from "../server/demo/broadcasts.ts";
import { guard } from "../server/guard.ts";
import { serveAgents } from "../server/mcp.ts";
import { storeMessages } from "../server/sync/store.ts";
import { addToType } from "../server/types.ts";
import { Vault } from "../server/vault.ts";
import { createWorkspace } from "../server/workspace.ts";

const URL_HERE = "http://127.0.0.1:4180";
const now = Date.now();
let agent: Client;

async function connect(withDesk = true) {
  const db = openDb(":memory:");
  db.prepare("INSERT INTO connections VALUES ('c', 'cloudflare', 'Cloudflare', x'00', 0)").run();
  storeMessages(
    db,
    "c",
    ["Welcome to Tidewater", "Your receipt"].map((subject, index) => ({
      providerId: `m-${index}`,
      from: "hello@tidewater.demo",
      to: ["amara@fernmail.demo"],
      subject,
      sentAt: now - 60_000,
      events: [{ type: "delivered" as const, at: now - 30_000 }],
    })),
    now,
  );
  addToType(db, "Welcome", [{ field: "subject", pattern: "Welcome to Tidewater" }]);
  const workspace = createWorkspace({
    mode: "live",
    db,
    vault: new Vault(randomBytes(32)),
    fetch: async () => new Response(null, { status: 404 }),
    desk: withDesk ? await createDemoDesk(now) : null,
  });
  const app = new Hono().use(guard(4180));
  serveAgents(app, workspace, URL_HERE);
  agent = new Client({ name: "test", version: "1.0.0" });
  await agent.connect(
    new StreamableHTTPClientTransport(new URL(`${URL_HERE}/mcp`), {
      fetch: async (url, init) => {
        const request = new Request(url, init);
        request.headers.set("host", "127.0.0.1:4180");
        return app.fetch(request);
      },
    }),
  );
}
beforeEach(() => connect());

const tools = async () => (await agent.listTools()).tools.map(({ name }) => name).sort();
async function call<T = Record<string, unknown>>(name: string, input: object = {}) {
  const { content, isError } = await agent.callTool({ name, arguments: { ...input } });
  const [first] = content;
  const text = first?.type === "text" ? first.text : "";
  return { isError, text, value: (isError ? null : JSON.parse(text)) as T };
}

test("an agent can write, test and hold a broadcast, and has no way to send one", async () => {
  expect(await tools()).toEqual([
    "count_people",
    "email_results",
    "list_audiences",
    "list_broadcasts",
    "pause_broadcast",
    "read_broadcast",
    "save_audience",
    "test_broadcast",
    "write_broadcast",
  ]);
});

test("a Mailroom without broadcasts only offers the results", async () => {
  await connect(false);
  expect(await tools()).toEqual(["email_results"]);
  expect((await call("email_results")).value).toEqual({
    all: { sent: 2, delivered: 2 },
    types: [{ name: "Welcome", sent: 1, delivered: 1 }],
    without_a_type: { sent: 1, delivered: 1 },
  });
});

test("a draft changes only where it is told to, and says who can send it", async () => {
  const made = (await call("write_broadcast", { name: "News", subject: "Hi", body: "One" })).value;
  const button = { label: "Open", url: "https://tidewater.demo" };
  await call("write_broadcast", { id: made.id, heading: "Hello", button });
  const read = (await call("write_broadcast", { id: made.id, per_day: 20 })).value;
  expect(read).toMatchObject({
    name: "News",
    subject: "Hi",
    per_day: 20,
    status: "draft",
    source: { preview: "", heading: "Hello", body: "One", button },
    page: `${URL_HERE}/broadcasts/${made.id}`,
  });
  expect(read.next).toMatch(/Only a person can send it/);
  expect(read).not.toHaveProperty("html");
});

test("what is wrong comes back in words the agent can act on", async () => {
  const button = { label: "Open", url: "http://tidewater.demo" };
  const { isError, text } = await call("write_broadcast", { name: "News", button });
  expect(isError).toBe(true);
  expect(text).toMatch(/must start with https/);
  expect(await call("read_broadcast", { id: "nothing" })).toMatchObject({
    isError: true,
    text: "It is not here any more.",
  });
});

test("audiences come with how many people they reach", async () => {
  const { value } = await call<{ name: string; people: number }[]>("list_audiences");
  expect(value.map(({ name }) => name)).toContain("Paying");
  expect(value.every(({ people }) => people > 0)).toBe(true);
});
