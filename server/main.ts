import { createServer } from "node:http";
import { join } from "node:path";
import { getRequestListener } from "@hono/node-server";
import { Hono } from "hono";
import { createApi } from "./api/routes.ts";
import { openDb } from "./db/open.ts";
import { createDemoWorkspace } from "./demo/workspace.ts";
import { guard } from "./guard.ts";
import { masterKey, Vault } from "./vault.ts";
import { serveBuild, serveSource } from "./web.ts";
import { createWorkspace } from "./workspace.ts";

const HOST = "127.0.0.1";
const PORT = Number(process.env.MAILROOM_PORT ?? 4180);
const DATA = process.env.MAILROOM_DATA ?? join(import.meta.dirname, "..", "data");
const DEV = process.argv.includes("--dev");

const live = createWorkspace({
  mode: "live",
  db: openDb(join(DATA, "mailroom.db")),
  vault: new Vault(masterKey(DATA)),
  fetch: (request) => fetch(request),
});

const app = new Hono();
app.use(guard(PORT, process.env.MAILROOM_URL));
app.route("/api", createApi(live));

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
  const isApi = /^\/(demo\/)?api\//.test(request.url ?? "");
  if (source && !isApi) source(request, response, () => response.writeHead(404).end());
  else answer(request, response);
}).listen(PORT, HOST, () => {
  live.engine.start();
  console.log(`Mailroom is at http://${HOST}:${PORT}`);
});
