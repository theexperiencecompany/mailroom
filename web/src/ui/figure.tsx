import { ArrowDown, ArrowUp } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./figure.module.css";
import { Tooltip } from "./tooltip.tsx";

/** One number worth reading from across the room, and the words that make it mean something. */
export function Figure({
  label,
  value,
  children,
}: {
  label: ReactNode;
  value: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={styles.figure}>
      <span className={styles.label}>{label}</span>
      <span className={styles.line}>
        <strong className={styles.value}>{value}</strong>
        {children && <span className={styles.aside}>{children}</span>}
      </span>
    </div>
  );
}

/** How far a number moved since the period before, and whether that is good news. */
export function Change({
  by,
  unit,
  better,
  before,
}: {
  by: number;
  unit: "%" | " pts";
  better?: "up" | "down";
  before: string;
}) {
  const size = Math.abs(by) < 10 ? Math.abs(by).toFixed(1) : Math.abs(by).toFixed(0);
  const still = Number(size) === 0;
  const up = by > 0;
  const good = better === undefined || still ? undefined : (better === "up") === up;
  const Arrow = up ? ArrowUp : ArrowDown;
  return (
    <Tooltip content={`${before} in the period before`} side="bottom">
      <span className={styles.change} data-good={good}>
        {!still && <Arrow size={12} strokeWidth={2.25} aria-label={up ? "Up" : "Down"} />}
        {still ? "No change" : `${size}${unit}`}
      </span>
    </Tooltip>
  );
}
