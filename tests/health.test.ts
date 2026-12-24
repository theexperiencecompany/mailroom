import { expect, test } from "vitest";
import type { Counts } from "../shared/api.ts";
import { domainHealth } from "../web/src/pages/domains/health.ts";

const mail = (sent: number, bounced: number, complained = 0) =>
  ({ sent, bounced, complained, delivered: sent - bounced }) as Counts;

test.each([
  ["under both limits", mail(1000, 5), mail(200, 1), "healthy"],
  ["halfway to the bounce limit", mail(1000, 25), mail(200, 5), "watch"],
  ["over the limit and still going", mail(1000, 80), mail(200, 16), "risk"],
  ["over the limit, but the last 7 days are fine", mail(1000, 80), mail(200, 2), "recovering"],
  ["over the limit, with too little recent mail to tell", mail(1000, 80), mail(20, 0), "risk"],
  ["over the spam limit and still going", mail(1000, 0, 2), mail(200, 0, 1), "risk"],
  ["too little mail to judge", mail(99, 40), mail(99, 40), "unknown"],
])("%s", (_, counts, recent, verdict) => expect(domainHealth({ counts, recent })).toBe(verdict));
