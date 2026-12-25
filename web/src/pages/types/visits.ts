import type { VisitsView } from "../../../../shared/api.ts";
import { type Bucket, dayStart } from "../../../../shared/range.ts";
import { day } from "../../lib/format.ts";

/** Says when counting began, if that was inside the period. Before it, nothing is known. */
export function countedSince({ since }: VisitsView, buckets: Bucket[]): string | null {
  const start = dayStart(since);
  return start > (buckets[0]?.start ?? 0) ? `Counted since ${day(start)}` : null;
}
