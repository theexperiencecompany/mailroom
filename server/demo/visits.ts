import { dayKey } from "../../shared/range.ts";
import { Visits } from "../visits.ts";

const DAY = 24 * 3_600_000;

/** Visits have been counted for this many days, a little less than there is mail. */
const COUNTED = 24;

/** How many people a day follow a link in each type of the demo's mail, on a normal day. */
const A_DAY = { Welcome: 5, Receipts: 1, "Weekly digest": 9 };

/** Visits for the demo, answered here instead of by PostHog. Invented, and the same every time. */
export function createDemoVisits(now: number): Visits {
  return new Visits({
    setup: {
      host: "https://posthog.demo",
      project: 1,
      event: "email_visit",
      campaign: "campaign",
      since: dayKey(now - COUNTED * DAY),
      types: Object.fromEntries(Object.keys(A_DAY).map((type) => [type, type])),
    },
    key: "demo",
    fetch: async (request) => {
      const { query } = (await request.json()) as { query: { query: string } };
      const starts = (/\[([\d, ]+)\]/.exec(query.query)?.[1] ?? "").split(", ").map(Number);
      const results = Object.entries(A_DAY).flatMap(([type, usual], row) =>
        starts.map((start, index) => {
          const days = ((starts[index + 1] ?? start + 86_400) - start) / 86_400;
          const known = start * 1000 >= now - COUNTED * DAY && start * 1000 <= now;
          const swing = 1 + 0.6 * Math.sin(index * 1.7 + row * 2);
          return [type, "", index + 1, known ? Math.round(usual * swing * days) : 0];
        }),
      );
      return Response.json({ results });
    },
  });
}
