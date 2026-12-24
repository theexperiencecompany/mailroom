import { type ReactNode, useCallback, useState } from "react";
import { period, tick } from "../lib/format.ts";
import styles from "./frame.module.css";
import type { Scale } from "./plot.ts";
import { type Axis, axisKeys } from "./timeline.tsx";

/** Room on the right for the scale's numbers. */
export const GUTTER = 44;
const LABELS = 28;

/** Where each bucket sits across the plot, from 0 to 1. */
export type Placement = (index: number, count: number) => number;
/** Lines run edge to edge. */
export const onEdges: Placement = (index, count) => (count < 2 ? 0.5 : index / (count - 1));
/** Bars need their own width, so they stand in the middle of it. */
export const inSlots: Placement = (index, count) => (index + 0.5) / count;

/**
 * What every chart shares: the grid, the scale, the dates, the lit day and its details. All the
 * charts on a page light up the same day, and only the one being pointed at says more.
 */
export function Frame({
  axis,
  scale,
  height,
  place,
  label,
  formatTick,
  open,
  details,
  limit,
  children,
}: {
  axis: Axis;
  scale: Scale;
  height: number;
  place: Placement;
  /** What the chart shows, for screen readers. */
  label: string;
  formatTick: (value: number) => string;
  open?: (index: number) => void;
  details: (index: number) => ReactNode;
  limit?: number;
  children: (size: { width: number; height: number; y: (value: number) => number }) => ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const [here, setHere] = useState(false);
  const measure = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth - GUTTER));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { buckets, unit, active } = axis;
  const y = (value: number) => (1 - value / scale.top) * height;
  const every = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(width / 104))));
  const slot = buckets.length < 2 ? 1 : place(1, buckets.length) - place(0, buckets.length);
  const at = active === null ? 0 : place(active, buckets.length);
  const day = active === null ? undefined : buckets[active];
  const keys = axisKeys(axis, (index) => open?.(index));

  const point = (event: React.PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / width;
    const nearest = buckets.reduce((best, _, index) => {
      const gap = Math.abs(place(index, buckets.length) - share);
      return gap < Math.abs(place(best, buckets.length) - share) ? index : best;
    }, 0);
    setHere(true);
    axis.setActive(nearest);
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a chart is not a fieldset
    <div
      ref={measure}
      className={styles.frame}
      style={{ height: height + LABELS }}
      role="group"
      aria-label={`${label}. Use the arrow keys to read each day.`}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys move along the days
      tabIndex={0}
      onKeyDown={(event) => {
        setHere(true);
        keys(event);
      }}
      onBlur={() => axis.setActive(null)}
      onPointerMove={point}
      onPointerLeave={() => {
        setHere(false);
        axis.setActive(null);
      }}
      onClick={() => active !== null && open?.(active)}
      data-opens={open ? "" : undefined}
    >
      {width > 0 && (
        <>
          {day && (
            <span
              className={styles.band}
              style={{
                width: Math.max(2, slot * width),
                height,
                translate: `${at * width}px 0`,
              }}
              aria-hidden
            />
          )}
          <svg className={styles.plot} width={width} height={height} aria-hidden>
            {scale.ticks.map((value) => (
              <line
                key={value}
                className={value === 0 ? styles.floor : styles.grid}
                x2={width}
                y1={Math.round(y(value)) + (value === 0 ? -0.5 : 0.5)}
                y2={Math.round(y(value)) + (value === 0 ? -0.5 : 0.5)}
              />
            ))}
            {children({ width, height, y })}
            {limit !== undefined && (
              <line className={styles.limit} x2={width} y1={y(limit)} y2={y(limit)} />
            )}
          </svg>
          {scale.ticks.map((value) => (
            <span key={value} className={styles.tick} style={{ top: y(value) }} aria-hidden>
              {formatTick(value)}
            </span>
          ))}
          {buckets.map(({ start }, index) => {
            const back = buckets.length - 1 - index;
            if (back % every !== 0) return null;
            return (
              <span
                key={start}
                className={styles.date}
                style={{ left: place(index, buckets.length) * width, top: height }}
                data-active={active === index || undefined}
                aria-hidden
              >
                {tick(start, unit)}
              </span>
            );
          })}
          {here && day && active !== null && (
            <div
              className={styles.details}
              style={{
                left: at * width,
                translate: at > 0.62 ? "calc(-100% - 18px) 0" : "18px 0",
              }}
            >
              <strong>{period(day.start, day.end, unit)}</strong>
              {details(active)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** One line of a chart's details: its colour, its name, its number. */
export function DetailRow({
  color,
  label,
  value,
  note,
}: {
  color: string;
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <span className={styles.detail}>
      <span className={styles.key} style={{ background: color }} />
      <span>{label}</span>
      <span className={styles.value}>{value}</span>
      {note && <span className={styles.note}>{note}</span>}
    </span>
  );
}
