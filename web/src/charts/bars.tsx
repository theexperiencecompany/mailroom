import type { CSSProperties } from "react";
import type { Tone } from "../ui/tile.tsx";
import styles from "./bars.module.css";
import { inSlots } from "./frame.tsx";
import type { Axis } from "./timeline.tsx";

const THINNEST = 2;
const THICKEST = 6;

/** One thin bar per bucket, for the inside of a frame. */
export function Bars({
  axis,
  tone,
  values,
  width,
  height,
  y,
}: {
  axis: Axis;
  tone: Tone;
  values: number[];
  width: number;
  height: number;
  y: (value: number) => number;
}) {
  const slot = width / values.length;
  const thick = Math.min(THICKEST, Math.max(THINNEST, Math.round(slot * 0.2)));
  return (
    <g data-tone={tone} className={styles.bars}>
      {values.map((value, index) => {
        const top = Math.min(y(value), height - 2);
        return (
          value > 0 && (
            <rect
              key={axis.buckets[index]?.start}
              x={inSlots(index, values.length) * width - thick / 2}
              y={top}
              width={thick}
              height={height - top}
              rx={thick / 2}
              style={{ "--order": index / values.length } as CSSProperties}
              data-dim={(axis.active !== null && axis.active !== index) || undefined}
            />
          )
        );
      })}
    </g>
  );
}
