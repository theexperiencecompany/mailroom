import type { SuppressedAddress, SuppressionPage } from "../../shared/api.ts";
import type { Db } from "../db/open.ts";

const PAGE_SIZE = 50;

export interface SuppressionFilters {
  query: string;
  reason: SuppressedAddress["entries"][number]["reason"] | null;
  connection: string | null;
  /** Only addresses this connection would still mail. */
  missing: string | null;
  page: number;
}

/** One row per address, with every provider that refuses to mail it. */
export function listSuppressions(db: Db, filters: SuppressionFilters): SuppressionPage {
  const like = `%${filters.query.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = db
    .prepare(`
      SELECT lower(address) AS address,
             json_group_array(json_object(
               'connectionId', connection_id, 'reason', reason, 'scope', scope,
               'createdAt', created_at, 'expiresAt', expires_at
             )) AS entries,
             COUNT(*) OVER () AS total
      FROM suppressions
      WHERE address LIKE ?1 ESCAPE '\\'
      GROUP BY lower(address)
      HAVING (?2 IS NULL OR SUM(reason = ?2) > 0) AND (?3 IS NULL OR SUM(connection_id = ?3) > 0)
         AND (?6 IS NULL OR SUM(connection_id = ?6) = 0)
      ORDER BY MAX(created_at) DESC, address
      LIMIT ?4 OFFSET ?5
    `)
    .all(
      like,
      filters.reason,
      filters.connection,
      PAGE_SIZE,
      (filters.page - 1) * PAGE_SIZE,
      filters.missing,
    ) as {
    address: string;
    entries: string;
    total: number;
  }[];
  const total = rows[0]?.total ?? 0;
  return {
    rows: rows.map(({ address, entries }) => ({
      address,
      entries: JSON.parse(entries) as SuppressedAddress["entries"],
    })),
    gaps: gaps(db),
    total,
    page: filters.page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    pageSize: PAGE_SIZE,
  };
}

/** Counts only lists that were read: an unread one is unknown, not empty. */
function gaps(db: Db): SuppressionPage["gaps"] {
  return db
    .prepare(`
      SELECT s.connection_id AS connectionId,
        (SELECT COUNT(DISTINCT lower(address)) FROM suppressions) -
        (SELECT COUNT(DISTINCT lower(address)) FROM suppressions
         WHERE connection_id = s.connection_id) AS missing
      FROM streams s
      WHERE s.name = 'suppressions' AND s.last_ok IS NOT NULL
    `)
    .all() as unknown as SuppressionPage["gaps"];
}
