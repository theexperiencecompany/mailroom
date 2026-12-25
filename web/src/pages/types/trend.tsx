import styles from "./trend.module.css";

const HEIGHT = 24;
const SHORTEST = 2;

/** How much was sent per day, small enough for a table row. Each row has its own scale. */
export function Trend({ series }: { series: number[] }) {
  const most = Math.max(...series, 1);
  return (
    <span className={styles.trend} style={{ height: HEIGHT }} aria-hidden>
      {series.map((value, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a bar is its place on the axis
          key={index}
          data-none={value === 0 || undefined}
          style={{ height: Math.max(SHORTEST, Math.sqrt(value / most) * HEIGHT) }}
        />
      ))}
    </span>
  );
}
