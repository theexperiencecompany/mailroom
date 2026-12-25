import { createServer } from "node:http";
import { join } from "node:path";
import { getRequestListener } from "@hono/node-server";
import { Hono } from "hono";
import { createApi } from "./api/routes.ts";
import { openDesk } from "./broadcasts/desk.ts";
import { watchBroadcasts } from "./broadcasts/holds.ts";
import { openDb } from "./db/open.ts";
import { createDemoWorkspace } from "./demo/workspace.ts";
import { guard } from "./guard.ts";
import { serveAgents } from "./mcp.ts";
import { masterKey, Vault } from "./vault.ts";
import { openVisits } from "./visits.ts";
import { serveBuild, serveSource } from "./web.ts";
import { createWorkspace } from "./workspace.ts";

const HOST = "127.0.0.1";
const PORT = Number(process.env.MAILROOM_PORT ?? 4180);
const DATA = process.env.MAILROOM_DATA ?? join(import.meta.dirname, "..", "data");
const DEV = process.argv.includes("--dev");

const ORIGIN = new URL(process.env.MAILROOM_URL ?? `http://localhost:${PORT}`).origin;
const db = openDb(join(DATA, "mailroom.db"));

const live = createWorkspace({
  mode: "live",
  db,
  desk: openDesk({ db, data: DATA, origin: ORIGIN, fetch, env: process.env }),
  visits: openVisits({ data: DATA, fetch, env: process.env }),
  vault: new Vault(masterKey(DATA)),
  fetch: (request) => fetch(request),
});

const app = new Hono();
app.use(guard(PORT, process.env.MAILROOM_URL));
app.route("/api", createApi(live));
serveAgents(app, live, ORIGIN);

// Built on the first visit, so a normal start does no extra work.
let demo: Promise<Hono> | null = null;
app.all("/demo/api/*", async (c) => {
  demo ??= createDemoWorkspace().then((workspace) =>
    new Hono().route("/demo/api", createApi(workspace)),
  );
  return (await demo).fetch(c.req.raw);
});

const source = DEV ? await serveSource() : null;
if (!source) serveBuild(app);

const answer = getRequestListener(app.fetch);
createServer((request, response) => {
  const isApi = /^\/(mcp$|(demo\/)?api\/)/.test(request.url ?? "");
  if (source && !isApi) source(request, response, () => response.writeHead(404).end());
  else answer(request, response);
}).listen(PORT, HOST, () => {
  live.engine.start();
  if (live.desk) watchBroadcasts(live.db, live.desk);
  console.log(`Mailroom is at http://${HOST}:${PORT}`);
});
