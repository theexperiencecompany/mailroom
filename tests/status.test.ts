import { describe, expect, test } from "vitest";
import { type EventType, isTestDomain, summarise } from "../shared/status.ts";

const of = (...types: EventType[]) => summarise(new Set(types));

describe("what the latest state implies", () => {
  test.each(["delivered", "opened", "clicked", "complained"] as const)(
    "%s means it was delivered",
    (type) => expect(of("sent", type).outcome).toBe("delivered"),
  );

  test("a click counts as an open, an open does not count as a click", () => {
    expect(of("sent", "clicked")).toMatchObject({ opened: true, clicked: true });
    expect(of("sent", "opened")).toMatchObject({ opened: true, clicked: false });
  });

  test("a delay is not a delivery, and does not hide one", () => {
    expect(of("sent", "delayed")).toMatchObject({ outcome: "pending", status: "delayed" });
    expect(of("sent", "delayed", "delivered")).toMatchObject({
      outcome: "delivered",
      status: "delivered",
      delayed: true,
    });
  });

  test("a hard bounce after a delivery is a bounce, a temporary one is not", () => {
    const both = new Set<EventType>(["sent", "delivered", "bounced"]);
    expect(summarise(both, "permanent").outcome).toBe("bounced");
    expect(summarise(both, null).outcome).toBe("bounced");
    expect(summarise(both, "transient")).toMatchObject({
      outcome: "delivered",
      status: "delivered",
    });
    expect(summarise(new Set(["sent", "bounced"]), "transient").outcome).toBe("bounced");
  });
});

test("opened and clicked emails were delivered too", () => {
  const latest = { delivered: 1800, opened: 600, bounced: 200, clicked: 50, delayed: 3 } as const;
  const totals: Record<string, number> = {};
  for (const [type, count] of Object.entries(latest)) {
    const { outcome } = of("sent", type as EventType);
    totals[outcome] = (totals[outcome] ?? 0) + count;
  }
  expect(totals).toEqual({ delivered: 2450, bounced: 200, pending: 3 });
});

test.each([
  ["staging.local", true],
  ["example.test", true],
  ["mail.example.com", true],
  ["example.co", false],
  ["testing.com", false],
  ["gmail.com", false],
])("%s is a test domain: %s", (domain, expected) => expect(isTestDomain(domain)).toBe(expected));
