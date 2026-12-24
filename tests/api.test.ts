import { randomBytes } from "node:crypto";
import { Hono } from "hono";
import { beforeEach, describe, expect, test } from "vitest";
import { createApi } from "../server/api/routes.ts";
import { openDb } from "../server/db/open.ts";
import { guard } from "../server/guard.ts";
import { Vault } from "../server/vault.ts";
import { createWorkspace, type Workspace } from "../server/workspace.ts";
import type { Workspace as WorkspaceView } from "../shared/api.ts";
import { fakeProvider } from "./helpers.ts";

const KEY = "re_secret_for_tests";
let workspace: Workspace;
let app: Hono;

beforeEach(() => {
  const provider = fakeProvider(() => Response.json({ has_more: false, data: [] }));
  workspace = createWorkspace({
    mode: "live",
    db: openDb(":memory:"),
    vault: new Vault(randomBytes(32)),
    fetch: async (request) =>
      request.headers.get("authorization") === `Bearer ${KEY}`
        ? provider.fetch(request)
        : Response.json({ message: "API key is invalid" }, { status: 400 }),
    pace: 0,
  });
  app = new Hono().use(guard(4180)).route("/api", createApi(workspace));
});

const call = (path: string, init: RequestInit = {}) =>
  app.request(`http://127.0.0.1:4180/api${path}`, {
    ...init,
    headers: { host: "127.0.0.1:4180", "content-type": "application/json", ...init.headers },
  });
const connect = (apiKey: string) =>
  call("/connections", {
    method: "POST",
    body: JSON.stringify({ provider: "resend", credentials: { apiKey } }),
  });
const view = async () => (await (await call("/workspace")).json()) as WorkspaceView;

describe("credentials", () => {
  test("are checked before they are stored", async () => {
    const reply = await connect("re_wrong");
    expect(reply.status).toBe(422);
    expect(await reply.json()).toEqual({ kind: "unauthorized", message: "API key is invalid" });
    expect((await view()).connections).toHaveLength(0);
  });

  test("never come back out of the server, and are not readable in the database", async () => {
    expect((await connect(KEY)).status).toBe(201);
    expect(JSON.stringify(await view())).not.toContain(KEY);
    const rows = workspace.db.prepare("SELECT credentials FROM connections").all() as {
      credentials: Uint8Array;
    }[];
    expect(Buffer.from(rows[0]?.credentials ?? []).toString("latin1")).not.toContain(KEY);
  });

  test("a refused replacement leaves the working key in place", async () => {
    const { id } = (await (await connect(KEY)).json()) as { id: string };
    const reply = await call(`/connections/${id}/credentials`, {
      method: "PUT",
      body: JSON.stringify({ apiKey: "re_wrong" }),
    });
    expect(reply.status).toBe(422);
    expect(workspace.engine.open(id).context.credentials).toEqual({ apiKey: KEY });
  });
});

test("two accounts at one provider get names that tell them apart", async () => {
  await connect(KEY);
  await connect(KEY);
  expect((await view()).connections.map(({ label }) => label)).toEqual(["Resend", "Resend 2"]);
});

test("disconnecting deletes everything that came from it", async () => {
  const { id } = (await (await connect(KEY)).json()) as { id: string };
  await workspace.engine.sync(id);
  await call(`/connections/${id}`, { method: "DELETE" });
  const left = workspace.db.prepare("SELECT COUNT(*) AS n FROM streams").get();
  expect([(await view()).connections.length, left]).toEqual([0, { n: 0 }]);
});

describe("other websites cannot reach the server", () => {
  test.each([
    ["a domain pointed at this machine", { host: "evil.example" }],
    ["a page in another tab", { origin: "https://evil.example" }],
  ])("%s", async (_, headers) => {
    expect((await call("/workspace", { headers })).status).toBe(403);
  });

  test("a plain form post", async () => {
    const headers = { "content-type": "application/x-www-form-urlencoded" };
    const reply = await call("/connections", { method: "POST", body: "a=b", headers });
    expect(reply.status).toBe(415);
  });
});

test("behind a private proxy, only the address it was given is let in", async () => {
  const app = new Hono()
    .use(guard(4180, "https://box.tail.example:8443"))
    .get("/", (c) => c.text("in"));
  const status = async (host: string, origin?: string) =>
    (await app.request("/", { headers: { host, ...(origin && { origin }) } })).status;
  expect(await status("box.tail.example:8443")).toBe(200);
  expect(await status("box.tail.example:8443", "https://box.tail.example:8443")).toBe(200);
  expect(await status("127.0.0.1:4180", "http://127.0.0.1:4180")).toBe(200);
  expect(await status("box.tail.example:8443", "http://box.tail.example:8443")).toBe(403);
  expect(await status("box.tail.example:8443", "https://evil.example")).toBe(403);
  expect(await status("box.tail.example")).toBe(403);
  expect(await status("evil.example")).toBe(403);
});
