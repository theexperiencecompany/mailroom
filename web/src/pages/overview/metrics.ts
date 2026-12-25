import type { Capabilities, Connection, Counts } from "../../../../shared/api.ts";
import type { StatusFilter } from "../../../../shared/filters.ts";
import { LIMITS } from "../../../../shared/limits.ts";
import type { Rate } from "../../charts/rate-bars.tsx";
import type { Tone } from "../../ui/tile.tsx";

export interface RateMetric {
  id: StatusFilter;
  label: string;
  tone: Tone;
  /** Which way is good news. */
  better: "up" | "down";
  help: string;
  /** Where providers start to act. */
  limit?: number;
  of: (counts: Counts) => Rate;
  /** Providers that cannot report it, in words. */
  gap: string | null;
  /** True when no provider can, so there is no number at all. */
  missing: boolean;
}

const RATES: (Omit<RateMetric, "gap" | "missing"> & {
  needs?: "opens" | "clicks" | "complaints";
})[] = [
  {
    id: "bounced",
    label: "Bounce rate",
    tone: "red",
    better: "down",
    help: "Emails that were sent back, out of all you sent. Providers start to act at 4 to 5%.",
    limit: LIMITS.bounced.risk,
    of: ({ bounced, sent }) => ({ part: bounced, whole: sent }),
  },
  {
    id: "complained",
    label: "Spam rate",
    tone: "amber",
    better: "down",
    help: "People who marked an email as spam, out of all delivered. Gmail does not say who did, so the real rate can be higher.",
    limit: LIMITS.complained.risk,
    needs: "complaints",
    of: ({ complained, delivered }) => ({ part: complained, whole: delivered }),
  },
  {
    id: "opened",
    label: "Open rate",
    tone: "blue",
    better: "up",
    help: "Delivered emails that were opened. Apple Mail opens some by itself, so read it as a trend.",
    needs: "opens",
    of: ({ opened, openBase }) => ({ part: opened, whole: openBase }),
  },
  {
    id: "clicked",
    label: "Click rate",
    tone: "violet",
    better: "up",
    help: "Delivered emails where someone followed a link.",
    needs: "clicks",
    of: ({ clicked, clickBase }) => ({ part: clicked, whole: clickBase }),
  },
];

const CANNOT = {
  opens: "does not track opens, so its emails are left out",
  clicks: "does not track clicks, so its emails are left out",
  complaints: "does not report spam, so the real rate can be higher",
} satisfies Partial<Record<keyof Capabilities, string>>;

/** The four rates, each knowing which providers it cannot speak for. */
export const rateMetrics = (connections: Connection[]): RateMetric[] =>
  RATES.map(({ needs, ...rate }) => {
    const blind = needs
      ? connections.filter(({ provider }) => provider.capabilities[needs] !== true)
      : [];
    const names = blind.map(({ label }) => label).join(" and ");
    return {
      ...rate,
      gap: needs && names ? `${names} ${CANNOT[needs]}` : null,
      missing: blind.length > 0 && blind.length === connections.length,
    };
  });
