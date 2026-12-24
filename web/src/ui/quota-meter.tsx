import type { QuotaWindow } from "../../../shared/api.ts";
import { count, exact } from "../lib/format.ts";
import styles from "./quota-meter.module.css";
import { Tooltip } from "./tooltip.tsx";

/** How much of a sending limit is used. The bar turns amber near the limit and red at it. */
export function QuotaMeter({ quota }: { quota: QuotaWindow }) {
  const { used, allowed, resetsAt } = quota;
  if (allowed === null) return <span>{count(used)}</span>;
  const share = Math.min(1, used / allowed);
  const state = share >= 1 ? "full" : share >= 0.8 ? "near" : "fine";
  const meter = (
    <span className={styles.meter}>
      {count(used)} of {count(allowed)}
      <span className={styles.track} data-state={state} aria-hidden>
        <span style={{ width: `${share * 100}%` }} />
      </span>
    </span>
  );
  return resetsAt ? (
    <Tooltip content={`Starts again ${exact(resetsAt).local}`}>{meter}</Tooltip>
  ) : (
    meter
  );
}
