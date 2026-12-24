import { percent } from "../../lib/format.ts";
import { Card } from "../../ui/card.tsx";
import { Figure } from "../../ui/figure.tsx";
import { Dot } from "../../ui/status.tsx";
import { judge, VERDICT } from "./health.ts";
import styles from "./rate-scale.module.css";

/** A rate on a scale that ends well past where trouble starts, so its distance is visible. */
export function RateScale({
  label,
  part,
  whole,
  limits,
  note,
}: {
  label: string;
  part: number;
  whole: number;
  limits: { watch: number; risk: number };
  note?: string;
}) {
  const rate = whole === 0 ? 0 : part / whole;
  const { tone } = VERDICT[judge(rate, limits)];
  const place = (value: number) => `${Math.min(100, (value / (limits.risk * 2)) * 100)}%`;
  return (
    <Card className={styles.scale}>
      <Figure
        label={
          <>
            <Dot tone={tone} />
            {label}
          </>
        }
        value={percent(part, whole)}
      />
      <div className={styles.track} data-tone={tone} aria-hidden>
        {rate > 0 && <span className={styles.fill} style={{ width: place(rate) }} />}
        <span className={styles.limit} style={{ left: place(limits.risk) }}>
          <span>Risk from {Number((limits.risk * 100).toFixed(2))}%</span>
        </span>
      </div>
      <p>{note}</p>
    </Card>
  );
}
