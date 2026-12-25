import { count, percent } from "../lib/format.ts";
import type { Tone } from "../ui/tile.tsx";
import { Bars } from "./bars.tsx";
import { DetailRow, Frame, inSlots } from "./frame.tsx";
import { rateScale } from "./plot.ts";
import type { Axis } from "./timeline.tsx";

const HEIGHT = 176;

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
      {(plot) => <Bars axis={axis} tone={tone} values={rates.map(share)} {...plot} />}
    </Frame>
  );
}
