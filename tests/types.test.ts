import { beforeEach, describe, expect, test } from "vitest";
import { type Db, openDb } from "../server/db/open.ts";
import type { ProviderMessage } from "../server/providers/types.ts";
import { listMessages } from "../server/queries/messages.ts";
import { overview } from "../server/queries/overview.ts";
import { typesView } from "../server/queries/types.ts";
import { storeDailyCounts, storeMessages } from "../server/sync/store.ts";
import { addToType, changeType, deleteType, listTypes, previewRules } from "../server/types.ts";
import { parseFilters } from "../shared/filters.ts";
import { dayKey } from "../shared/range.ts";
import { nameFor, shapeOf } from "../shared/type-rules.ts";

const now = new Date(2026, 11, 20, 12).getTime();
const filters = (query = "") => parseFilters(new URLSearchParams(query));
const subject = (pattern: string) => [{ field: "subject" as const, pattern }];

let db: Db;
let sent = 0;

function send(subjects: string[], more: Partial<ProviderMessage> = {}) {
  const messages = subjects.map((line): ProviderMessage => {
    sent += 1;
    return {
      providerId: `m-${sent}`,
      from: "Tidewater <hello@tidewater.demo>",
      to: ["amara@fernmail.demo"],
      subject: line,
      sentAt: now - 3_600_000,
      events: [{ type: "delivered", at: now - 3_500_000 }],
      ...more,
    };
  });
  storeMessages(db, "c", messages, now);
}

/** The subjects of each type, by name, and those without one under "none". */
function sorted(): Record<string, string[]> {
  const all = [...listTypes(db), { id: "none", name: "none" }];
  return Object.fromEntries(
    all.map(({ id, name }) => [
      name,
      listMessages(db, filters(`type=${id}`), now)
        .rows.map((row) => row.subject)
        .sort(),
    ]),
  );
}

beforeEach(() => {
  db = openDb(":memory:");
  db.prepare("INSERT INTO connections VALUES ('c', 'cloudflare', 'Cloudflare', x'00', 0)").run();
});

describe("a rule", () => {
  test("sorts the emails already here and the ones still to come", () => {
    send(["Welcome to Tidewater", "Reset your password"]);
    addToType(db, "Welcome", subject("Welcome to Tidewater"));
    send(["Welcome to Tidewater"]);
    expect(sorted()).toEqual({
      Welcome: ["Welcome to Tidewater", "Welcome to Tidewater"],
      none: ["Reset your password"],
    });
  });

  test("reads * as anything, and every other character as itself", () => {
    send([
      "Save 50% today",
      "Save 50 today",
      "Daily brief, Fri Dec 4: Quiet",
      "Not a Daily brief,",
    ]);
    addToType(db, "Offer", subject("save 50% today"));
    addToType(db, "Brief", subject("Daily brief,*"));
    expect(sorted()).toEqual({
      Offer: ["Save 50% today"],
      Brief: ["Daily brief, Fri Dec 4: Quiet"],
      none: ["Not a Daily brief,", "Save 50 today"],
    });
  });

  test("loses to a more exact one, whichever came first", () => {
    send(["Welcome to Pro", "Welcome back", "Your receipt"]);
    send(["Welcome to the beta"], { tags: [{ name: "category", value: "beta" }] });
    addToType(db, "Everything", [{ field: "sender", pattern: "hello@tidewater.demo" }]);
    addToType(db, "Welcome", subject("Welcome*"));
    addToType(db, "Pro", subject("Welcome to Pro"));
    addToType(db, "Beta", [{ field: "tag", pattern: "category: beta" }]);
    expect(sorted()).toEqual({
      Beta: ["Welcome to the beta"],
      Everything: ["Your receipt"],
      Pro: ["Welcome to Pro"],
      Welcome: ["Welcome back"],
      none: [],
    });
  });

  test("shows what it would find before it is saved", () => {
    send(["Gauge 4 is high", "Gauge 4 is high", "Gauge 7 is high", "Your receipt"]);
    expect(previewRules(db, subject("Gauge * is high"))).toEqual({
      count: 3,
      subjects: ["Gauge 4 is high", "Gauge 7 is high"],
    });
    expect(previewRules(db, []).count).toBe(0);
  });
});

describe("a type", () => {
  test("gains rules when its name is used again, in any case", () => {
    send(["Welcome", "Hello there"]);
    const id = addToType(db, "Welcome", subject("Welcome"));
    expect(addToType(db, "welcome", subject("Hello there"))).toBe(id);
    expect(sorted()).toEqual({ Welcome: ["Hello there", "Welcome"], none: [] });
  });

  test("can be renamed and given other rules, but not another type's name", () => {
    send(["Welcome", "Hello there"]);
    const id = addToType(db, "Welcome", subject("Welcome"));
    addToType(db, "Receipts", subject("Your receipt"));
    expect(changeType(db, id, "receipts", subject("Hello there"))).toBe(false);
    expect(changeType(db, id, "First email", subject("Hello there"))).toBe(true);
    expect(sorted()).toEqual({
      "First email": ["Hello there"],
      Receipts: [],
      none: ["Welcome"],
    });
  });

  test("leaves its emails to the next rule that fits when it is deleted", () => {
    send(["Welcome to Pro", "Welcome back"]);
    addToType(db, "Welcome", subject("Welcome*"));
    deleteType(db, addToType(db, "Pro", subject("Welcome to Pro")));
    expect(sorted()).toEqual({ Welcome: ["Welcome back", "Welcome to Pro"], none: [] });
  });

  test("never takes the blame for spam reports nobody can place", () => {
    send(["Welcome"]);
    const id = addToType(db, "Welcome", subject("Welcome"));
    storeDailyCounts(db, "c", [
      { day: dayKey(now), domain: "tidewater.demo", metric: "complained", count: 2 },
    ]);
    expect(overview(db, filters(), now).totals.complained).toBe(2);
    expect(overview(db, filters(`type=${id}`), now).totals).toMatchObject({
      sent: 1,
      complained: 0,
    });
  });
});

test("types and the rest add up to everything that was sent", () => {
  send(["Welcome", "Welcome", "Your receipt", "Other"]);
  addToType(db, "Welcome", subject("Welcome"));
  addToType(db, "Receipts", subject("Your receipt"));
  const view = typesView(db, filters(), now);
  expect(view.types.map(({ name, counts }) => [name, counts.sent])).toEqual([
    ["Welcome", 2],
    ["Receipts", 1],
  ]);
  expect(view.unsorted.sent).toBe(1);
  for (const { series, counts } of view.types) {
    expect(series).toHaveLength(view.buckets.length);
    expect(series.reduce((sum, value) => sum + value, 0)).toBe(counts.sent);
  }
});

describe("suggestions", () => {
  test("group subjects that differ only in a date, a number or what follows the colon", () => {
    send([
      "Daily brief, Fri Dec 4: Quiet",
      "Daily brief, Mon Dec 7: Three things",
      "Daily brief, Tue Dec 8: A full day",
      "You're in the top 4% of Tidewater users",
      "You're in the top 12.5% of Tidewater users",
      "black friday: $15 instead of $30",
      "black friday: $15 instead of $30",
      "Sent only once",
      "",
      "",
    ]);
    const { suggestions } = typesView(db, filters(), now);
    expect(suggestions.map(({ name, rule, count }) => [name, rule.pattern, count])).toEqual([
      ["Daily brief", "Daily brief, *: *", 3],
      ["You're in the top of Tidewater users", "You're in the top * of Tidewater users", 2],
      ["Black friday", "black friday: * instead of *", 2],
    ]);
  });

  test("find exactly the emails they counted, and are gone once taken", () => {
    send(["[T-20261203-4F] New request: One", "[T-20261204-0A] New request: Two"]);
    send(["[T-20261205-9C] New request: Three", "Welcome *now*", "Welcome *now*"]);
    for (const { name, rule, count } of typesView(db, filters(), now).suggestions) {
      expect([name, previewRules(db, [rule]).count]).toEqual([name, count]);
      addToType(db, name, [rule]);
    }
    expect(sorted().none).toEqual([]);
    expect(typesView(db, filters(), now).suggestions).toEqual([]);
  });

  test.each([
    ["You may want to sit down", "You may want to sit down"],
    ["Meeting on Friday, December 4, 2026", "Meeting on *"],
    ["Your code is 481 203", "Your code is *"],
    ["  Two  spaces *stay*", "  Two  spaces *stay*"],
  ])("see %j as %j", (line, shape) => {
    expect(shapeOf(line)).toBe(shape);
    expect(nameFor(shape)).not.toBe("");
  });
});
