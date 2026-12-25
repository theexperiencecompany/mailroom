import { Hono } from "hono";
import { z } from "zod";
import type { Workspace as WorkspaceView } from "../../shared/api.ts";
import { parseFilters } from "../../shared/filters.ts";
import { buckets } from "../../shared/range.ts";
import { LONGEST_NAME, RULE_FIELDS } from "../../shared/type-rules.ts";
import {
  connect,
  disconnect,
  listConnections,
  listProviders,
  replaceCredentials,
} from "../connections.ts";
import { readContent } from "../content.ts";
import { ProviderError } from "../providers/errors.ts";
import { bouncesView } from "../queries/bounces.ts";
import { sendingDomains } from "../queries/domains.ts";
import { getMessage, listMessages } from "../queries/messages.ts";
import { overview } from "../queries/overview.ts";
import { listSuppressions } from "../queries/suppressions.ts";
import { typesView } from "../queries/types.ts";
import { addToType, changeType, deleteType, listTypes, previewRules } from "../types.ts";
import { VisitsError } from "../visits.ts";
import type { Workspace } from "../workspace.ts";
import { createBroadcastApi } from "./broadcasts.ts";

const credentials = z.record(z.string(), z.string());
const connectBody = z.object({
  provider: z.string(),
  credentials,
});

const rule = z.object({ field: z.enum(RULE_FIELDS), pattern: z.string().trim().min(1).max(500) });
const typeBody = z.object({
  name: z.string().trim().min(1).max(LONGEST_NAME),
  rules: z.array(rule).min(1),
});

const suppressionReason = z.enum(["bounce", "complaint", "manual"]);

/** The API over one workspace. The same routes serve live and demo data. */
export function createApi(workspace: Workspace): Hono {
  const api = new Hono();
  const { db, engine, visits } = workspace;

  const syncInBackground = (id: string) => {
    engine.sync(id).catch((error: unknown) => {
      console.error(`Sync stopped: ${error instanceof Error ? error.message : "unknown error"}`);
    });
  };

  api.onError((error, c) => {
    if (error instanceof ProviderError) {
      return c.json({ kind: error.kind, message: error.message }, 422);
    }
    if (error instanceof VisitsError) {
      return c.json({ kind: "unavailable", message: error.message }, 502);
    }
    if (error instanceof z.ZodError) {
      return c.json({ kind: "invalid", message: "That request was not understood." }, 400);
    }
    console.error(error.message);
    return c.json({ kind: "failed", message: "Mailroom hit a problem. Check its log." }, 500);
  });

  api.get("/workspace", (c) => {
    const domains = db
      .prepare("SELECT DISTINCT sender_domain AS name FROM messages ORDER BY name")
      .all() as { name: string }[];
    return c.json<WorkspaceView>({
      mode: workspace.mode,
      connections: listConnections(workspace),
      providers: listProviders(),
      sendingDomains: domains.map(({ name }) => name),
      types: listTypes(db),
      broadcasts: workspace.desk !== null,
      visits: visits !== null,
    });
  });

  const filters = (url: string) => parseFilters(new URL(url).searchParams);

  api.get("/overview", (c) => c.json(overview(db, filters(c.req.url), Date.now())));
  api.get("/bounces", (c) => c.json(bouncesView(db, filters(c.req.url), Date.now())));
  api.get("/domains", (c) => c.json(sendingDomains(db, filters(c.req.url), Date.now())));
  api.get("/messages", (c) => c.json(listMessages(db, filters(c.req.url), Date.now())));

  api.get("/messages/:id", (c) => {
    const message = getMessage(db, Number(c.req.param("id")), filters(c.req.url), Date.now());
    return message ? c.json(message) : c.json({ kind: "missing", message: "No such email." }, 404);
  });

  api.get("/messages/:id/content", async (c) =>
    c.json(await readContent(workspace, Number(c.req.param("id")))),
  );

  api.get("/suppressions", (c) => {
    const { query, connection, page } = filters(c.req.url);
    const reason = suppressionReason.safeParse(c.req.query("origin"));
    return c.json(
      listSuppressions(db, {
        query,
        connection,
        page,
        reason: reason.data ?? null,
        missing: c.req.query("missing") ?? null,
      }),
    );
  });

  api.get("/types", (c) => c.json(typesView(db, filters(c.req.url), Date.now())));

  if (visits) {
    api.get("/types/visits", async (c) => {
      const now = Date.now();
      return c.json(await visits.view(buckets(filters(c.req.url).range, now).buckets, now));
    });
  }

  api.get("/types/preview", (c) =>
    c.json(previewRules(db, z.array(rule).parse(JSON.parse(c.req.query("rules") ?? "[]")))),
  );

  api.post("/types", async (c) => {
    const { name, rules } = typeBody.parse(await c.req.json());
    return c.json({ id: addToType(db, name, rules) }, 201);
  });

  api.put("/types/:id", async (c) => {
    const { name, rules } = typeBody.parse(await c.req.json());
    const id = Number(c.req.param("id"));
    return changeType(db, id, name, rules)
      ? c.json({ id })
      : c.json({ kind: "taken", message: `Another type is already called ${name}.` }, 422);
  });

  api.delete("/types/:id", (c) => {
    deleteType(db, Number(c.req.param("id")));
    return c.body(null, 204);
  });

  if (workspace.desk) api.route("/broadcasts", createBroadcastApi(workspace, workspace.desk));

  api.post("/connections", async (c) => {
    const body = connectBody.parse(await c.req.json());
    const id = await connect(workspace, body.provider, body.credentials);
    syncInBackground(id);
    return c.json({ id }, 201);
  });

  api.put("/connections/:id/credentials", async (c) => {
    const id = c.req.param("id");
    await replaceCredentials(workspace, id, credentials.parse(await c.req.json()));
    syncInBackground(id);
    return c.json({ id });
  });

  api.delete("/connections/:id", (c) => {
    disconnect(workspace, c.req.param("id"));
    return c.body(null, 204);
  });

  api.post("/connections/:id/sync", (c) => {
    syncInBackground(c.req.param("id"));
    return c.body(null, 202);
  });

  return api;
}
