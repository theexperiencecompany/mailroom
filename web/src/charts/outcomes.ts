import type { Connection, Counts, OverviewBucket } from "../../../shared/api.ts";
import type { Tone } from "../ui/tile.tsx";

export interface Series {
  key: string;
  label: string;
  color: string;
  values: number[];
  /** What each value is a share of, the same as on the rate cards. */
  wholes: number[];
}

export interface OutcomeKind {
  key: "delivered" | "opened" | "clicked" | "bounced";
  label: string;
  tone: Tone;
  whole: "sent" | "openBase" | "clickBase";
}

export const OUTCOMES: OutcomeKind[] = [
  { key: "delivered", label: "Delivered", tone: "green", whole: "sent" },
  { key: "opened", label: "Opened", tone: "blue", whole: "openBase" },
  { key: "clicked", label: "Clicked", tone: "violet", whole: "clickBase" },
  { key: "bounced", label: "Bounced", tone: "red", whole: "sent" },
];

type Counted = { counts: Counts };

/** An outcome nobody had in the whole period is left out instead of drawn along the floor. */
export const outcomeSeries = (buckets: Counted[]): Series[] =>
  OUTCOMES.map(({ key, label, tone, whole }) => ({
    key,
    label,
    color: `var(--${tone})`,
    values: buckets.map(({ counts }) => counts[key]),
    wholes: buckets.map(({ counts }) => counts[whole]),
  })).filter(({ values }) => values.some((value) => value > 0));

export const providerSeries = (buckets: OverviewBucket[], connections: Connection[]): Series[] =>
  connections.map(({ id, label, provider }) => ({
    key: id,
    label,
    color: `var(--provider-${provider.color})`,
    values: buckets.map(({ sentBy }) => sentBy[id] ?? 0),
    wholes: buckets.map(({ counts }) => counts.sent),
  }));

/** The one day worth naming: where a large share of all bounces fell at once. */
export function burstOf(buckets: Counted[]): { index: number; bounced: number } | null {
  const bounced = buckets.map(({ counts }) => counts.bounced);
  const most = Math.max(0, ...bounced);
  const total = bounced.reduce((sum, value) => sum + value, 0);
  if (most < 20 || most < total * 0.25) return null;
  return { index: bounced.indexOf(most), bounced: most };
}
