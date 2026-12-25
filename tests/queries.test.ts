import { beforeAll, describe, expect, test } from "vitest";
import { listConnections } from "../server/connections.ts";
import { createDemoWorkspace } from "../server/demo/workspace.ts";
import { bouncesView } from "../server/queries/bounces.ts";
import { sendingDomains } from "../server/queries/domains.ts";
import { getMessage, listMessages } from "../server/queries/messages.ts";
import { overview } from "../server/queries/overview.ts";
import type { Workspace } from "../server/workspace.ts";
import { parseFilters, STATUS_FILTERS } from "../shared/filters.ts";
import { buckets, dayKey, dayStart } from "../shared/range.ts";

let demo: Workspace;
const now = Date.now();
const filters = (query = "") => parseFilters(new URLSearchParams(query));

beforeAll(async () => {
  demo = await createDemoWorkspace();
  await Promise.all(listConnections(demo).map(({ id }) => demo.engine.sync(id)));
  demo.engine.stop();
});

describe("every number agrees with every other", () => {
  test.each(["", "range=7d", "test=hide", "sender=tidewater.demo", "type=1", "type=none"])(
    "with %j",
    (query) => {
      const {
        totals,
        buckets: bars,
        byConnection,
        bounces,
      } = overview(demo.db, filters(query), now);
      const list = listMessages(demo.db, filters(query), now);
      expect(totals.sent).toBe(list.total);
      expect(totals.sent).toBeGreaterThan(100);
      if (!query) expect(Math.min(totals.suppressed, totals.failed)).toBeGreaterThan(0);
      for (const key of ["delivered", "opened", "clicked", "bounced", "pending"] as const) {
        expect([key, totals[key]]).toEqual([key, list.statuses[key]]);
      }
      expect(list.statuses.opened + list.statuses.unopened).toBe(totals.delivered);
      const { delivered, bounced, pending, suppressed, failed, sent } = totals;
      expect(delivered + bounced + pending + suppressed + failed).toBe(sent);
      expect(bars.reduce((sum, { counts }) => sum + counts.sent, 0)).toBe(sent);
      expect(byConnection.reduce((sum, { counts }) => sum + counts.sent, 0)).toBe(sent);
      expect(bounces.total).toBe(bounced);
      const series = bounces.domains.flatMap((domain) => domain.series);
      expect(series.reduce((sum, count) => sum + count, 0) + bounces.more.bounces).toBe(bounced);
    },
  );

  test.each(STATUS_FILTERS)("choosing %s lists exactly as many as it promised", (status) => {
    const promised = listMessages(demo.db, filters(), now).statuses[status];
    const list = listMessages(demo.db, filters(`status=${status}`), now);
    expect(list.total).toBe(promised);
    expect(list.statuses[status]).toBe(promised);
  });

  test("open rates leave out providers that cannot see opens", () => {
    const { totals, byConnection } = overview(demo.db, filters(), now);
    const blind = listConnections(demo).find(({ provider }) => provider.id === "cloudflare");
    const counts = byConnection.find(({ connectionId }) => connectionId === blind?.id)?.counts;
    expect(counts?.delivered).toBeGreaterThan(50);
    expect(counts?.openBase).toBe(0);
    expect(totals.openBase).toBe(totals.delivered - (counts?.delivered ?? 0));
  });
});

test("search treats % and _ as plain text", () => {
  expect(listMessages(demo.db, filters("q=%25"), now).total).toBe(0);
  expect(listMessages(demo.db, filters("q=gauge"), now).total).toBeGreaterThan(0);
});

test("neighbours walk the same filtered list the email was opened from", () => {
  const bounced = filters("status=bounced");
  const { rows } = listMessages(demo.db, bounced, now);
  const [first, , third, fourth, fifth] = rows;
  const middle = getMessage(demo.db, fourth?.id ?? 0, bounced, now);
  expect([middle?.newer, middle?.older]).toEqual([third?.id, fifth?.id]);
  expect(getMessage(demo.db, first?.id ?? 0, bounced, now)?.newer).toBeNull();
});

test("a timeline reads in the order mail moves", () => {
  const { rows } = listMessages(demo.db, filters("status=clicked"), now);
  for (const { id } of rows.slice(0, 20)) {
    const types = getMessage(demo.db, id, filters(), now)?.events.map(({ type }) => type) ?? [];
    expect(types[0]).toBe("sent");
    expect(types.indexOf("delivered")).toBeLessThan(types.indexOf("opened"));
    expect(types.indexOf("opened")).toBeLessThan(types.indexOf("clicked"));
  }
});

test("the worst domain comes first, and test domains are marked", () => {
  const { report } = bouncesView(demo.db, filters(), now);
  const counts = report.domains.map(({ count }) => count);
  expect(counts).toEqual([...counts].sort((a, b) => b - a));
  expect(report.domains[0]).toMatchObject({ domain: "staging.local", test: true });
  for (const { addresses, count } of report.domains) {
    expect(addresses).toBeGreaterThan(0);
    expect(addresses).toBeLessThanOrEqual(count);
  }
});

test("a domain's last 7 days stay the last 7 days, whatever period is chosen", () => {
  const recent = (query: string) =>
    sendingDomains(demo.db, filters(query), now).map((domain) => [domain.name, domain.recent]);
  const week = sendingDomains(demo.db, filters("range=7d"), now);
  expect(recent("")).toEqual(week.map(({ name, counts }) => [name, counts]));
  expect(recent("range=90d")).toEqual(recent(""));
});

describe("ranges follow the calendar", () => {
  const noon = new Date(2026, 11, 24, 12).getTime();

  test("the last 30 days end today and hold 30 whole days", () => {
    const cut = buckets({ preset: "30d" }, noon);
    expect(cut.unit).toBe("day");
    expect(cut.buckets).toHaveLength(30);
    expect(dayKey(cut.buckets[0]?.start ?? 0)).toBe("2026-11-25");
    expect(cut.buckets.at(-1)?.end).toBe(dayStart("2026-12-25"));
  });

  test("bars touch without gaps or overlaps at every size", () => {
    for (const query of ["range=today", "range=7d", "range=90d", "range=365d"]) {
      const cut = buckets(filters(query).range, noon).buckets;
      for (const [index, bucket] of cut.entries()) {
        if (index > 0) expect(bucket.start).toBe(cut[index - 1]?.end);
        expect(bucket.end).toBeGreaterThan(bucket.start);
      }
    }
  });
});
