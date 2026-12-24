import type { Counts, SendingDomain } from "../../../../shared/api.ts";
import type { Tone } from "../../ui/tile.tsx";

/**
 * Where providers step in. Amazon reviews accounts from 5% bounced or 0.1% marked as spam, and
 * Resend marks 4% and 0.08% as risk. Warnings start at half of the stricter line.
 */
export const LIMITS = {
  bounced: { watch: 0.02, risk: 0.04 },
  complained: { watch: 0.0004, risk: 0.0008 },
};
/** Below this, one bad address moves the rate too much to mean anything. */
export const ENOUGH = 100;

export type Verdict = "healthy" | "watch" | "risk" | "recovering" | "unknown";

export const VERDICT: Record<Verdict, { label: string; tone: Tone }> = {
  healthy: { label: "Healthy", tone: "green" },
  watch: { label: "Watch it", tone: "amber" },
  risk: { label: "At risk", tone: "red" },
  recovering: { label: "Recovering", tone: "amber" },
  unknown: { label: "Too little mail to judge", tone: "slate" },
};

export function judge(rate: number, limits: { watch: number; risk: number }): Verdict {
  if (rate >= limits.risk) return "risk";
  return rate >= limits.watch ? "watch" : "healthy";
}

function verdictOn(counts: Counts): Verdict {
  if (counts.sent < ENOUGH) return "unknown";
  const verdicts = [
    judge(counts.bounced / counts.sent, LIMITS.bounced),
    judge(counts.delivered ? counts.complained / counts.delivered : 0, LIMITS.complained),
  ];
  return verdicts.includes("risk") ? "risk" : verdicts.includes("watch") ? "watch" : "healthy";
}

/** A bad stretch that has ended is not an alarm: the last 7 days say whether it is still going. */
export function domainHealth({
  counts,
  recent,
}: Pick<SendingDomain, "counts" | "recent">): Verdict {
  const verdict = verdictOn(counts);
  if (verdict !== "risk") return verdict;
  const now = verdictOn(recent);
  return now === "healthy" || now === "watch" ? "recovering" : "risk";
}
