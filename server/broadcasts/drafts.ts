import { z } from "zod";
import {
  type BroadcastDetail,
  type BroadcastView,
  CHAT_APPS,
  type DraftChange,
  LONGEST_NAME,
  NAME_SLOT,
  PLANS,
} from "../../shared/broadcasts.ts";
import type { Db } from "../db/open.ts";
import type { Desk } from "./desk.ts";
import { toHtml } from "./email.ts";
import { heldBecause } from "./holds.ts";
import { broadcastResults } from "./results.ts";

const days = z.number().int().min(1).max(3650).nullable();
export const ruleShape = z.object({
  plan: z.enum(PLANS).nullable(),
  used_within_days: days,
  unused_for_days: days,
  joined_within_days: days,
  chat_app: z.enum(CHAT_APPS).nullable(),
});
export const audienceShape = z.object({
  name: z.string().trim().min(1).max(LONGEST_NAME),
  rule: ruleShape,
});
export const draftShape = z.object({
  name: z.string().trim().min(1, "Give it a name.").max(LONGEST_NAME).optional(),
  subject: z
    .string()
    .trim()
    .min(1, "Write a subject.")
    .max(200)
    .refine((subject) => !subject.includes("{{"), `Only the email itself can hold ${NAME_SLOT}.`)
    .optional(),
  source: z
    .object({
      preview: z.string().max(200),
      heading: z.string().max(200),
      body: z.string().max(20_000),
      button: z
        .object({
          label: z.string().trim().min(1).max(60),
          url: z.url({ protocol: /^https$/, error: "The button's link must start with https://." }),
        })
        .nullable(),
    })
    .optional(),
  audience_id: z.string().nullable().optional(),
  per_day: z.number().int().min(1, "Send at least one a day.").optional(),
});

/** Save a draft with the html made from its words. Without an id it starts one. */
export async function saveDraft(
  { service, brand }: Desk,
  change: DraftChange,
  id?: string,
): Promise<BroadcastDetail> {
  const saved = {
    ...change,
    ...(change.source && { html: await toHtml(change.source, brand) }),
  };
  return id
    ? service.change(id, saved)
    : service.create({ ...saved, name: change.name ?? "New broadcast" });
}

export const viewOf = (db: Db, broadcast: BroadcastDetail): BroadcastView => ({
  ...broadcast,
  results: broadcastResults(db, broadcast, Date.now()),
  held: heldBecause(db, broadcast.id),
});
