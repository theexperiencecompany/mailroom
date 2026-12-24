import { type KeyboardEvent, type ReactNode, useState } from "react";
import type { Bucket, Unit } from "../../../shared/range.ts";
import { tick } from "../lib/format.ts";
import styles from "./timeline.module.css";

export interface Axis {
  unit: Unit;
  buckets: Bucket[];
  /** The bar being pointed at. Every row on the axis lights up the same moment. */
  active: number | null;
  setActive: (index: number | null) => void;
}

export function useAxis(unit: Unit, buckets: Bucket[]): Axis {
  const [active, setActive] = useState<number | null>(null);
  const inRange = active !== null && active < buckets.length ? active : null;
  return { unit, buckets, active: inRange, setActive };
}

/** One row on a shared time axis: a label, a plot with a column per bucket, and a total. */
export function TimelineRow({
  label,
  total,
  children,
  className = "",
}: {
  label: ReactNode;
  total?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`${styles.row} ${className}`}>
      <div className={styles.label}>{label}</div>
      <div className={styles.plot}>{children}</div>
      <div className={styles.total}>{total}</div>
    </div>
  );
}

/** Lays children out one per bucket, and marks the active one from top to bottom. */
export function Columns({
  axis,
  render,
  className = "",
}: {
  axis: Axis;
  render: (bucket: Bucket, index: number) => ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`${styles.columns} ${className}`}
      style={{ gridTemplateColumns: `repeat(${axis.buckets.length}, minmax(0, 1fr))` }}
      onPointerLeave={() => axis.setActive(null)}
    >
      {axis.buckets.map((bucket, index) => (
        <div
          key={bucket.start}
          className={styles.column}
          data-active={axis.active === index || undefined}
          onPointerEnter={() => axis.setActive(index)}
        >
          {render(bucket, index)}
        </div>
      ))}
    </div>
  );
}

/** Dates under the plot, counted back from the newest so today is always named. */
export function AxisLabels({ axis }: { axis: Axis }) {
  const { buckets, unit } = axis;
  const every = Math.max(1, Math.ceil(buckets.length / 7));
  return (
    <div
      className={`${styles.columns} ${styles.ticks}`}
      style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
      aria-hidden
    >
      {buckets.map(({ start }, index) => {
        const back = buckets.length - 1 - index;
        return (
          <span key={start} data-active={axis.active === index || undefined}>
            {back % every === 0 && (
              <span className={styles.tick} data-minor={(back / every) % 2 === 1 || undefined}>
                {tick(start, unit)}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

/** Left and right move along the bars, Enter opens the one in focus. */
export function axisKeys(axis: Axis, open: (index: number) => void) {
  return (event: KeyboardEvent) => {
    const last = axis.buckets.length - 1;
    const at = axis.active ?? last;
    const moves: Record<string, number> = {
      ArrowLeft: axis.active === null ? last : Math.max(0, at - 1),
      ArrowRight: axis.active === null ? last : Math.min(last, at + 1),
      Home: 0,
      End: last,
    };
    const next = moves[event.key];
    if (next !== undefined) {
      event.preventDefault();
      axis.setActive(next);
    } else if (event.key === "Enter" && axis.active !== null) {
      event.preventDefault();
      open(axis.active);
    } else if (event.key === "Escape") {
      axis.setActive(null);
    }
  };
}
