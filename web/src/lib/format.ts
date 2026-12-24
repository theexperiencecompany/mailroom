import type { Unit } from "../../../shared/range.ts";

const number = new Intl.NumberFormat();
const formatter = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, options);
const timeOfDay = formatter({ hour: "numeric", minute: "2-digit" });
const hourOfDay = formatter({ hour: "numeric" });
const shortDay = formatter({ month: "short", day: "numeric" });
const month = formatter({ month: "short", year: "numeric" });
const longDay = formatter({ weekday: "long", month: "long", day: "numeric" });
const longDayYear = formatter({ weekday: "long", month: "long", day: "numeric", year: "numeric" });
const EXACT = {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
} as const;
const exactLocal = formatter({ ...EXACT, timeZoneName: "short" });
const exactUtc = formatter({ ...EXACT, timeZone: "UTC", timeZoneName: "short" });

export const count = (value: number) => number.format(value);

export const plural = (value: number, one: string, many = `${one}s`) =>
  `${count(value)} ${value === 1 ? one : many}`;

/** A share as a percentage. Never rounds a real share to 0% or an incomplete one to 100%. */
export function percent(part: number, whole: number): string {
  if (whole === 0) return "0%";
  const share = (part / whole) * 100;
  if (share === 0 || share === 100) return `${share}%`;
  if (share < 0.1) return "<0.1%";
  if (share > 99.9) return ">99.9%";
  return `${share.toFixed(1)}%`;
}

export const time = (value: number) => timeOfDay.format(value);
export const day = (value: number) => shortDay.format(value);
export const fullDay = (value: number) =>
  (new Date(value).getFullYear() === new Date().getFullYear() ? longDay : longDayYear).format(
    value,
  );
export const exact = (value: number) => ({
  local: exactLocal.format(value),
  utc: exactUtc.format(value),
});

/** The label under a bar. */
export function tick(start: number, unit: Unit): string {
  if (unit === "hour") return hourOfDay.format(start);
  return unit === "month" ? month.format(start) : shortDay.format(start);
}

/** The heading for a bar's details. */
export function period(start: number, end: number, unit: Unit): string {
  if (unit === "day") return fullDay(start);
  if (unit === "month") return month.format(start);
  if (unit === "hour")
    return `${day(start)}, ${hourOfDay.format(start)} to ${hourOfDay.format(end)}`;
  return `${day(start)} to ${day(end - 1)}`;
}

/** Providers write their states in lower case. */
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Providers write their messages with and without a full stop. */
export const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

const STEPS: [number, string][] = [
  [86_400, "d"],
  [3600, "h"],
  [60, "m"],
  [1, "s"],
];

/** A length of time in its two largest parts, such as "2h 5m". */
export function duration(ms: number): string {
  let left = Math.max(0, Math.round(ms / 1000));
  const parts: string[] = [];
  for (const [size, unit] of STEPS) {
    if (left < size || parts.length === 2) continue;
    parts.push(`${Math.floor(left / size)}${unit}`);
    left %= size;
  }
  return parts.join(" ") || "0s";
}

export function ago(value: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - value) / 1000));
  if (seconds < 45) return "just now";
  const [size, unit] = STEPS.find(([step]) => seconds >= step) ?? [60, "m"];
  if (unit === "s") return "1m ago";
  return `${Math.floor(seconds / size)}${unit} ago`;
}
