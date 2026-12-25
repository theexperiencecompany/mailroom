import type { Counts } from "../../shared/api.ts";
import type { Filters } from "../../shared/filters.ts";
import { type Bucket, dayKey } from "../../shared/range.ts";
import type { Db } from "../db/open.ts";
import { providerById } from "../providers/registry.ts";
import { scope } from "./where.ts";

export const NO_COUNTS: Counts = {
  sent: 0,
  delivered: 0,
  opened: 0,
  clicked: 0,
  complained: 0,
  bounced: 0,
  pending: 0,
  suppressed: 0,
  failed: 0,
  testSent: 0,
  testBounced: 0,
  openBase: 0,
  clickBase: 0,
};

export function addCounts(a: Counts, b: Counts): Counts {
  const sum = { ...a };
  for (const key of Object.keys(sum) as (keyof Counts)[]) sum[key] += b[key];
  return sum;
}

export const sumCounts = (all: Counts[]): Counts => all.reduce(addCounts, NO_COUNTS);

/** Each email is counted once, by its outcome. Opened and clicked are parts of delivered. */
export const COUNT_COLUMNS = `
  COUNT(*) AS sent,
  SUM(outcome = 'delivered') AS delivered,
  SUM(outcome = 'delivered' AND opened) AS opened,
  SUM(outcome = 'delivered' AND clicked) AS clicked,
  SUM(complained) AS complained,
  SUM(outcome = 'bounced') AS bounced,
  SUM(outcome = 'pending') AS pending,
  SUM(outcome = 'suppressed') AS suppressed,
  SUM(outcome IN ('failed', 'cancelled')) AS failed,
  SUM(test_recipient) AS testSent,
  SUM(test_recipient AND outcome = 'bounced') AS testBounced
`;

export type RawCounts = Omit<Counts, "openBase" | "clickBase">;

/** Which connections can report opens and clicks. The others must not dilute those rates. */
export function trackers(db: Db): (connectionId: string, counts: RawCounts) => Counts {
  const rows = db.prepare("SELECT id, provider FROM connections").all() as {
    id: string;
    provider: string;
  }[];
  const capabilities = new Map(
    rows.map(({ id, provider }) => [id, providerById(provider).capabilities]),
  );
  return (connectionId, counts) => ({
    ...counts,
    openBase: capabilities.get(connectionId)?.opens === true ? counts.delivered : 0,
    clickBase: capabilities.get(connectionId)?.clicks === true ? counts.delivered : 0,
  });
}

export interface CountRow {
  bucket: number;
  connectionId: string;
  counts: Counts;
}

/** Count emails per bucket and connection. */
export function countBuckets(db: Db, filters: Filters, buckets: Bucket[]): CountRow[] {
  const { parts, values } = scope(filters);
  const track = trackers(db);
  const rows = db
    .prepare(`
      WITH buckets AS (
        SELECT key AS bucket, value ->> 'start' AS start, value ->> 'end' AS end FROM json_each(?)
      )
      SELECT bucket, connection_id AS connectionId, ${COUNT_COLUMNS}
      FROM buckets CROSS JOIN messages ON sent_at >= start AND sent_at < end
      ${parts.length > 0 ? `WHERE ${parts.join(" AND ")}` : ""}
      GROUP BY bucket, connection_id
    `)
    .all(JSON.stringify(buckets), ...values) as unknown as (RawCounts & {
    bucket: number;
    connectionId: string;
  })[];
  const counted = rows.map(({ bucket, connectionId, ...counts }) => ({
    bucket,
    connectionId,
    counts: track(connectionId, counts),
  }));
  return [...counted, ...complaintRows(db, filters, buckets)];
}

/**
 * Complaints that a provider only counts by day, placed in the bucket holding that day. Nobody
 * can say which type of email they were about.
 */
function complaintRows(db: Db, filters: Filters, buckets: Bucket[]): CountRow[] {
  if (filters.type !== null) return [];
  const first = buckets[0];
  const last = buckets.at(-1);
  if (!first || !last) return [];
  const rows = db
    .prepare(`
      SELECT connection_id AS connectionId, day, SUM(count) AS count FROM daily_counts
      WHERE metric = 'complained' AND day >= ?1 AND day <= ?2
        AND (?3 IS NULL OR connection_id = ?3) AND (?4 IS NULL OR domain = ?4)
      GROUP BY connection_id, day
    `)
    .all(dayKey(first.start), dayKey(last.end - 1), filters.connection, filters.sender) as {
    connectionId: string;
    day: string;
    count: number;
  }[];
  return rows.map(({ connectionId, day, count }) => ({
    bucket: buckets.findIndex(({ end }) => day <= dayKey(end - 1)),
    connectionId,
    counts: { ...NO_COUNTS, complained: count },
  }));
}
