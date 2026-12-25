import { BOUNCE_REASONS, type BounceReason } from "./bounce.ts";
import { parseRange, type Range } from "./range.ts";

/**
 * What an email list can be narrowed to. Each one is a question about the email rather than its
 * latest state, so "Delivered" also finds emails that were later opened, and the list always
 * adds up to the number that linked to it.
 */
export const STATUS_FILTERS = [
  "delivered",
  "opened",
  "clicked",
  "unopened",
  "complained",
  "bounced",
  "delayed",
  "pending",
  "suppressed",
  "failed",
] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export interface Filters {
  range: Range;
  query: string;
  status: StatusFilter | null;
  connection: string | null;
  /** The domain an email was sent from. */
  sender: string | null;
  /** The domain an email was sent to. */
  recipient: string | null;
  reason: BounceReason | null;
  /** The type of email, or "none" for those without one. */
  type: number | "none" | null;
  /** Leave out recipients that can never receive mail. */
  hideTest: boolean;
  page: number;
}

/** The query string is the only place filters live, in the browser and in the API. */
export function parseFilters(params: URLSearchParams): Filters {
  const status = params.get("status");
  const reason = params.get("reason");
  const type = params.get("type");
  const page = Number(params.get("page"));
  return {
    range: parseRange(params),
    query: params.get("q")?.trim() ?? "",
    status: STATUS_FILTERS.find((candidate) => candidate === status) ?? null,
    connection: params.get("connection"),
    sender: params.get("sender")?.toLowerCase() ?? null,
    recipient: params.get("recipient")?.toLowerCase() ?? null,
    reason: reason && Object.hasOwn(BOUNCE_REASONS, reason) ? (reason as BounceReason) : null,
    type: type === "none" ? type : Number(type) || null,
    hideTest: params.get("test") === "hide",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}
