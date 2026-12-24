import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Connection, Overview } from "../../../../shared/api.ts";
import { dayKey } from "../../../../shared/range.ts";
import { AreaChart } from "../../charts/area-chart.tsx";
import { DetailRow } from "../../charts/frame.tsx";
import { burstOf, outcomeSeries, providerSeries } from "../../charts/outcomes.ts";
import type { Axis } from "../../charts/timeline.tsx";
import { useFilters } from "../../lib/filters.ts";
import { count, percent } from "../../lib/format.ts";
import { Card } from "../../ui/card.tsx";
import { Change, Figure } from "../../ui/figure.tsx";
import { Segmented } from "../../ui/segmented.tsx";
import { Dot } from "../../ui/status.tsx";
import styles from "./volume-card.module.css";

type Split = "outcome" | "provider";

/** How much was sent, how much arrived, and when. */
export function VolumeCard({
  data,
  axis,
  connections,
}: {
  data: Overview;
  axis: Axis;
  connections: Connection[];
}) {
  const navigate = useNavigate();
  const { linkTo } = useFilters();
  const [split, setSplit] = useState<Split>("outcome");
  const [highlight, setHighlight] = useState<string | null>(null);
  const { totals, previous, buckets } = data;
  const byOutcome = split === "outcome";
  const series = byOutcome ? outcomeSeries(buckets) : providerSeries(buckets, connections);
  const burst = byOutcome ? burstOf(buckets) : null;
  const known = connections
    .map(({ oldestMessage }) => oldestMessage)
    .filter((at): at is number => at !== null);

  const linkFor = (key: string) =>
    linkTo("/emails", byOutcome ? { status: key } : { connection: key });
  const open = (index: number) => {
    const bucket = buckets[index];
    if (!bucket) return;
    const days = { range: null, from: dayKey(bucket.start), to: dayKey(bucket.end - 1) };
    navigate(linkTo("/emails", days));
  };

  return (
    <Card>
      <div className={styles.head}>
        <div className={styles.figures}>
          <Figure label="Emails sent" value={count(totals.sent)}>
            {previous && previous.sent > 0 && (
              <Change
                by={(totals.sent / previous.sent - 1) * 100}
                unit="%"
                before={count(previous.sent)}
              />
            )}
          </Figure>
          <Figure label="Delivered" value={percent(totals.delivered, totals.sent)}>
            {previous && previous.sent > 0 && (
              <Change
                by={(totals.delivered / totals.sent - previous.delivered / previous.sent) * 100}
                unit=" pts"
                better="up"
                before={percent(previous.delivered, previous.sent)}
              />
            )}
          </Figure>
        </div>
        {connections.length > 1 && (
          <Segmented<Split>
            label="Split the chart by"
            value={split}
            options={[
              { value: "outcome", label: "Outcome" },
              { value: "provider", label: "Provider" },
            ]}
            onChange={setSplit}
          />
        )}
      </div>
      <div className={styles.chart}>
        <AreaChart
          key={split}
          axis={axis}
          series={series}
          highlight={highlight}
          historyFrom={known.length > 0 ? Math.min(...known) : null}
          note={
            burst && {
              index: burst.index,
              value: burst.bounced,
              text: `${count(burst.bounced)} bounced`,
            }
          }
          open={open}
          details={(index) => {
            const sent = buckets[index]?.counts.sent ?? 0;
            return (
              <>
                <DetailRow color="var(--ink-3)" label="Sent" value={count(sent)} note="" />
                {series.map(({ key, label, color, values, wholes }) => (
                  <DetailRow
                    key={key}
                    color={color}
                    label={label}
                    value={count(values[index] ?? 0)}
                    note={percent(values[index] ?? 0, wholes[index] ?? 0)}
                  />
                ))}
              </>
            );
          }}
        />
      </div>
      <ul className={styles.legend}>
        {series.map(({ key, label, color, values }) => (
          <li key={key}>
            <Link
              to={linkFor(key)}
              onPointerEnter={() => setHighlight(key)}
              onPointerLeave={() => setHighlight(null)}
              onFocus={() => setHighlight(key)}
              onBlur={() => setHighlight(null)}
            >
              <Dot color={color} />
              {label}
              <span className={styles.total}>
                {count(values.reduce((sum, value) => sum + value, 0))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
