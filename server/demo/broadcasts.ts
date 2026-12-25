import {
  type Audience,
  type AudienceCount,
  type AudienceRule,
  type Brand,
  type BroadcastDetail,
  type BroadcastStatus,
  type EmailDraft,
  EVERYONE,
} from "../../shared/broadcasts.ts";
import type { Desk } from "../broadcasts/desk.ts";
import { toHtml } from "../broadcasts/email.ts";
import { BroadcastService } from "../broadcasts/service.ts";
import { createDataset, DEMO_DOMAINS } from "./dataset.ts";

const DAY = 24 * 3_600_000;
const EVERYONE_THERE = 1840;
const URL_BASE = "https://broadcasts.demo";

const BRAND: Brand = {
  name: "Tidewater",
  address: "Tidewater Ltd, 4 Harbour Row, Fernmouth",
  logo: null,
  site: `https://${DEMO_DOMAINS.main}`,
  color: "#0f6fde",
};

const AUDIENCES: Omit<Audience, "id">[] = [
  { name: "Everyone", rule: EVERYONE },
  { name: "Seen this quarter", rule: { ...EVERYONE, used_within_days: 90 } },
  { name: "Paying", rule: { ...EVERYONE, plan: "paying" } },
  {
    name: "New and not paying",
    rule: { ...EVERYONE, plan: "never_paid", joined_within_days: 30 },
  },
];

const HARBOUR_SALE: EmailDraft = {
  preview: "A quieter month, and a lower price until Sunday.",
  heading: "A fifth off until Sunday",
  body: [
    "Hi {{name}},",
    "The harbour is quiet in January, so we made it a little cheaper to keep an eye on it. " +
      "Every plan is **20% off** until Sunday night.",
    "It comes off by itself when you choose a plan. If you already have one, your next payment is lower.",
  ].join("\n\n"),
  button: { label: "See the plans", url: `https://${DEMO_DOMAINS.main}/plans` },
};
const digest = (heading: string): EmailDraft => ({
  preview: "Tides, warnings and the places you follow.",
  heading,
  body: "Hi {{name}},\n\nTides, warnings and the places you follow, in one short read.",
  button: { label: "Open your board", url: `https://${DEMO_DOMAINS.main}/board` },
});

/** Every part of a rule leaves a share of the people. The shares are made up; the sums are not. */
function countPeople(rule: AudienceRule): AudienceCount {
  const plan = { paying: 0.18, lapsed: 0.07, never_paid: 0.75 };
  const seen = (days: number) => Math.min(1, 0.12 + 0.44 * Math.sqrt(days / 90));
  const shares = [
    rule.plan === null ? 1 : plan[rule.plan],
    rule.used_within_days === null ? 1 : seen(rule.used_within_days),
    rule.unused_for_days === null ? 1 : 1 - seen(rule.unused_for_days),
    rule.joined_within_days === null ? 1 : Math.min(1, rule.joined_within_days / 400),
    rule.chat_app === null ? 1 : 0.06,
  ];
  const fit = Math.round(shares.reduce((all, share) => all * share, EVERYONE_THERE));
  const turned_off = Math.round(fit * 0.04);
  const people = fit - turned_off;
  const away =
    rule.used_within_days !== null && rule.used_within_days <= 90
      ? 0
      : (rule.unused_for_days ?? 0) >= 90
        ? 1
        : 1 - seen(90);
  return { people, turned_off, long_unseen: Math.round(people * away) };
}

/**
 * Stands in for the service that sends broadcasts. It answers as the real one does, so the demo
 * uses the same pages and the same client, and nothing is ever sent.
 */
export async function createDemoDesk(now: number): Promise<Desk> {
  const audiences: Audience[] = AUDIENCES.map((each, index) => ({ ...each, id: `a${index + 1}` }));
  const mail = createDataset(now);
  const past = async (
    id: string,
    name: string,
    subject: string,
    status: BroadcastStatus,
    [startedAt, finishedAt]: [number | null, number | null],
    source = digest(subject),
  ): Promise<BroadcastDetail> => {
    const owed = mail.filter(({ subject: line, events: [sent] }) => {
      const at = sent?.at ?? 0;
      return line === subject && startedAt !== null && at >= startedAt && at < (finishedAt ?? now);
    }).length;
    const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString());
    return {
      id,
      key: id,
      name,
      subject,
      audience_id: status === "draft" ? "a2" : "a1",
      status,
      per_day: 500,
      waiting: status === "sending" ? Math.round(owed * 0.7) : 0,
      owed,
      skipped: Math.round(owed * 0.02),
      created_at: new Date((startedAt ?? now) - DAY).toISOString(),
      updated_at: new Date(startedAt ?? now - DAY / 4).toISOString(),
      started_at: iso(startedAt),
      finished_at: iso(finishedAt),
      source,
      html: await toHtml(source, BRAND),
    };
  };
  let broadcasts = [
    await past(
      "b3",
      "January sale",
      "A fifth off until Sunday",
      "draft",
      [null, null],
      HARBOUR_SALE,
    ),
    await past("b2", "Gauges", "Three gauges to watch this weekend", "sending", [
      now - 2 * DAY,
      null,
    ]),
    await past("b1", "December news", "What changed in December", "sent", [
      now - 24 * DAY,
      now - 16 * DAY,
    ]),
  ];
  let made = 0;
  const refuse = (status: number, message: string) => Response.json({ message }, { status });
  const answer = <T>(value: T | undefined, status = 200) =>
    value === undefined
      ? refuse(404, "It is not here any more.")
      : Response.json(value, { status });
  const stamp = () => new Date().toISOString();

  const change = (id: string, next: Partial<BroadcastDetail>) => {
    broadcasts = broadcasts.map((each) =>
      each.id === id ? { ...each, ...next, updated_at: stamp() } : each,
    );
    return answer(broadcasts.find((each) => each.id === id));
  };
  const onAudiences = (method: string, id: string | undefined, body: unknown): Response => {
    if (method === "GET") return answer(audiences);
    if (id === "count") return answer(countPeople(body as AudienceRule));
    const at = audiences.findIndex((each) => each.id === id);
    if (method === "DELETE") {
      audiences.splice(at, 1);
      return new Response(null, { status: 204 });
    }
    const next = { ...(body as Omit<Audience, "id">), id: id ?? `new-a${++made}` };
    if (id) audiences[at] = next;
    else audiences.push(next);
    return answer(next, id ? 200 : 201);
  };
  const onBroadcasts = (
    method: string,
    id: string | undefined,
    action: string | undefined,
    body: unknown,
  ): Response => {
    if (!id) {
      if (method === "GET") return answer(broadcasts);
      const next: BroadcastDetail = {
        id: `new-b${++made}`,
        key: `new_${made}`,
        name: "",
        subject: "",
        audience_id: null,
        status: "draft",
        per_day: 500,
        waiting: 0,
        owed: 0,
        skipped: 0,
        created_at: stamp(),
        updated_at: stamp(),
        started_at: null,
        finished_at: null,
        source: null,
        html: "",
        ...(body as Partial<BroadcastDetail>),
      };
      broadcasts = [next, ...broadcasts];
      return answer(next, 201);
    }
    if (method === "GET") return answer(broadcasts.find((each) => each.id === id));
    if (method === "PUT") return change(id, body as Partial<BroadcastDetail>);
    if (method === "DELETE") {
      broadcasts = broadcasts.filter((each) => each.id !== id);
      return new Response(null, { status: 204 });
    }
    if (action === "test") return answer([`you@${DEMO_DOMAINS.main}`]);
    if (action === "send") {
      const { people } = body as { people: number };
      return change(id, { status: "sending", waiting: people, started_at: stamp() });
    }
    if (action === "pause") return change(id, { status: "paused" });
    if (action === "resume") return change(id, { status: "sending" });
    return change(id, { status: "cancelled", finished_at: stamp() });
  };

  const service = new BroadcastService({
    url: URL_BASE,
    token: "demo",
    fetch: async (request) => {
      const [, section, id, action] = new URL(request.url).pathname.split("/");
      const text = await request.text();
      const body: unknown = text ? JSON.parse(text) : null;
      return section === "audiences"
        ? onAudiences(request.method, id, body)
        : onBroadcasts(request.method, id, action, body);
    },
  });
  return { service, brand: BRAND, passkeys: null };
}
