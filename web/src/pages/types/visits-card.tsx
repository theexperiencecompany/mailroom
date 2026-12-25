import { Info } from "lucide-react";
import type { VisitsView } from "../../../../shared/api.ts";
import { CountBars } from "../../charts/count-bars.tsx";
import type { Axis } from "../../charts/timeline.tsx";
import { useApi } from "../../lib/api.ts";
import { useFilters } from "../../lib/filters.ts";
import { count } from "../../lib/format.ts";
import { Button } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { Figure } from "../../ui/figure.tsx";
import { Dot } from "../../ui/status.tsx";
import { Tooltip } from "../../ui/tooltip.tsx";
import rate from "../overview/rate-card.module.css";
import { countedSince } from "./visits.ts";

/** How often a type's emails brought someone back, which says more than an open does. */
export function VisitsCard({ name, axis }: { name: string; axis: Axis }) {
  const { search } = useFilters();
  const { data, error } = useApi<VisitsView>(`/types/visits${search}`);
  const series = data?.types[name];
  const since = data && countedSince(data, axis.buckets);
  const total = series?.reduce((sum, visits) => sum + visits, 0);
  const missing =
    error?.message ?? (data && !series ? "Links in these emails are not counted" : "");
  return (
    <Card>
      <div className={rate.head}>
        <Figure
          label={
            <>
              <Dot tone="green" />
              Visits
            </>
          }
          value={
            missing ? (
              <span className={rate.missing}>Not reported</span>
            ) : (
              total !== undefined && count(total)
            )
          }
        />
        <Tooltip
          content="Times someone followed a link in one of these emails to your site. A visit counts on the day it happened, not the day the email was sent."
          side="left"
        >
          <Button look="ghost" square aria-label="About visits">
            <Info size={15} strokeWidth={1.75} aria-hidden />
          </Button>
        </Tooltip>
      </div>
      <div className={rate.chart}>
        <CountBars axis={axis} label="Visits" tone="green" values={series ?? []} />
      </div>
      {(missing || since) && <footer className={rate.foot}>{missing || since}</footer>}
    </Card>
  );
}
