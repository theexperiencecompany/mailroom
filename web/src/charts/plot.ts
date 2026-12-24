export type Point = [x: number, y: number];

export interface Scale {
  top: number;
  /** From zero to the top, evenly spaced. */
  ticks: number[];
}

const GAPS = 4;
const ROUND = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

function roundUp(rough: number, whole: boolean): number {
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = ROUND.map((factor) => factor * magnitude).find(
    (value) => value >= rough * 0.999 && (!whole || Number.isInteger(value)),
  );
  return step ?? Math.ceil(rough);
}

const scaleOf = (step: number): Scale => ({
  top: step * GAPS,
  ticks: Array.from({ length: GAPS + 1 }, (_, index) => step * index),
});

/** Round whole numbers that hold the largest count. */
export const countScale = (largest: number): Scale =>
  scaleOf(roundUp(Math.max(GAPS, largest) / GAPS, true));

/** Round percentages that hold the largest rate, and always show the limit when there is one. */
export function rateScale(largest: number, limit = 0): Scale {
  const wanted = Math.max(largest * 100, limit * 100 * 1.6, 0.04);
  const step = Math.min(25, roundUp(wanted / GAPS, false));
  return scaleOf(step / 100);
}

/**
 * One curve per step between points. It never rises above or dips below the days it joins, so a
 * quiet day next to a busy one is not drawn as less than nothing.
 */
export function curves(points: Point[]): string[] {
  const steps = points.slice(1).map(([x, y], index) => {
    const [fromX, fromY] = points[index] as Point;
    return { width: x - fromX, slope: (y - fromY) / (x - fromX) };
  });
  const tangent = (at: number): number => {
    const before = steps[at - 1];
    const after = steps[at];
    if (!before || !after) return (before ?? after)?.slope ?? 0;
    if (before.slope * after.slope <= 0) return 0;
    const a = 2 * after.width + before.width;
    const b = after.width + 2 * before.width;
    return (a + b) / (a / before.slope + b / after.slope);
  };
  return steps.map(({ width }, index) => {
    const [x0, y0] = points[index] as Point;
    const [x1, y1] = points[index + 1] as Point;
    const third = width / 3;
    const numbers = [
      x0 + third,
      y0 + tangent(index) * third,
      x1 - third,
      y1 - tangent(index + 1) * third,
      x1,
      y1,
    ];
    return `C${numbers.map((value) => value.toFixed(2)).join(" ")}`;
  });
}
