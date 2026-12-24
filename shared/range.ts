const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const PRESETS = [
  { id: "today", label: "Today", days: 1 },
  { id: "7d", label: "Last 7 days", days: 7 },
  { id: "30d", label: "Last 30 days", days: 30 },
  { id: "90d", label: "Last 90 days", days: 90 },
  { id: "365d", label: "Last 12 months", days: 365 },
] as const;
type PresetId = (typeof PRESETS)[number]["id"];
const DEFAULT_PRESET: PresetId = "30d";

/** A preset that moves with today, or fixed calendar days. Both ends are included. */
export type Range = { preset: PresetId } | { from: string; to: string };

export interface Bucket {
  start: number;
  end: number;
}
export type Unit = "hour" | "day" | "week" | "month";

export function parseRange(params: URLSearchParams): Range {
  const from = params.get("from");
  const to = params.get("to");
  if (from && to && DAY_PATTERN.test(from) && DAY_PATTERN.test(to)) {
    return from <= to ? { from, to } : { from: to, to: from };
  }
  const preset = PRESETS.find(({ id }) => id === params.get("range"));
  return { preset: preset?.id ?? DEFAULT_PRESET };
}

/** A calendar day in this machine's timezone, as YYYY-MM-DD. */
export function dayKey(time: number): string {
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dayStart(day: string, offset = 0): number {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date + offset).getTime();
}

/** The first and last calendar day of a range. */
export function rangeDays(range: Range, now: number): { from: string; to: string } {
  if ("from" in range) return range;
  const days = PRESETS.find(({ id }) => id === range.preset)?.days ?? 30;
  const today = dayKey(now);
  return { from: dayKey(dayStart(today, 1 - days)), to: today };
}

export function rangeBounds(range: Range, now: number): Bucket {
  const { from, to } = rangeDays(range, now);
  return { start: dayStart(from), end: dayStart(to, 1) };
}

/**
 * Cut a range into bars. Steps follow the local calendar, so a day is a day even when the
 * clocks change.
 */
export function buckets(range: Range, now: number): { unit: Unit; buckets: Bucket[] } {
  const { from, to } = rangeDays(range, now);
  const days = Math.round((dayStart(to) - dayStart(from)) / 86_400_000) + 1;
  const unit: Unit = days <= 2 ? "hour" : days <= 100 ? "day" : days <= 400 ? "week" : "month";
  const end = dayStart(to, 1);
  const found: Bucket[] = [];
  for (let start = dayStart(from); start < end; ) {
    const next = Math.min(end, step(start, unit));
    found.push({ start, end: next });
    start = next;
  }
  return { unit, buckets: found };
}

function step(time: number, unit: Unit): number {
  if (unit === "hour") return time + 3_600_000;
  const date = new Date(time);
  if (unit === "month") return new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime();
  const days = unit === "week" ? 7 : 1;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}
