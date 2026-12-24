import { expect, test } from "vitest";
import type { BouncedDomain, Counts, Overview } from "../shared/api.ts";
import { dayStart } from "../shared/range.ts";
import { findings } from "../web/src/pages/overview/findings.ts";

const counts = (over: Partial<Counts>): Counts => ({
  sent: 0,
  delivered: 0,
  opened: 0,
  clicked: 0,
  complained: 0,
  bounced: 0,
  pending: 0,
  suppressed: 0,
  failed: 0,
  testSent: 0,
  testBounced: 0,
  openBase: 0,
  clickBase: 0,
  ...over,
});

const domain = (over: Partial<BouncedDomain>): BouncedDomain => ({
  domain: "mail.example",
  test: false,
  count: 14,
  addresses: 6,
  sent: 18,
  reasons: [{ reason: "unknown", count: 14 }],
  series: [],
  ...over,
});

const overview = (totals: Partial<Counts>, domains: BouncedDomain[] = []): Overview => ({
  unit: "day",
  buckets: ["2026-12-04", "2026-12-05"].map((day, index) => ({
    start: dayStart(day),
    end: dayStart(day, 1),
    counts: counts({ testBounced: index === 1 ? 115 : 16 }),
    sentBy: {},
  })),
  totals: counts(totals),
  previous: null,
  byConnection: [],
  bounces: { total: 0, domains, reasons: [], more: { domains: 0, bounces: 0 } },
});

test("test mail is named first, with its worst day and the rate without it", () => {
  const data = overview({
    sent: 2000,
    delivered: 1840,
    bounced: 160,
    testSent: 131,
    testBounced: 131,
  });
  const [first] = findings(data, []);
  expect(first?.title).toContain("131 of 160 bounces");
  expect(first?.text).toMatch(/115 of them came on .*(December 5|5 December)/);
  expect(first?.text).toContain("1.6% of your email bounced");
  expect(first?.text).not.toContain("None since");
});

test("says so when no test mail has bounced for a week", () => {
  const data = overview({ sent: 2000, bounced: 160, testSent: 131, testBounced: 131 });
  const quiet = Array.from({ length: 7 }, (_, index) => ({
    start: dayStart("2026-12-06", index),
    end: dayStart("2026-12-06", index + 1),
    counts: counts({}),
    sentBy: {},
  }));
  const text = (days: number) =>
    findings({ ...data, buckets: [...data.buckets, ...quiet.slice(0, days)] }, [])[0]?.text;
  expect(text(6)).not.toContain("None since");
  expect(text(7)).toMatch(/None since .*(December 5|5 December)\./);
});

test("names a real domain that turns most mail away, and not a test one", () => {
  const data = overview({ sent: 100, delivered: 86, bounced: 14 }, [
    domain({ domain: "staging.local", test: true, count: 50, sent: 50 }),
    domain({}),
  ]);
  expect(findings(data, []).map(({ title, text }) => [title, text])).toEqual([
    [
      "mail.example sends most of your email back",
      "14 of 18 emails bounced, and no reason was given.",
    ],
  ]);
});

test("one address that keeps bouncing is not blamed on its whole domain", () => {
  const data = overview({ sent: 1000, bounced: 14 }, [domain({ addresses: 1 })]);
  expect(findings(data, [])[0]?.title).toBe("One address at mail.example keeps bouncing");
});

test("says nothing when nothing is wrong", () => {
  const data = overview({ sent: 1000, delivered: 990, bounced: 10, testBounced: 1 }, [
    domain({ count: 2, sent: 500 }),
  ]);
  expect(findings(data, [])).toEqual([]);
});
