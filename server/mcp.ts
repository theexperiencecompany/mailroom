import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import type { Hono } from "hono";
import { z } from "zod";
import type { Counts } from "../shared/api.ts";
import { type BroadcastView, NAME_SLOT, NO_WORDS } from "../shared/broadcasts.ts";
import { parseFilters } from "../shared/filters.ts";
import { PRESETS } from "../shared/range.ts";
import type { Desk } from "./broadcasts/desk.ts";
import { audienceShape, draftShape, ruleShape, saveDraft, viewOf } from "./broadcasts/drafts.ts";
import type { Db } from "./db/open.ts";
import { NO_COUNTS, sumCounts } from "./queries/counts.ts";
import { typesView } from "./queries/types.ts";
import type { Workspace } from "./workspace.ts";

const PERIODS = PRESETS.map(({ id }) => id);
const READS = { readOnlyHint: true };
const one = z.object({ id: z.string().describe("The broadcast's id") });
const words = draftShape.shape.source.unwrap().shape;

const answer = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
});
/** Only the counts that say something, so a page of zeroes does not bury them. */
const told = (counts: Counts) =>
  Object.fromEntries(Object.entries(counts).filter(([name, n]) => n > 0 || name === "sent"));

/**
 * What an agent may do here: read how email is doing, and write broadcasts. There is no tool that
 * sends one or carries on a paused one, and the routes that do want a person's finger.
 */
export function serveAgents(app: Hono, { db, desk }: Workspace, url: string): void {
  const handler = createMcpHandler(
    () => {
      const server = new McpServer({ name: "mailroom", version: "1.0.0" });
      addReading(server, db);
      if (desk) addWriting(server, db, desk, url);
      return server;
    },
    { responseMode: "json" },
  );
  app.post("/mcp", (c) => handler.fetch(c.req.raw));
}

function addReading(server: McpServer, db: Db) {
  server.registerTool(
    "email_results",
    {
      description: "How each type of email did in a period: sent, delivered, bounced, opened.",
      inputSchema: z.object({ period: z.enum(PERIODS).default("30d") }),
      annotations: READS,
    },
    async ({ period }) => {
      const filters = parseFilters(new URLSearchParams({ range: period }));
      const { types, unsorted } = typesView(db, filters, Date.now());
      return answer({
        all: told(sumCounts([NO_COUNTS, unsorted, ...types.map(({ counts }) => counts)])),
        types: types.map(({ name, counts }) => ({ name, ...told(counts) })),
        without_a_type: told(unsorted),
      });
    },
  );
}

function addWriting(server: McpServer, db: Db, desk: Desk, url: string) {
  const { service } = desk;
  const show = ({ html: _, results, ...broadcast }: BroadcastView) =>
    answer({
      ...broadcast,
      results: told(results),
      page: `${url}/broadcasts/${broadcast.id}`,
      ...(broadcast.status === "draft" && {
        next: "Only a person can send it. Ask them to read it on its page and press Send.",
      }),
    });

  server.registerTool(
    "list_audiences",
    {
      description: "The saved audiences, and how many people each reaches now.",
      annotations: READS,
    },
    async () =>
      answer(
        await Promise.all(
          (await service.audiences()).map(async (audience) => ({
            ...audience,
            ...(await service.count(audience.rule)),
          })),
        ),
      ),
  );
  server.registerTool(
    "count_people",
    {
      description:
        "How many people a rule reaches now. Every part that is set must hold; null leaves it out.",
      inputSchema: ruleShape,
      annotations: READS,
    },
    async (rule) => answer(await service.count(rule)),
  );
  server.registerTool(
    "save_audience",
    {
      description: "Save a rule under a name. With an id it changes that audience.",
      inputSchema: audienceShape.extend({ id: z.string().optional() }),
    },
    async ({ id, name, rule }) => answer(await service.saveAudience(name, rule, id)),
  );
  server.registerTool(
    "list_broadcasts",
    { description: "Every broadcast, newest first, and how far it got.", annotations: READS },
    async () => answer(await service.broadcasts()),
  );
  server.registerTool(
    "read_broadcast",
    {
      description: "What one broadcast says and how its emails did.",
      inputSchema: one,
      annotations: READS,
    },
    async ({ id }) => show(viewOf(db, await service.broadcast(id))),
  );
  server.registerTool(
    "write_broadcast",
    {
      description: `Write a draft, or change one by its id. Parts left out stay as they are. The body is Markdown, and ${NAME_SLOT} becomes the reader's first name. The address and the way to unsubscribe are added by Mailroom.`,
      inputSchema: draftShape
        .omit({ source: true })
        .extend({ id: z.string().optional(), ...z.object(words).partial().shape }),
    },
    async ({ id, preview, heading, body, button, ...change }) => {
      const written = { preview, heading, body, button };
      const before = id ? (await service.broadcast(id)).source : null;
      const said = Object.entries(written).filter(([, value]) => value !== undefined);
      const source =
        said.length > 0 || !id
          ? { ...(before ?? NO_WORDS), ...Object.fromEntries(said) }
          : undefined;
      return show(viewOf(db, await saveDraft(desk, { ...change, ...(source && { source }) }, id)));
    },
  );
  server.registerTool(
    "test_broadcast",
    {
      description: "Send a draft to the test accounts only. Returns who got it.",
      inputSchema: one,
    },
    async ({ id }) => answer({ sent_to: await service.test(id) }),
  );
  server.registerTool(
    "pause_broadcast",
    {
      description: "Hold a broadcast that is being sent. Only a person can carry it on.",
      inputSchema: one,
    },
    async ({ id }) => show(viewOf(db, await service.move(id, "pause"))),
  );
}
