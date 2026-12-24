import type { BounceReport, BouncesView } from "../../shared/api.ts";
import type { BounceReason } from "../../shared/bounce.ts";
import type { Filters } from "../../shared/filters.ts";
import { type Bucket, buckets as cut } from "../../shared/range.ts";
import type { Db } from "../db/open.ts";
import { where } from "./where.ts";

/** Which domains bounced, why, and when, worst first. */
export function bounceReport(
  db: Db,
  filters: Filters,
  now: number,
  buckets: Bucket[],
  limit: number,
): BounceReport {
  const { sql, values } = where({ ...filters, status: null }, now);
  const rows = db
    .prepare(`
      WITH buckets AS (
        SELECT key AS bucket, value ->> 'start' AS start, value ->> 'end' AS end FROM json_each(?)
      )
      SELECT recipient_domain AS domain, test_recipient AS test, bucket,
             COALESCE(bounce_reason, 'unknown') AS reason, COUNT(*) AS count
      FROM buckets CROSS JOIN messages ON sent_at >= start AND sent_at < end
      WHERE outcome = 'bounced' AND ${sql}
      GROUP BY domain, bucket, reason
    `)
    .all(JSON.stringify(buckets), ...values) as {
    domain: string;
    test: number;
    bucket: number;
    reason: BounceReason;
    count: number;
  }[];

  const domains = new Map<
    string,
    { test: boolean; count: number; series: number[]; reasons: Map<BounceReason, number> }
  >();
  const reasons = new Map<BounceReason, number>();
  let total = 0;
  for (const { domain, test, bucket, reason, count } of rows) {
    const entry = domains.get(domain) ?? {
      test: test === 1,
      count: 0,
      series: buckets.map(() => 0),
      reasons: new Map(),
    };
    entry.count += count;
    entry.series[bucket] = (entry.series[bucket] ?? 0) + count;
    entry.reasons.set(reason, (entry.reasons.get(reason) ?? 0) + count);
    domains.set(domain, entry);
    reasons.set(reason, (reasons.get(reason) ?? 0) + count);
    total += count;
  }

  const ranked = [...domains]
    .sort(([a, x], [b, y]) => y.count - x.count || a.localeCompare(b))
    .slice(0, limit);
  const ofDomain = db.prepare(
    `SELECT COUNT(*) AS sent, COUNT(DISTINCT IIF(outcome = 'bounced', recipient, NULL)) AS addresses
     FROM messages WHERE recipient_domain = ? AND ${sql}`,
  );
  const shown = ranked.map(([domain, entry]) => ({
    domain,
    test: entry.test,
    count: entry.count,
    ...(ofDomain.get(domain, ...values) as { sent: number; addresses: number }),
    series: entry.series,
    reasons: byCount(entry.reasons),
  }));
  return {
    total,
    domains: shown,
    reasons: byCount(reasons),
    more: {
      domains: domains.size - shown.length,
      bounces: total - shown.reduce((sum, { count }) => sum + count, 0),
    },
  };
}

const byCount = (reasons: Map<BounceReason, number>) =>
  [...reasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);

export function bouncesView(db: Db, filters: Filters, now: number): BouncesView {
  const { unit, buckets } = cut(filters.range, now);
  const { sql, values } = where({ ...filters, status: null, reason: null }, now);
  const { n: sent } = db
    .prepare(`SELECT COUNT(*) AS n FROM messages WHERE ${sql}`)
    .get(...values) as { n: number };
  return { unit, buckets, sent, report: bounceReport(db, filters, now, buckets, 200) };
}
