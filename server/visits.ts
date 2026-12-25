import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { VisitsView } from "../shared/api.ts";
import type { Bucket } from "../shared/range.ts";
import type { Fetch } from "./providers/transport.ts";

/** An answer is kept this long: PostHog allows few questions an hour, and visits move slowly. */
const FRESH = 5 * 60_000;
/** More rows than any real answer has, so a short one is never mistaken for the whole. */
const MOST_ROWS = 50_000;

const setupFile = z.object({
  /** Where the project lives: https://us.posthog.com, https://eu.posthog.com or your own. */
  host: z.url(),
  project: z.number().int(),
  /** The event that means someone followed a link in an email. */
  event: z.string().min(1),
  /** The event's property that says which campaign the email was. */
  campaign: z.string().min(1),
  /** The property that says which email of the campaign it was, when there is one. */
  content: z.string().min(1).optional(),
  /** The first day visits were counted. */
  since: z.iso.date(),
  /** Which type each campaign is, as "campaign" or "campaign/content". */
  types: z.record(z.string(), z.string().min(1)),
});
export type VisitsSetup = z.infer<typeof setupFile>;

const reply = z.object({
  results: z.array(z.tuple([z.string(), z.string(), z.number().int(), z.number().int()])),
});

export class VisitsError extends Error {}

/** What people did after an email: the visits its links brought, read from PostHog. */
export class Visits {
  readonly #setup: VisitsSetup;
  readonly #key: string;
  readonly #fetch: Fetch;
  readonly #kept = new Map<string, { at: number; series: Promise<Map<string, number[]>> }>();

  constructor(options: { setup: VisitsSetup; key: string; fetch: Fetch }) {
    this.#setup = options.setup;
    this.#key = options.key;
    this.#fetch = options.fetch;
  }

  /** The visits per bucket of every type that has a campaign. */
  async view(buckets: Bucket[], now: number): Promise<VisitsView> {
    const question = buckets.map(({ start }) => start).join();
    const kept = this.#kept.get(question);
    const series = kept && now - kept.at < FRESH ? kept.series : this.#read(buckets);
    if (series !== kept?.series) {
      for (const [key, { at }] of this.#kept) if (now - at >= FRESH) this.#kept.delete(key);
      this.#kept.set(question, { at: now, series });
      series.catch(() => this.#kept.delete(question));
    }
    return { since: this.#setup.since, types: Object.fromEntries(await series) };
  }

  async #read(buckets: Bucket[]): Promise<Map<string, number[]>> {
    const { types } = this.#setup;
    const typeOf = new Map(Object.entries(types).map(([type, campaign]) => [campaign, type]));
    const series = new Map(Object.keys(types).map((type) => [type, buckets.map(() => 0)]));
    for (const [campaign, content, bucket, visits] of await this.#ask(buckets)) {
      const type = typeOf.get(`${campaign}/${content}`) ?? typeOf.get(campaign);
      const counted = type === undefined ? undefined : series.get(type);
      if (counted) counted[bucket - 1] = (counted[bucket - 1] ?? 0) + visits;
    }
    return series;
  }

  async #ask(buckets: Bucket[]) {
    const { host, project, event, campaign, content } = this.#setup;
    const seconds = buckets.map(({ start }) => Math.floor(start / 1000));
    const end = Math.floor((buckets.at(-1)?.end ?? 0) / 1000);
    const query = `
      SELECT
        ifNull(toString(properties[{campaign}]), '') AS campaign,
        ${content ? "ifNull(toString(properties[{content}]), '')" : "''"} AS content,
        arrayCount(start -> start <= toUnixTimestamp(timestamp), [${seconds.join(", ")}]) AS bucket,
        count() AS visits
      FROM events
      WHERE event = {event}
        AND timestamp >= fromUnixTimestamp(${seconds[0] ?? 0})
        AND timestamp < fromUnixTimestamp(${end})
        AND {filters}
      GROUP BY campaign, content, bucket
      LIMIT ${MOST_ROWS}`;
    const response = await this.#fetch(
      new Request(`${host.replace(/\/$/, "")}/api/projects/${project}/query/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.#key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          query: {
            kind: "HogQLQuery",
            query,
            values: { event, campaign, ...(content && { content }) },
            filters: { filterTestAccounts: true },
          },
        }),
        signal: AbortSignal.timeout(30_000),
      }),
    ).catch(() => {
      throw new VisitsError("PostHog did not answer, so visits are missing for now.");
    });
    if (response.status === 401 || response.status === 403) {
      throw new VisitsError("PostHog refused the key. It needs the Query Read scope.");
    }
    if (!response.ok) {
      throw new VisitsError(`PostHog could not count visits (it answered ${response.status}).`);
    }
    const read = reply.safeParse(await response.json().catch(() => null));
    if (!read.success) throw new VisitsError("PostHog answered in a way Mailroom does not know.");
    return read.data.results;
  }
}

/** Read the setup from the environment and data/visits.json. Half a setup stops the start, with words. */
export function openVisits(options: {
  data: string;
  fetch: Fetch;
  env: NodeJS.ProcessEnv;
}): Visits | null {
  const path = join(options.data, "visits.json");
  const key = options.env.MAILROOM_POSTHOG_KEY;
  if (!key && !existsSync(path)) return null;
  if (!key || !existsSync(path)) {
    throw new Error(`Visits need both MAILROOM_POSTHOG_KEY and ${path}.`);
  }
  const setup = setupFile.parse(JSON.parse(readFileSync(path, "utf8")));
  return new Visits({ setup, key, fetch: options.fetch });
}
