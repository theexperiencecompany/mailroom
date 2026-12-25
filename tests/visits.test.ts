import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createDemoVisits } from "../server/demo/visits.ts";
import { openVisits, Visits, type VisitsSetup } from "../server/visits.ts";
import { buckets } from "../shared/range.ts";
import { fakeProvider } from "./helpers.ts";

const now = new Date(2026, 11, 20, 12).getTime();
const days = buckets({ from: "2026-12-18", to: "2026-12-20" }, now).buckets;
const hours = buckets({ from: "2026-12-20", to: "2026-12-20" }, now).buckets;
const setup: VisitsSetup = {
  host: "https://posthog.test/",
  project: 7,
  event: "email_visit",
  campaign: "kind",
  content: "step",
  since: "2026-12-01",
  types: { Welcome: "welcome", Tips: "tips", "Never paid": "tips/never_paid" },
};

function counting(answer: () => Response) {
  const posthog = fakeProvider(answer);
  return { ...posthog, visits: new Visits({ setup, key: "phx_test", fetch: posthog.fetch }) };
}

test("visits go to the type of their campaign, and the most exact one wins", async () => {
  const { visits, requests } = counting(() =>
    Response.json({
      results: [
        ["welcome", "", 1, 4],
        ["tips", "connect", 2, 2],
        ["tips", "file", 2, 1],
        ["tips", "never_paid", 3, 5],
        ["unheard_of", "", 1, 9],
      ],
    }),
  );
  expect(await visits.view(days, now)).toEqual({
    since: "2026-12-01",
    types: { Welcome: [4, 0, 0], Tips: [0, 3, 0], "Never paid": [0, 0, 5] },
  });

  expect(requests[0]?.url.href).toBe("https://posthog.test/api/projects/7/query/");
  const { query } = JSON.parse(requests[0]?.body ?? "");
  expect(query.values).toEqual({ event: "email_visit", campaign: "kind", content: "step" });
  expect(query.query).toContain(`[${days.map(({ start }) => start / 1000).join(", ")}]`);
});

test("the same question is asked once in five minutes, and a different one at once", async () => {
  const { visits, requests } = counting(() => Response.json({ results: [] }));
  await Promise.all([visits.view(days, now), visits.view(days, now + 299_999)]);
  expect(requests).toHaveLength(1);
  await visits.view(hours, now);
  expect(requests).toHaveLength(2);
  await visits.view(days, now + 300_000);
  expect(requests).toHaveLength(3);
});

test.each([
  [() => new Response("{}", { status: 403 }), "Query Read"],
  [() => new Response("oops", { status: 500 }), "500"],
  [() => Response.json({ results: [["welcome", 1]] }), "does not know"],
])(
  "a refusal is said in words, never shown as no visits, and is asked again",
  async (answer, words) => {
    const { visits, requests } = counting(answer);
    await expect(visits.view(days, now)).rejects.toThrow(words);
    await expect(visits.view(days, now)).rejects.toThrow(words);
    expect(requests).toHaveLength(2);
  },
);

test("half a setup stops the start, and none at all is fine", () => {
  const data = mkdtempSync(join(tmpdir(), "mailroom-"));
  const open = (env: NodeJS.ProcessEnv) => openVisits({ data, fetch, env });
  expect(open({})).toBeNull();
  expect(() => open({ MAILROOM_POSTHOG_KEY: "phx_test" })).toThrow("visits.json");
  writeFileSync(join(data, "visits.json"), JSON.stringify(setup));
  expect(() => open({})).toThrow("MAILROOM_POSTHOG_KEY");
  expect(open({ MAILROOM_POSTHOG_KEY: "phx_test" })).toBeInstanceOf(Visits);
});

test("the demo has visits on the days it has mail", async () => {
  const { types } = await createDemoVisits(now).view(days, now);
  expect(Object.keys(types)).toEqual(["Welcome", "Receipts", "Weekly digest"]);
  expect(types["Weekly digest"]?.every((visits) => visits > 0)).toBe(true);
});
