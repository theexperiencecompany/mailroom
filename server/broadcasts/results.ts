import type { Counts } from "../../shared/api.ts";
import type { Broadcast } from "../../shared/broadcasts.ts";
import type { Db } from "../db/open.ts";
import {
  addCounts,
  COUNT_COLUMNS,
  NO_COUNTS,
  type RawCounts,
  trackers,
} from "../queries/counts.ts";

const DAY = 24 * 60 * 60_000;

/** How a broadcast's emails did, found by their subject from its start until a day after its end. */
export function broadcastResults(
  db: Db,
  { subject, started_at, finished_at }: Broadcast,
  now: number,
): Counts {
  if (!started_at) return NO_COUNTS;
  const from = Date.parse(started_at);
  const until = (finished_at ? Date.parse(finished_at) : now) + DAY;
  const track = trackers(db);
  const rows = db
    .prepare(`
      SELECT connection_id AS connectionId, ${COUNT_COLUMNS}
      FROM messages WHERE subject = ? AND sent_at >= ? AND sent_at < ? GROUP BY connection_id
    `)
    .all(subject, from, until) as unknown as (RawCounts & { connectionId: string })[];
  // Some providers count spam reports by day and domain only, so those of its sender count here.
  const { spam } = db
    .prepare(`
      SELECT COALESCE(SUM(count), 0) AS spam FROM daily_counts
      WHERE metric = 'complained' AND day >= ? AND day <= ? AND domain IN (
        SELECT sender_domain FROM messages WHERE subject = ? AND sent_at >= ? AND sent_at < ?
      )
    `)
    .get(
      new Date(from).toISOString().slice(0, 10),
      new Date(until).toISOString().slice(0, 10),
      subject,
      from,
      until,
    ) as { spam: number };
  return rows.reduce(
    (sum, { connectionId, ...counts }) => addCounts(sum, track(connectionId, counts)),
    { ...NO_COUNTS, complained: spam },
  );
}
