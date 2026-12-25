import type { TypeSuggestion, TypesView } from "../../shared/api.ts";
import type { Filters } from "../../shared/filters.ts";
import { buckets as cut } from "../../shared/range.ts";
import { headOf, nameFor, shapeOf } from "../../shared/type-rules.ts";
import type { Db } from "../db/open.ts";
import { listTypes, rulesOf } from "../types.ts";
import { countBuckets, sumCounts } from "./counts.ts";

const MOST_SUGGESTIONS = 8;
/** One email is not a type, and two subjects that share a beginning can be a coincidence. */
const FEWEST_EMAILS = 2;
const FEWEST_SHAPES = 3;

/** Every type with how its mail did, and what could still become one. */
export function typesView(db: Db, filters: Filters, now: number): TypesView {
  const { buckets } = cut(filters.range, now);
  const counted = (type: Filters["type"]) => {
    const rows = countBuckets(db, { ...filters, type }, buckets);
    return {
      counts: sumCounts(rows.map(({ counts }) => counts)),
      series: buckets.map((_, index) =>
        rows
          .filter(({ bucket }) => bucket === index)
          .reduce((sum, { counts }) => sum + counts.sent, 0),
      ),
    };
  };
  return {
    buckets,
    types: listTypes(db)
      .map((type) => ({ ...type, rules: rulesOf(db, type.id), ...counted(type.id) }))
      .sort((a, b) => b.counts.sent - a.counts.sent),
    unsorted: counted("none").counts,
    suggestions: suggest(db),
  };
}

/** Group the emails without a type by the shape of their subject, the largest groups first. */
function suggest(db: Db): TypeSuggestion[] {
  const subjects = db
    .prepare(`
      SELECT subject, COUNT(*) AS count FROM messages
      WHERE type_id IS NULL AND subject <> '' GROUP BY subject
    `)
    .all() as { subject: string; count: number }[];
  const shapes = new Map<string, number>();
  for (const { subject, count } of subjects) {
    const shape = shapeOf(subject);
    shapes.set(shape, (shapes.get(shape) ?? 0) + count);
  }
  const heads = new Map<string, number>();
  for (const shape of shapes.keys()) {
    const head = headOf(shape);
    if (head) heads.set(head, (heads.get(head) ?? 0) + 1);
  }
  const groups = new Map<string, number>();
  for (const [shape, count] of shapes) {
    const head = headOf(shape);
    const pattern = head && (heads.get(head) ?? 0) >= FEWEST_SHAPES ? head : shape;
    groups.set(pattern, (groups.get(pattern) ?? 0) + count);
  }
  return [...groups]
    .map(([pattern, count]) => ({
      name: nameFor(pattern),
      rule: { field: "subject" as const, pattern },
      count,
    }))
    .filter(({ name, count }) => name !== "" && count >= FEWEST_EMAILS)
    .sort((a, b) => b.count - a.count)
    .slice(0, MOST_SUGGESTIONS);
}
