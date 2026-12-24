import { expect, test } from "vitest";
import type { Counts } from "../shared/api.ts";
import { burstOf, outcomeSeries } from "../web/src/charts/outcomes.ts";
import { countScale, curves, type Point, rateScale } from "../web/src/charts/plot.ts";

const bucket = (over: Partial<Counts>) => ({
  counts: { sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, ...over } as Counts,
});

test.each([0, 1, 7, 68, 198, 999, 40_000, 2_000_000])(
  "a scale for %i holds it, in whole round steps, without wasting half the plot",
  (largest) => {
    const { top, ticks } = countScale(largest);
    expect(top).toBeGreaterThanOrEqual(largest);
    expect(ticks).toHaveLength(5);
    expect(ticks.every(Number.isInteger)).toBe(true);
    expect(ticks.at(-1)).toBe(top);
    if (largest > 4) expect(top).toBeLessThan(largest * 2.5);
  },
);

test("a rate's scale always shows its limit, and never runs past 100%", () => {
  expect(rateScale(0.001, 0.04).top).toBeGreaterThan(0.04);
  expect(rateScale(0, 0.0008).top).toBeGreaterThan(0.0008);
  expect(rateScale(0.62).top).toBeGreaterThanOrEqual(0.62);
  expect(rateScale(1).top).toBe(1);
});

test("a line passes through every day and never dips under a quiet one", () => {
  const points: Point[] = [
    [0, 100],
    [10, 100],
    [20, 4],
    [30, 100],
    [40, 98],
  ];
  const steps = curves(points).map((step) => step.slice(1).split(" ").map(Number));
  expect(steps.map((numbers) => numbers.slice(4))).toEqual(points.slice(1));
  // A curve stays inside the box of its control points, so these bound the drawn line.
  for (const [, y1 = 0, , y2 = 0] of steps) {
    expect(Math.max(y1, y2)).toBeLessThanOrEqual(100);
    expect(Math.min(y1, y2)).toBeGreaterThanOrEqual(4);
  }
});

test("an outcome nobody had is left out instead of drawn along the floor", () => {
  const series = outcomeSeries([bucket({ delivered: 9, opened: 3 }), bucket({ delivered: 4 })]);
  expect(series.map(({ key, values }) => [key, values])).toEqual([
    ["delivered", [9, 4]],
    ["opened", [3, 0]],
  ]);
});

test("opens and clicks are a share of delivered email, as on their rate cards", () => {
  const day = bucket({ sent: 79, delivered: 75, opened: 22, clicked: 2, bounced: 4 });
  Object.assign(day.counts, { openBase: 61, clickBase: 58 });
  expect(outcomeSeries([day]).map(({ key, wholes }) => [key, wholes])).toEqual([
    ["delivered", [79]],
    ["opened", [61]],
    ["clicked", [58]],
    ["bounced", [79]],
  ]);
});

test("a day is only named when a large share of all bounces fell on it", () => {
  const days = (...bounced: number[]) => bounced.map((value) => bucket({ bounced: value }));
  expect(burstOf(days(2, 115, 16))).toEqual({ index: 1, bounced: 115 });
  expect(burstOf(days(3, 9, 2))).toBeNull();
  expect(burstOf(days(30, 30, 30, 30, 30))).toBeNull();
});
