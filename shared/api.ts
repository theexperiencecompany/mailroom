import type { BounceReason } from "./bounce.ts";
import type { StatusFilter } from "./filters.ts";
import type { Bucket, Unit } from "./range.ts";
import type { BounceKind, EventType, Outcome } from "./status.ts";
import type { TypeRule } from "./type-rules.ts";

/** Everything the server sends to the browser. Credentials are never part of it. */

/** True, or the reason the provider cannot report it. */
export type Support = true | string;

export interface Capabilities {
  opens: Support;
  clicks: Support;
  complaints: Support;
  /** Whether each event comes with the time it happened. */
  eventTimes: Support;
  content: Support;
  domains: Support;
  suppressions: Support;
  quota: Support;
  /** How many days of history the provider itself keeps. */
  historyDays: number;
}

export interface CredentialField {
  name: string;
  label: string;
  placeholder: string;
  secret: boolean;
  /** Checked before anything is sent. */
  pattern?: string;
  patternHint?: string;
}

export interface QuotaWindow {
  period: "day" | "month";
  used: number;
  /** Null when the provider reports usage but not the limit. */
  allowed: number | null;
  resetsAt: number | null;
}

export interface ProviderInfo {
  id: string;
  name: string;
  mark: string;
  color: 1 | 2 | 3 | 4 | 5 | 6;
  capabilities: Capabilities;
  connect: {
    fields: CredentialField[];
    steps: string[];
    snippet?: { label: string; code: string };
    keysUrl: string;
    promise: string;
  };
}

export type StreamName =
  "messages" | "bounces" | "domains" | "suppressions" | "quota" | "complaints";

export interface StreamState {
  name: StreamName;
  lastOk: number | null;
  /** True while history is still being read for the first time. */
  unfinished: boolean;
  error: { kind: string; message: string } | null;
  warnings: string[];
}

export interface Connection {
  id: string;
  provider: ProviderInfo;
  label: string;
  createdAt: number;
  syncing: boolean;
  lastSync: number | null;
  nextSync: number | null;
  streams: StreamState[];
  messageCount: number;
  oldestMessage: number | null;
  quotas: QuotaWindow[];
}

export interface Workspace {
  mode: "live" | "demo";
  connections: Connection[];
  providers: ProviderInfo[];
  sendingDomains: string[];
  types: { id: number; name: string }[];
  /** Whether this Mailroom has a service that sends broadcasts. */
  broadcasts: boolean;
  /** Whether it can count the visits emails bring. */
  visits: boolean;
}

/** One type of email, how its mail did in the period, and what makes an email one. */
export interface EmailType {
  id: number;
  name: string;
  rules: TypeRule[];
  counts: Counts;
  /** Emails sent per bucket. */
  series: number[];
}

/** Emails with no type that look alike, found in all the history. */
export interface TypeSuggestion {
  name: string;
  rule: TypeRule;
  count: number;
}

export interface TypesView {
  buckets: Bucket[];
  types: EmailType[];
  /** The emails in the period that have no type. */
  unsorted: Counts;
  suggestions: TypeSuggestion[];
}

/** The visits each type's emails brought. A type that is not here has no way to be counted. */
export interface VisitsView {
  /** The first day visits were counted, as YYYY-MM-DD. */
  since: string;
  /** Visits per bucket, by the name of the type. */
  types: Record<string, number[]>;
}

/** What a set of rules would find, before it is saved. */
export interface RulesPreview {
  count: number;
  subjects: string[];
}

export interface MessageRow {
  id: number;
  connectionId: string;
  recipient: string;
  moreRecipients: number;
  testRecipient: boolean;
  subject: string;
  sender: string;
  sentAt: number;
  outcome: Outcome;
  status: EventType;
  bounceKind: BounceKind | null;
  bounceReason: BounceReason | null;
}

export interface MessagePage {
  rows: MessageRow[];
  /** How many emails each status filter would show with the other filters kept. */
  statuses: Record<StatusFilter, number>;
  total: number;
  page: number;
  pages: number;
  pageSize: number;
}

export interface TimelineEvent {
  type: EventType;
  at: number | null;
  /** With no exact time: the event happened between these two checks. */
  between: { after: number; by: number } | null;
  /** True when only our own checks bound the time, because the provider gave none. */
  noticed: boolean;
  detail: string | null;
}

export interface MessageDetail extends MessageRow {
  providerId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  replyTo: string[];
  tags: { name: string; value: string }[];
  type: { id: number; name: string } | null;
  events: TimelineEvent[];
  /** The receiving server's own words, for an email that bounced. */
  bounceReply: string | null;
  /** Neighbours in the list the message was opened from. */
  newer: number | null;
  older: number | null;
}

export interface Counts {
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  complained: number;
  bounced: number;
  pending: number;
  suppressed: number;
  failed: number;
  /** Emails sent to, and bounced from, domains that can never receive mail. */
  testSent: number;
  testBounced: number;
  /** Delivered emails from providers that report opens and clicks: the honest base for those rates. */
  openBase: number;
  clickBase: number;
}

export interface OverviewBucket extends Bucket {
  counts: Counts;
  /** Emails sent per connection id. */
  sentBy: Record<string, number>;
}

export interface BouncedDomain {
  domain: string;
  test: boolean;
  count: number;
  /** How many different addresses those bounces came from. */
  addresses: number;
  sent: number;
  reasons: { reason: BounceReason; count: number }[];
  /** Bounces per bucket, on the same axis as the chart. */
  series: number[];
}

export interface BounceReport {
  total: number;
  domains: BouncedDomain[];
  reasons: { reason: BounceReason; count: number }[];
  /** What was left out to keep the list short. */
  more: { domains: number; bounces: number };
}

export interface Overview {
  unit: Unit;
  buckets: OverviewBucket[];
  totals: Counts;
  /** The same length of time before this one, or null when we have no mail from then. */
  previous: Counts | null;
  byConnection: { connectionId: string; counts: Counts }[];
  bounces: BounceReport;
}

export interface BouncesView {
  unit: Unit;
  buckets: Bucket[];
  sent: number;
  report: BounceReport;
}

export interface DomainPlacement {
  connectionId: string;
  status: "verified" | "pending" | "failed";
  statusDetail: string;
  region: string | null;
  createdAt: number | null;
  tracksOpens: boolean | null;
  tracksClicks: boolean | null;
  records: { purpose: string; type: string; name: string; value: string; status: string }[];
}

export interface SendingDomain {
  name: string;
  /** Empty when mail was sent from it but no provider lists it. */
  placements: DomainPlacement[];
  counts: Counts;
  /** The last 7 days, whatever period is chosen: how things stand now. */
  recent: Counts;
}

export interface SuppressedAddress {
  address: string;
  entries: {
    connectionId: string;
    reason: "bounce" | "complaint" | "manual";
    scope: string | null;
    createdAt: number;
    expiresAt: number | null;
  }[];
}

export interface SuppressionPage {
  rows: SuppressedAddress[];
  /**
   * Per connection that keeps a list: addresses another provider refuses to mail and this one
   * would still try.
   */
  gaps: { connectionId: string; missing: number }[];
  total: number;
  page: number;
  pages: number;
  pageSize: number;
}
