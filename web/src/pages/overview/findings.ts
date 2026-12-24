import type { Connection, Overview } from "../../../../shared/api.ts";
import type { BounceReason } from "../../../../shared/bounce.ts";
import { count, fullDay, percent, plural } from "../../lib/format.ts";

export interface Finding {
  about: "test" | "domain" | "spam" | "limit";
  title: string;
  text: string;
  action: { label: string; changes: Record<string, string>; path?: string } | null;
}

const MOST = 3;
/** This long without any, and the problem is over. */
const QUIET_DAYS = 7;

/** What someone would notice after studying the page for ten minutes, said first. */
export function findings(data: Overview, connections: Connection[]): Finding[] {
  return [testMail(data), ...refusingDomains(data), complaints(data), ...nearLimit(connections)]
    .filter((finding) => finding !== null)
    .slice(0, MOST);
}

function testMail({ totals, buckets, unit }: Overview): Finding | null {
  const { sent, bounced, testSent, testBounced } = totals;
  if (testBounced < 5 || testBounced < bounced * 0.2) return null;
  const worst = buckets.reduce((a, b) => (b.counts.testBounced > a.counts.testBounced ? b : a));
  const burst =
    unit === "day" && worst.counts.testBounced >= testBounced / 3
      ? `, and ${count(worst.counts.testBounced)} of them came on ${fullDay(worst.start)}`
      : "";
  const since = buckets.findLastIndex(({ counts }) => counts.testBounced > 0);
  const over =
    unit === "day" && buckets.length - 1 - since >= QUIET_DAYS
      ? ` None since ${fullDay(buckets[since]?.start ?? 0)}.`
      : "";
  const without = percent(bounced - testBounced, sent - testSent);
  return {
    about: "test",
    title: `${count(testBounced)} of ${count(bounced)} bounces are test addresses`,
    text: `They can never receive mail${burst}.${over} Without them, ${without} of your email bounced.`,
    action: { label: "Leave out test mail", changes: { test: "hide" } },
  };
}

function refusingDomains({ bounces }: Overview): Finding[] {
  return bounces.domains
    .filter(({ test, count: bounced, sent }) => !test && bounced >= 5 && bounced >= sent / 2)
    .slice(0, 1)
    .map(({ domain, count: bounced, addresses, sent, reasons }) => ({
      about: "domain",
      title:
        addresses === 1
          ? `One address at ${domain} keeps bouncing`
          : `${domain} sends most of your email back`,
      text: `${count(bounced)} of ${plural(sent, "email")} bounced${BECAUSE[reasons[0]?.reason ?? "unknown"]}.`,
      action: {
        label: "See them",
        path: "/emails",
        changes: { status: "bounced", recipient: domain },
      },
    }));
}

const BECAUSE: Record<BounceReason, string> = {
  no_domain: " because the domain does not exist",
  no_mailbox: " because the mailbox does not exist",
  full: " because the mailbox is full",
  refused: " because the server refused them",
  no_answer: " because the server did not answer",
  unknown: ", and no reason was given",
};

function complaints({ totals }: Overview): Finding | null {
  const { complained, delivered } = totals;
  if (complained === 0 || complained / delivered < 0.001) return null;
  return {
    about: "spam",
    title: `${plural(complained, "person", "people")} marked your email as spam`,
    text: `That is ${percent(complained, delivered)} of what was delivered. Gmail and Yahoo ask senders to stay under 0.1%.`,
    action: { label: "See them", path: "/emails", changes: { status: "complained" } },
  };
}

function nearLimit(connections: Connection[]): Finding[] {
  return connections.flatMap(({ label, quotas }) =>
    quotas
      .filter(({ used, allowed }) => allowed !== null && used >= allowed * 0.8)
      .map(({ used, allowed, period }) => ({
        about: "limit",
        title: `${label} is close to its limit`,
        text: `There is room for ${plural(Math.max(0, (allowed ?? 0) - used), "more email")} ${period === "day" ? "today" : "this month"}.`,
        action: null,
      })),
  );
}
