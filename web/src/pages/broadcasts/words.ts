import { Ban, Check, type LucideIcon, Pause, PenLine, Send } from "lucide-react";
import type {
  AudienceRule,
  Broadcast,
  BroadcastStatus,
  CHAT_APPS,
  PLANS,
} from "../../../../shared/broadcasts.ts";
import { plural } from "../../lib/format.ts";
import type { Tone } from "../../ui/tile.tsx";

export const PLAN: Record<(typeof PLANS)[number], string> = {
  paying: "Paying",
  lapsed: "Paid before, not now",
  never_paid: "Never paid",
};

export const CHAT_APP: Record<(typeof CHAT_APPS)[number], string> = {
  telegram: "Telegram",
  whatsapp: "WhatsApp",
  imessage: "iMessage",
  slack: "Slack",
  discord: "Discord",
};

export const PROGRESS: Record<BroadcastStatus, { label: string; tone: Tone; icon: LucideIcon }> = {
  draft: { label: "Draft", tone: "slate", icon: PenLine },
  sending: { label: "Sending", tone: "blue", icon: Send },
  paused: { label: "Paused", tone: "amber", icon: Pause },
  sent: { label: "Sent", tone: "green", icon: Check },
  cancelled: { label: "Stopped", tone: "slate", icon: Ban },
};

/** A rule as someone would say it. */
export function ruleWords(rule: AudienceRule): string {
  const parts = [
    rule.plan && PLAN[rule.plan].toLowerCase(),
    rule.used_within_days && `seen in the last ${plural(rule.used_within_days, "day")}`,
    rule.unused_for_days && `not seen for ${plural(rule.unused_for_days, "day")}`,
    rule.joined_within_days && `joined in the last ${plural(rule.joined_within_days, "day")}`,
    rule.chat_app && `on ${CHAT_APP[rule.chat_app]}`,
  ].filter(Boolean);
  const words = parts.join(", ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Everyone who has not said no";
}

/** Everyone a started broadcast was for. */
export const audienceSize = ({ waiting, owed, skipped }: Broadcast) => waiting + owed + skipped;

/** How long the rest takes at a daily pace. */
export const daysFor = (people: number, perDay: number) => Math.max(1, Math.ceil(people / perDay));
