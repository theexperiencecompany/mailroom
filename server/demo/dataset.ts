import type { BounceKind, EventType } from "../../shared/status.ts";

/** Made-up mail for the demo. Every name, address and domain here is invented. */
export interface DemoEmail {
  id: string;
  provider: "resend" | "cloudflare" | "ses";
  from: string;
  to: string;
  subject: string;
  body: string;
  events: { type: EventType; at: number }[];
  bounce: { kind: BounceKind; reply: string } | null;
}

export const DEMO_DOMAINS = { main: "tidewater.demo", news: "news.tidewater.demo" };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const DAYS = 29;
const BURST_DAY = 19;

const PEOPLE = [
  "amara",
  "bram",
  "chiyo",
  "dario",
  "elif",
  "farah",
  "goran",
  "hana",
  "ines",
  "jonas",
  "kaya",
  "lior",
  "maeve",
  "nadim",
  "odette",
  "priya",
  "quill",
  "rosa",
  "soren",
  "tamsin",
  "umar",
  "vera",
  "wren",
  "xenia",
  "yusuf",
  "zadie",
];
const SURNAMES = [
  "okafor",
  "lindqvist",
  "marsh",
  "pereira",
  "holt",
  "ito",
  "vance",
  "keane",
  "duarte",
];
const INBOXES = ["fernmail.demo", "harbour.demo", "oakpost.demo", "lumen.demo", "fernmail.demo"];

const PRODUCT = [
  [
    "Welcome to Tidewater",
    "Your workspace is ready. Start by adding the first place you want to keep an eye on.",
  ],
  [
    "Reset your password",
    "Use the button below to choose a new password. The link works for one hour.",
  ],
  [
    "Your export is ready",
    "The report you asked for has finished. You can download it for the next seven days.",
  ],
  ["Maeve invited you to Harbour watch", "You can now see the board and leave notes on it."],
  ["Your receipt for December", "Thanks for staying with us. Your next payment is on 14 January."],
  [
    "We could not take your payment",
    "Your card was declined. Update it before Friday to keep your boards.",
  ],
  ["High water at Pier 4 tonight", "The gauge is expected to pass 4.2 metres at 23:40."],
] as const;
const DIGEST = [
  "Your week by the water",
  "Three gauges to watch this weekend",
  "What changed in December",
];

const BOUNCES: { domain: string; kind: BounceKind; reply: string }[] = [
  { domain: "oldharbour.demo", kind: "permanent", reply: "550 5.1.1 User unknown" },
  {
    domain: "fernmail.demo",
    kind: "transient",
    reply: "452 4.2.2 The recipient's inbox is out of storage space",
  },
  { domain: "strictpost.demo", kind: "permanent", reply: "550 5.7.1 Message refused by policy" },
];
const TEST_BOUNCES = [
  { domain: "staging.local", kind: "permanent" as const, reply: "550 5.4.4 Invalid domain" },
  {
    domain: "example.test",
    kind: "transient" as const,
    reply: "554 4.4.7 Message expired <421 4.4.1 Unable to connect to remote host>",
  },
];

/** A small seeded generator, so the demo looks the same every time. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function createDataset(now: number): DemoEmail[] {
  const next = random(20261205);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  const emails: DemoEmail[] = [];
  const midnight = new Date(now).setHours(0, 0, 0, 0);

  const add = (sentAt: number, provider: DemoEmail["provider"], test: boolean) => {
    if (sentAt >= now) return;
    const digest = provider === "ses";
    const [subject, body] = digest
      ? [pick(DIGEST), "Tides, warnings and the places you follow, in one short read."]
      : pick(PRODUCT);
    const email: DemoEmail = {
      id: `${provider}-${String(emails.length).padStart(5, "0")}`,
      provider,
      from: digest
        ? `Tidewater Weekly <weekly@${DEMO_DOMAINS.news}>`
        : `Tidewater <hello@${DEMO_DOMAINS.main}>`,
      to: `${pick(PEOPLE)}.${pick(SURNAMES)}@${pick(INBOXES)}`,
      subject,
      body,
      events: [{ type: "sent", at: sentAt }],
      bounce: null,
    };
    emails.push(email);
    const happened = (type: EventType, after: number) => {
      const at = (email.events.at(-1)?.at ?? sentAt) + after;
      if (at < now) email.events.push({ type, at });
    };

    const bounces = test ? TEST_BOUNCES : next() < 0.018 ? BOUNCES : null;
    if (bounces) {
      const { domain, kind, reply } = (test && next() < 0.6 && bounces[0]) || pick(bounces);
      email.to = `${email.to.split("@")[0]}@${domain}`;
      if (kind === "transient") {
        for (let retry = 0; retry < 3; retry++) happened("delayed", (1 + retry * 2) * HOUR);
      }
      happened("bounced", kind === "transient" ? 4 * HOUR : 1500);
      if (email.events.at(-1)?.type === "bounced") email.bounce = { kind, reply };
      return;
    }
    const refused = next();
    if (provider !== "ses" && refused < 0.008) {
      happened(refused < 0.005 ? "suppressed" : "failed", 200);
      return;
    }
    if (next() < 0.01) happened("delayed", 20 * 60_000);
    happened("delivered", 900 + next() * 6000);
    // Cloudflare does not track what happens after delivery.
    if (provider === "cloudflare" || next() > 0.41) return;
    happened("opened", 60_000 + next() ** 3 * 30 * HOUR);
    if (email.events.at(-1)?.type !== "opened") return;
    if (next() < 0.17) happened("clicked", 8000 + next() * 90_000);
    else if (next() < 0.004) happened("complained", HOUR);
  };

  for (let day = DAYS; day >= 0; day--) {
    const start = midnight - day * DAY;
    const weekend = [0, 6].includes(new Date(start).getDay());
    const moment = () => start + (7 + next() ** 0.8 * 15) * HOUR;
    const volume = Math.round((weekend ? 46 : 74) * (0.85 + next() * 0.35));
    // Sending moves from Resend to Cloudflare over the last twelve days.
    const moved = Math.max(0, Math.min(0.62, (12 - day) * 0.055));
    for (let index = 0; index < volume; index++) {
      add(moment(), next() < moved ? "cloudflare" : "resend", next() < 0.012);
    }
    if (new Date(start).getDay() === 4) {
      for (let index = 0; index < 128; index++) add(start + (9 + next()) * HOUR, "ses", false);
    }
    if (day === BURST_DAY) {
      for (let index = 0; index < 104; index++)
        add(start + (15 + next() * 1.4) * HOUR, "resend", true);
    }
  }
  return emails;
}

export function toHtml({ subject, body }: DemoEmail): string {
  return `<!doctype html><body style="margin:0;background:#f4f6f8;font:16px/1.55 -apple-system,Segoe UI,sans-serif;color:#1c2733">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="520" style="max-width:100%;background:#fff;border-radius:12px"><tr><td style="padding:36px 40px">
<p style="margin:0 0 28px;font-weight:700;color:#0b5c6b">Tidewater</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3">${subject}</h1>
<p style="margin:0 0 28px">${body}</p>
<a href="https://tidewater.demo/open" style="display:inline-block;padding:11px 18px;border-radius:8px;background:#0b5c6b;color:#fff;text-decoration:none">Open Tidewater</a>
<p style="margin:32px 0 0;font-size:13px;color:#66727f">You get this because you have a Tidewater account.</p>
</td></tr></table></td></tr></table></body>`;
}
