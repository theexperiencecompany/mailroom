import type { CSSProperties } from "react";
import { count, percent } from "../lib/format.ts";
import type { Tone } from "../ui/tile.tsx";
import { DetailRow, Frame, inSlots } from "./frame.tsx";
import { rateScale } from "./plot.ts";
import styles from "./rate-bars.module.css";
import type { Axis } from "./timeline.tsx";

const HEIGHT = 176;
const THINNEST = 2;
const THICKEST = 6;

export interface Rate {
  part: number;
  whole: number;
}

const share = ({ part, whole }: Rate) => (whole === 0 ? 0 : part / whole);

/** One rate, day by day, and the line it should stay under. */
export function RateBars({
  axis,
  label,
  tone,
  rates,
  limit,
  open,
}: {
  axis: Axis;
  label: string;
  tone: Tone;
  rates: Rate[];
  limit?: number;
  open: (index: number) => void;
}) {
  const scale = rateScale(Math.max(0, ...rates.map(share)), limit);
  return (
    <Frame
      axis={axis}
      scale={scale}
      height={HEIGHT}
      place={inSlots}
      label={label}
      formatTick={(value) => `${Number((value * 100).toFixed(2))}%`}
      limit={limit}
      open={open}
      details={(index) => {
        const rate = rates[index];
        if (!rate) return null;
        return (
          <DetailRow
            color={`var(--${tone})`}
            label={
              rate.whole === 0 ? "Nothing sent" : `${count(rate.part)} of ${count(rate.whole)}`
            }
            value={rate.whole === 0 ? "" : percent(rate.part, rate.whole)}
          />
        );
      }}
    >
      {({ width, height, y }) => {
        const slot = width / rates.length;
        const thick = Math.min(THICKEST, Math.max(THINNEST, Math.round(slot * 0.2)));
        return (
          <g data-tone={tone} className={styles.bars}>
            {rates.map((rate, index) => {
              const top = Math.min(y(share(rate)), height - 2);
              return (
                rate.part > 0 && (
                  <rect
                    key={axis.buckets[index]?.start}
                    x={inSlots(index, rates.length) * width - thick / 2}
                    y={top}
                    width={thick}
                    height={height - top}
                    rx={thick / 2}
                    style={{ "--order": index / rates.length } as CSSProperties}
                    data-dim={(axis.active !== null && axis.active !== index) || undefined}
                  />
                )
              );
            })}
          </g>
        );
      }}
    </Frame>
  );
}
