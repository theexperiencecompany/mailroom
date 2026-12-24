import type { Overview } from "../../shared/api.ts";
import type { Filters } from "../../shared/filters.ts";
import { buckets as cut, dayKey, dayStart, rangeDays } from "../../shared/range.ts";
import type { Db } from "../db/open.ts";
import { bounceReport } from "./bounces.ts";
import { countBuckets, sumCounts } from "./counts.ts";

const TOP_DOMAINS = 6;

export function overview(db: Db, filters: Filters, now: number): Overview {
  const { unit, buckets } = cut(filters.range, now);
  const rows = countBuckets(db, filters, buckets);
  const ids = [...new Set(rows.map(({ connectionId }) => connectionId))];
  return {
    unit,
    buckets: buckets.map((bucket, index) => {
      const own = rows.filter((row) => row.bucket === index);
      const sentBy: Record<string, number> = {};
      for (const { connectionId, counts } of own) {
        sentBy[connectionId] = (sentBy[connectionId] ?? 0) + counts.sent;
      }
      return { ...bucket, counts: sumCounts(own.map(({ counts }) => counts)), sentBy };
    }),
    totals: sumCounts(rows.map(({ counts }) => counts)),
    previous: previousCounts(db, filters, now),
    byConnection: ids.map((connectionId) => ({
      connectionId,
      counts: sumCounts(
        rows.filter((row) => row.connectionId === connectionId).map(({ counts }) => counts),
      ),
    })),
    bounces: bounceReport(
      db,
      { ...filters, query: "", recipient: null, reason: null },
      now,
      buckets,
      TOP_DOMAINS,
    ),
  };
}

/** The same number of days just before the range, if our history reaches back that far. */
function previousCounts(db: Db, filters: Filters, now: number) {
  const { from, to } = rangeDays(filters.range, now);
  const days = Math.round((dayStart(to) - dayStart(from)) / 86_400_000) + 1;
  const earlier = { from: dayKey(dayStart(from, -days)), to: dayKey(dayStart(from, -1)) };
  const { oldest } = db.prepare("SELECT MIN(sent_at) AS oldest FROM messages").get() as {
    oldest: number | null;
  };
  if (oldest === null || oldest >= dayStart(earlier.from, 1)) return null;
  const { buckets } = cut(earlier, now);
  const rows = countBuckets(db, { ...filters, range: earlier }, buckets);
  return sumCounts(rows.map(({ counts }) => counts));
}
