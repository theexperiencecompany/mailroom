import type { DomainPlacement, SendingDomain } from "../../shared/api.ts";
import type { Filters } from "../../shared/filters.ts";
import type { Range } from "../../shared/range.ts";
import type { Db } from "../db/open.ts";
import { addCounts, COUNT_COLUMNS, NO_COUNTS, type RawCounts, trackers } from "./counts.ts";
import { where } from "./where.ts";

const flag = (value: number | null) => (value === null ? null : value === 1);

/** Every domain a provider knows or an email was sent from, with how its mail did. */
export function sendingDomains(db: Db, filters: Filters, now: number): SendingDomain[] {
  const domains = new Map<string, SendingDomain>();
  const entry = (name: string) => {
    const known = domains.get(name) ?? {
      name,
      placements: [],
      counts: NO_COUNTS,
      recent: NO_COUNTS,
    };
    domains.set(name, known);
    return known;
  };

  const placed = db.prepare("SELECT * FROM domains ORDER BY name").all() as {
    connection_id: string;
    name: string;
    status: DomainPlacement["status"];
    status_detail: string;
    region: string | null;
    created_at: number | null;
    tracks_opens: number | null;
    tracks_clicks: number | null;
    records: string;
  }[];
  for (const row of placed) {
    entry(row.name).placements.push({
      connectionId: row.connection_id,
      status: row.status,
      statusDetail: row.status_detail,
      region: row.region,
      createdAt: row.created_at,
      tracksOpens: flag(row.tracks_opens),
      tracksClicks: flag(row.tracks_clicks),
      records: JSON.parse(row.records) as DomainPlacement["records"],
    });
  }

  const track = trackers(db);
  const countInto = (field: "counts" | "recent", range: Range) => {
    const { sql, values } = where({ ...filters, range, status: null, sender: null }, now);
    const counted = db
      .prepare(`
        SELECT sender_domain AS name, connection_id AS connectionId, ${COUNT_COLUMNS}
        FROM messages WHERE ${sql} GROUP BY sender_domain, connection_id
      `)
      .all(...values) as unknown as (RawCounts & { name: string; connectionId: string })[];
    for (const { name, connectionId, ...counts } of counted) {
      const domain = entry(name);
      domain[field] = addCounts(domain[field], track(connectionId, counts));
    }
  };
  countInto("counts", filters.range);
  countInto("recent", { preset: "7d" });
  return [...domains.values()].sort((a, b) => b.counts.sent - a.counts.sent);
}
