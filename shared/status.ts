/** Everything that can happen to an email, in the words every provider is translated into. */
export type EventType =
  | "scheduled"
  | "queued"
  | "sent"
  | "delayed"
  | "delivered"
  | "opened"
  | "clicked"
  | "complained"
  | "bounced"
  | "suppressed"
  | "failed"
  | "cancelled";

export type BounceKind = "permanent" | "transient" | "undetermined";

/** Where an email ended up. Every email has exactly one, so outcomes always add up to the total. */
export type Outcome = "delivered" | "pending" | "bounced" | "suppressed" | "failed" | "cancelled";

export interface Summary {
  outcome: Outcome;
  /** The furthest thing that happened, used for the status badge. */
  status: EventType;
  opened: boolean;
  clicked: boolean;
  complained: boolean;
  delayed: boolean;
}

/** Furthest first. */
const STATUS_RANK: readonly EventType[] = [
  "complained",
  "clicked",
  "opened",
  "bounced",
  "failed",
  "suppressed",
  "cancelled",
  "delivered",
  "delayed",
  "sent",
  "queued",
  "scheduled",
];

/**
 * Turn the set of things known about an email into one outcome and its milestones.
 *
 * Providers such as Resend only report the latest state, so later states have to
 * imply earlier ones: an email that was opened, clicked or marked as spam was delivered,
 * and an email that was clicked was opened.
 */
export function summarise(
  happened: ReadonlySet<EventType>,
  bounceKind: BounceKind | null = null,
): Summary {
  const clicked = happened.has("clicked");
  const opened = clicked || happened.has("opened");
  const complained = happened.has("complained");
  const reachedInbox = opened || complained;
  // A temporary bounce beside a delivery is an auto-reply or a retry that later got through.
  const bounceOverruled = reachedInbox || (happened.has("delivered") && bounceKind === "transient");
  const bounced = happened.has("bounced") && !bounceOverruled;

  const outcome: Outcome = bounced
    ? "bounced"
    : reachedInbox || happened.has("delivered")
      ? "delivered"
      : happened.has("failed")
        ? "failed"
        : happened.has("suppressed")
          ? "suppressed"
          : happened.has("cancelled")
            ? "cancelled"
            : "pending";

  const status = STATUS_RANK.find(
    (type) => happened.has(type) && !(type === "bounced" && bounceOverruled),
  );
  if (!status) throw new Error("An email needs at least one event");

  return { outcome, status, opened, clicked, complained, delayed: happened.has("delayed") };
}

/** Domains that can never receive mail: reserved names from RFC 2606, RFC 6761 and RFC 6762. */
const RESERVED_SUFFIXES = ["test", "example", "invalid", "localhost", "local"];
const RESERVED_DOMAINS = ["example.com", "example.net", "example.org"];

export function isTestDomain(domain: string): boolean {
  const name = domain.toLowerCase();
  const suffix = name.slice(name.lastIndexOf(".") + 1);
  return (
    RESERVED_SUFFIXES.includes(suffix) ||
    RESERVED_DOMAINS.some((reserved) => name === reserved || name.endsWith(`.${reserved}`))
  );
}
