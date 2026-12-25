import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { BroadcastDetail, DeskView } from "../../shared/broadcasts.ts";
import type { Desk } from "../broadcasts/desk.ts";
import { audienceShape, draftShape, ruleShape, saveDraft, viewOf } from "../broadcasts/drafts.ts";
import { PasskeyError } from "../broadcasts/passkey.ts";
import { ServiceError } from "../broadcasts/service.ts";
import type { Workspace } from "../workspace.ts";

const people = z.object({ people: z.number().int().min(1) });
const approval = z.object({ answer: z.custom<AuthenticationResponseJSON>().optional() });

/** What pressing Send approves: this broadcast, as it reads now, to this many people. */
const sending = ({ id, updated_at }: BroadcastDetail, count: number) =>
  `send ${id} ${updated_at} ${count}`;
const resuming = (id: string) => `resume ${id}`;

/** Broadcasts: written here, approved by a person, and handed to the service that sends them. */
export function createBroadcastApi({ db }: Workspace, desk: Desk): Hono {
  const api = new Hono();
  const { service, brand, passkeys } = desk;

  api.onError((error, c) => {
    if (error instanceof ServiceError) {
      const { status, message } = error;
      if (status === 404) return c.json({ kind: "missing", message }, 404);
      return c.json({ kind: "refused", message }, status >= 500 ? 502 : 422);
    }
    if (error instanceof PasskeyError) {
      return c.json({ kind: "passkey", message: error.message }, 403);
    }
    if (error instanceof z.ZodError) {
      const message = error.issues[0]?.message ?? "That request was not understood.";
      return c.json({ kind: "invalid", message }, 422);
    }
    throw error;
  });

  const view = (broadcast: BroadcastDetail) => viewOf(db, broadcast);
  const approved = async (c: Context, purpose: string) => {
    if (!passkeys) return;
    const { answer } = approval.parse(await c.req.json());
    if (!answer) throw new PasskeyError("Only a person can do this, with Touch ID.");
    await passkeys.approve(purpose, answer);
  };

  api.get("/desk", (c) =>
    c.json<DeskView>({
      brand,
      locked: passkeys !== null,
      ready: passkeys === null || passkeys.exists(),
    }),
  );
  if (passkeys) {
    api.post("/passkey/ask", async (c) => c.json(await passkeys.askToRegister()));
    api.post("/passkey", async (c) => {
      await passkeys.register(await c.req.json<RegistrationResponseJSON>());
      return c.body(null, 204);
    });
  }

  api.get("/audiences", async (c) => c.json(await service.audiences()));
  api.get("/audiences/count", async (c) =>
    c.json(await service.count(ruleShape.parse(JSON.parse(c.req.query("rule") ?? "null")))),
  );
  api.post("/audiences", async (c) => {
    const { name, rule } = audienceShape.parse(await c.req.json());
    return c.json(await service.saveAudience(name, rule), 201);
  });
  api.put("/audiences/:id", async (c) => {
    const { name, rule } = audienceShape.parse(await c.req.json());
    return c.json(await service.saveAudience(name, rule, c.req.param("id")));
  });
  api.delete("/audiences/:id", async (c) => {
    await service.deleteAudience(c.req.param("id"));
    return c.body(null, 204);
  });

  api.get("/", async (c) => c.json(await service.broadcasts()));
  api.post("/", async (c) => {
    const change = draftShape.required({ name: true }).parse(await c.req.json());
    return c.json(view(await saveDraft(desk, change)), 201);
  });
  api.get("/:id", async (c) => c.json(view(await service.broadcast(c.req.param("id")))));
  api.put("/:id", async (c) => {
    const change = draftShape.parse(await c.req.json());
    return c.json(view(await saveDraft(desk, change, c.req.param("id"))));
  });
  api.delete("/:id", async (c) => {
    await service.delete(c.req.param("id"));
    return c.body(null, 204);
  });
  api.post("/:id/test", async (c) => c.json(await service.test(c.req.param("id"))));

  // Anything that makes email go out needs a person's finger. Holding it back never does.
  api.post("/:id/send/ask", async (c) => {
    const { people: count } = people.parse(await c.req.json());
    const broadcast = await service.broadcast(c.req.param("id"));
    return c.json(passkeys && (await passkeys.askFor(sending(broadcast, count))));
  });
  api.post("/:id/send", async (c) => {
    const { people: count } = people.parse(await c.req.json());
    const broadcast = await service.broadcast(c.req.param("id"));
    await approved(c, sending(broadcast, count));
    return c.json(view(await service.send(broadcast.id, count)));
  });
  api.post("/:id/resume/ask", async (c) =>
    c.json(passkeys && (await passkeys.askFor(resuming(c.req.param("id"))))),
  );
  api.post("/:id/resume", async (c) => {
    const id = c.req.param("id");
    await approved(c, resuming(id));
    return c.json(view(await service.move(id, "resume")));
  });
  for (const to of ["pause", "cancel"] as const) {
    api.post(`/:id/${to}`, async (c) => c.json(view(await service.move(c.req.param("id"), to))));
  }
  return api;
}
