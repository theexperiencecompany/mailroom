import { type ReactNode, useId } from "react";
import { count, day } from "../lib/format.ts";
import styles from "./area-chart.module.css";
import { Frame, onEdges } from "./frame.tsx";
import type { Series } from "./outcomes.ts";
import { countScale, curves, type Point } from "./plot.ts";
import type { Axis } from "./timeline.tsx";

const HEIGHT = 288;

/** Volume over time, one lit line per outcome. */
export function AreaChart({
  axis,
  series,
  highlight,
  historyFrom,
  note,
  open,
  details,
}: {
  axis: Axis;
  series: Series[];
  /** Dims every other line. */
  highlight: string | null;
  /** The first moment we have mail from. Before it, nothing is known. */
  historyFrom: number | null;
  /** A day worth naming, at the height it reached. */
  note: { index: number; value: number; text: string } | null;
  open: (index: number) => void;
  details: (index: number) => ReactNode;
}) {
  const id = useId();
  const { buckets, active } = axis;
  const scale = countScale(Math.max(0, ...series.flatMap(({ values }) => values)));
  // Today is not over, so its number is still going to grow.
  const unfinished = (buckets.at(-1)?.end ?? 0) > Date.now();
  const known = buckets.findIndex(({ end }) => historyFrom !== null && end > historyFrom);
  const unknown = historyFrom !== null && known > buckets.length * 0.1 ? known : 0;

  return (
    <Frame
      axis={axis}
      scale={scale}
      height={HEIGHT}
      place={onEdges}
      label="Emails over time"
      formatTick={count}
      open={open}
      details={details}
    >
      {({ width, height, y }) => {
        const x = (index: number) => onEdges(index, buckets.length) * width;
        return (
          <>
            <defs>
              {series.map(({ key, color, values }) => (
                <linearGradient
                  key={key}
                  id={`${id}${key}`}
                  gradientUnits="userSpaceOnUse"
                  x1="0"
                  x2="0"
                  y1={y(Math.max(...values))}
                  y2={height}
                >
                  <stop offset="0" stopColor={color} stopOpacity="0.3" />
                  <stop offset="0.55" stopColor={color} stopOpacity="0.09" />
                  <stop offset="1" stopColor={color} stopOpacity="0" />
                </linearGradient>
              ))}
              <pattern id={`${id}unknown`} width="7" height="7" patternUnits="userSpaceOnUse">
                <path d="M-1 8L8 -1" className={styles.hatch} />
              </pattern>
            </defs>
            {unknown > 0 && (
              <rect width={x(unknown)} height={height} fill={`url(#${id}unknown)`}>
                <title>{historyFrom && `No history before ${day(historyFrom)}`}</title>
              </rect>
            )}
            <g className={styles.reveal}>
              {series.map(({ key, color, values }) => {
                const points = values.map((value, index): Point => [x(index), y(value)]);
                const [first, last] = [points[0], points.at(-1)];
                if (!first || !last) return null;
                const steps = curves(points);
                const done = unfinished ? steps.slice(0, -1) : steps;
                const turn = points[done.length] ?? last;
                const start = `M${first[0]} ${first[1]}`;
                return (
                  <g
                    key={key}
                    className={styles.series}
                    data-dim={(highlight !== null && highlight !== key) || undefined}
                    style={{ color }}
                  >
                    <path
                      d={`${start}${steps.join("")}L${last[0]} ${height}L${first[0]} ${height}Z`}
                      fill={`url(#${id}${key})`}
                    />
                    <path d={start + done.join("")} className={styles.line} />
                    {unfinished && steps.length > 0 && (
                      <path
                        d={`M${turn[0]} ${turn[1]}${steps.at(-1)}`}
                        className={styles.unfinished}
                      />
                    )}
                    {active !== null && points[active] && (
                      <circle
                        cx={points[active][0]}
                        cy={points[active][1]}
                        r="3.5"
                        className={styles.point}
                      />
                    )}
                  </g>
                );
              })}
            </g>
            {note && active === null && (
              <g className={styles.note} transform={`translate(${x(note.index)} ${y(note.value)})`}>
                <circle r="3" />
                <text y="-12" textAnchor="middle">
                  {note.text}
                </text>
              </g>
            )}
          </>
        );
      }}
    </Frame>
  );
}
