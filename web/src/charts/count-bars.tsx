import { count } from "../lib/format.ts";
import type { Tone } from "../ui/tile.tsx";
import { Bars } from "./bars.tsx";
import { DetailRow, Frame, inSlots } from "./frame.tsx";
import { countScale } from "./plot.ts";
import type { Axis } from "./timeline.tsx";

const HEIGHT = 176;

/** How many of one thing there were, day by day. */
export function CountBars({
  axis,
  label,
  tone,
  values,
}: {
  axis: Axis;
  label: string;
  tone: Tone;
  values: number[];
}) {
  return (
    <Frame
      axis={axis}
      scale={countScale(Math.max(0, ...values))}
      height={HEIGHT}
      place={inSlots}
      label={label}
      formatTick={count}
      details={(index) => (
        <DetailRow color={`var(--${tone})`} label={label} value={count(values[index] ?? 0)} />
      )}
    >
      {(plot) => <Bars axis={axis} tone={tone} values={values} {...plot} />}
    </Frame>
  );
}
