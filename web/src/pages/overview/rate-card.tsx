import { Info } from "lucide-react";
import { useNavigate } from "react-router";
import type { Overview } from "../../../../shared/api.ts";
import { dayKey } from "../../../../shared/range.ts";
import { RateBars } from "../../charts/rate-bars.tsx";
import type { Axis } from "../../charts/timeline.tsx";
import { useFilters } from "../../lib/filters.ts";
import { count, percent } from "../../lib/format.ts";
import { Button, ButtonLink } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { Change, Figure } from "../../ui/figure.tsx";
import { Dot } from "../../ui/status.tsx";
import { Tooltip } from "../../ui/tooltip.tsx";
import type { RateMetric } from "./metrics.ts";
import styles from "./rate-card.module.css";

/** One rate: where it stands, where it was, and how it moved day by day. */
export function RateCard({
  metric,
  data,
  axis,
}: {
  metric: RateMetric;
  data: Overview;
  axis: Axis;
}) {
  const navigate = useNavigate();
  const { linkTo } = useFilters();
  const { id, label, tone, help, limit, of, gap, missing, better } = metric;
  const now = of(data.totals);
  const before = data.previous && of(data.previous);
  const open = (index: number) => {
    const bucket = data.buckets[index];
    if (!bucket) return;
    const days = { range: null, from: dayKey(bucket.start), to: dayKey(bucket.end - 1) };
    navigate(linkTo("/emails", { ...days, status: id }));
  };

  return (
    <Card>
      <div className={styles.head}>
        <Figure
          label={
            <>
              <Dot tone={tone} />
              {label}
            </>
          }
          value={
            missing ? (
              <span className={styles.missing}>Not reported</span>
            ) : (
              percent(now.part, now.whole)
            )
          }
        >
          {!missing && before && before.whole > 0 && now.whole > 0 && (
            <Change
              by={(now.part / now.whole - before.part / before.whole) * 100}
              unit=" pts"
              better={better}
              before={percent(before.part, before.whole)}
            />
          )}
        </Figure>
        <Tooltip content={help} side="left">
          <Button look="ghost" square aria-label={`About the ${label.toLowerCase()}`}>
            <Info size={15} strokeWidth={1.75} aria-hidden />
          </Button>
        </Tooltip>
      </div>
      <div className={styles.chart}>
        <RateBars
          axis={axis}
          label={label}
          tone={tone}
          rates={data.buckets.map(({ counts }) => of(counts))}
          limit={limit}
          open={open}
        />
      </div>
      <footer className={styles.foot}>
        {missing ? (
          <span>{gap}</span>
        ) : (
          <>
            {gap ? (
              <Tooltip content={gap}>
                <span className={styles.partial}>
                  {count(now.part)} of {count(now.whole)}
                </span>
              </Tooltip>
            ) : (
              <span>
                {count(now.part)} of {count(now.whole)}
              </span>
            )}
            {limit !== undefined && (
              <span className={styles.limit}>Risk from {Number((limit * 100).toFixed(2))}%</span>
            )}
            {now.part > 0 && (
              <ButtonLink look="ghost" to={linkTo("/emails", { status: id })}>
                See them
              </ButtonLink>
            )}
          </>
        )}
      </footer>
    </Card>
  );
}
