import type { Counts } from "./api.ts";

/** Broadcasts: one email to many people. Mailroom writes and watches them; another service holds the people and sends. */

export const PLANS = ["paying", "lapsed", "never_paid"] as const;
export const CHAT_APPS = ["telegram", "whatsapp", "imessage", "slack", "discord"] as const;

/** Who is in an audience: everyone each part that is set is true of. */
export interface AudienceRule {
  plan: (typeof PLANS)[number] | null;
  used_within_days: number | null;
  unused_for_days: number | null;
  joined_within_days: number | null;
  chat_app: (typeof CHAT_APPS)[number] | null;
}

/** What someone can change about a draft. A part left out stays as it is. */
export interface DraftChange {
  name?: string;
  subject?: string;
  source?: EmailDraft;
  audience_id?: string | null;
  per_day?: number;
}

export const EVERYONE: AudienceRule = {
  plan: null,
  used_within_days: null,
  unused_for_days: null,
  joined_within_days: null,
  chat_app: null,
};

export interface Audience {
  id: string;
  name: string;
  rule: AudienceRule;
}

export interface AudienceCount {
  /** Would get the email. */
  people: number;
  /** Fit the rule, but turned news or all email off. */
  turned_off: number;
  /** Of people: not seen for 90 days. */
  long_unseen: number;
}

/** What someone writes. The email is made from it, so it can be opened and changed again. */
export interface EmailDraft {
  /** The words an inbox shows after the subject. */
  preview: string;
  heading: string;
  /** Markdown. {{name}} becomes the reader's first name. */
  body: string;
  button: { label: string; url: string } | null;
}

export const NO_WORDS: EmailDraft = { preview: "", heading: "", body: "", button: null };

export type BroadcastStatus = "draft" | "sending" | "paused" | "sent" | "cancelled";

export interface Broadcast {
  id: string;
  key: string;
  name: string;
  subject: string;
  audience_id: string | null;
  status: BroadcastStatus;
  per_day: number;
  waiting: number;
  owed: number;
  skipped: number;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface BroadcastDetail extends Broadcast {
  html: string;
  source: EmailDraft | null;
}

/** A broadcast on its own page: what it says, how its emails did, and why Mailroom paused it. */
export interface BroadcastView extends BroadcastDetail {
  results: Counts;
  held: string | null;
}

/** Who the email is from, as its footer and top say. */
export interface Brand {
  name: string;
  /** The postal address the law asks for at the end of every broadcast. */
  address: string;
  logo: string | null;
  site: string;
  color: string;
}

/** What the browser needs before it can show broadcasts. */
export interface DeskView {
  brand: Brand;
  /** Whether sending asks for a passkey. Only the demo does not. */
  locked: boolean;
  /** Whether that passkey is set up. */
  ready: boolean;
}

/** The longest name of a broadcast or an audience. */
export const LONGEST_NAME = 50;
export const NAME_SLOT = "{{name}}";
export const UNSUBSCRIBE_SLOT = "{{unsubscribe_url}}";
