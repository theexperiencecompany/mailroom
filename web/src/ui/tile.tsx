import type { LucideIcon } from "lucide-react";
import styles from "./tile.module.css";

export type Tone = "green" | "blue" | "violet" | "red" | "amber" | "slate";

/** A small lit window: the colour says how it went, the glyph says what it is. */
export function Tile({
  icon: Icon,
  tone,
  size = "row",
}: {
  icon: LucideIcon;
  tone: Tone;
  size?: "row" | "hero";
}) {
  return (
    <span className={`${styles.tile} ${styles[size]}`} data-tone={tone} aria-hidden>
      <span className={styles.glass}>
        <Icon size={size === "hero" ? 30 : 15} strokeWidth={size === "hero" ? 1.6 : 1.9} />
      </span>
    </span>
  );
}
