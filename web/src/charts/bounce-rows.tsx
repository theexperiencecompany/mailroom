import { Link } from "react-router";
import type { BounceReport } from "../../../shared/api.ts";
import { BOUNCE_REASONS } from "../../../shared/bounce.ts";
import { count, plural, tick } from "../lib/format.ts";
import { Badge } from "../ui/status.tsx";
import { Tooltip, Truncated } from "../ui/tooltip.tsx";
import styles from "./bounce-rows.module.css";
import { type Axis, AxisLabels, Columns, TimelineRow } from "./timeline.tsx";

const TALLEST = 32;
const SHORTEST = 6;

/** One row per bouncing domain, on the same days as the charts above. */
export function BounceRows({
  report,
  axis,
  linkTo,
}: {
  report: BounceReport;
  axis: Axis;
  linkTo: (changes: Record<string, string | null>) => string;
}) {
  const most = Math.max(1, ...report.domains.flatMap(({ series }) => series));
  const day = axis.active === null ? undefined : axis.buckets[axis.active];
  return (
    <div className={styles.rows}>
      <TimelineRow
        className={styles.head}
        label="Domain"
        total={day ? tick(day.start, axis.unit) : "Total"}
      >
        <AxisLabels axis={axis} />
      </TimelineRow>
      {report.domains.map(({ domain, test, count: total, sent, reasons, series }) => {
        const main = reasons[0]?.reason ?? "unknown";
        const others =
          reasons.length > 1 ? `, and ${plural(reasons.length - 1, "other reason")}` : "";
        const shown = axis.active === null ? total : (series[axis.active] ?? 0);
        return (
          <Link
            key={domain}
            to={linkTo({ status: "bounced", recipient: domain })}
            className={styles.link}
            aria-label={`${domain}: ${count(total)} of ${count(sent)} bounced. ${BOUNCE_REASONS[main]}`}
          >
            <TimelineRow
              className={styles.row}
              label={
                <>
                  <span className={styles.domain}>
                    <Truncated text={domain} className={styles.name} />
                    {test && (
                      <Tooltip content="A reserved name that can never receive mail">
                        <span>
                          <Badge tone="slate">Test</Badge>
                        </span>
                      </Tooltip>
                    )}
                  </span>
                  <Truncated text={`${BOUNCE_REASONS[main]}${others}`} className={styles.reason} />
                </>
              }
              total={
                <Tooltip content={`${count(total)} of ${plural(sent, "email")} bounced`}>
                  <span data-none={shown === 0 || undefined}>{count(shown)}</span>
                </Tooltip>
              }
            >
              <Columns
                axis={axis}
                render={(_, index) => (
                  <span
                    className={styles.pill}
                    data-none={!series[index] || undefined}
                    style={{ height: series[index] ? heightOf(series[index], most) : undefined }}
                  />
                )}
              />
            </TimelineRow>
          </Link>
        );
      })}
    </div>
  );
}

/** By square root, so a single bounce still shows next to a burst of a hundred. */
const heightOf = (value: number, most: number) =>
  Math.max(SHORTEST, Math.sqrt(value / most) * TALLEST);
