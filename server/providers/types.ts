import type { Capabilities, CredentialField, QuotaWindow } from "../../shared/api.ts";
import type { BounceKind, EventType } from "../../shared/status.ts";
import type { Classify, Transport } from "./transport.ts";

export type Credentials = Record<string, string>;

/**
 * Something that happened to an email, as precisely as the provider knows it:
 * an exact time, a window of time, or only the fact that it happened.
 */
export type ProviderEvent = { type: EventType; detail?: string } & (
  | { at: number }
  | { after: number; by: number }
  | { at: null }
);

export interface ProviderMessage {
  /** Stable identity at the provider. The same email must always produce the same id. */
  providerId: string;
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  replyTo?: string[];
  subject: string;
  sentAt: number;
  events: ProviderEvent[];
  bounce?: ProviderBounce;
  tags?: { name: string; value: string }[];
}

export interface ProviderBounce {
  kind: BounceKind;
  /** The receiving server's own words. */
  reply: string;
}

export interface ProviderDomain {
  providerId: string;
  name: string;
  status: "verified" | "pending" | "failed";
  /** The provider's own word for the status, shown on hover. */
  statusDetail: string;
  region?: string | null;
  createdAt?: number | null;
  tracksOpens?: boolean | null;
  tracksClicks?: boolean | null;
  records: DnsRecord[];
}

export interface DnsRecord {
  purpose: string;
  type: string;
  name: string;
  value: string;
  status: "verified" | "pending" | "failed" | "unknown";
}

export interface ProviderSuppression {
  providerId: string;
  address: string;
  reason: "bounce" | "complaint" | "manual";
  scope?: string | null;
  createdAt: number;
  expiresAt?: number | null;
}

/** Complaints from providers that count them but will not say which email they were about. */
export interface ProviderDailyCount {
  day: string;
  domain: string;
  metric: "complained";
  count: number;
}

export interface MessageContent {
  html: string | null;
  text: string | null;
}

export interface AdapterContext {
  credentials: Credentials;
  transport: Transport;
  now: () => number;
}

export interface Page<T> {
  items: T[];
  /** Where to pick up if the sync stops right after these items are stored. Null on the last page. */
  resume: string | null;
  /** Things worth telling the owner, such as a status this version does not know. */
  warnings?: string[];
}

export interface Walk {
  /** Only messages sent or changed after this matter. Null asks for everything the provider still has. */
  since: number | null;
  /** The last `resume` value stored, when continuing a walk that was cut short. */
  resume: string | null;
}

export interface ProviderAdapter {
  id: string;
  name: string;
  /** The provider's glyph, as one SVG path on a 24 by 24 grid. */
  mark: string;
  /** Which of the validated chart colours stands for this provider. */
  color: 1 | 2 | 3 | 4 | 5 | 6;
  capabilities: Capabilities;
  connect: {
    fields: CredentialField[];
    /** What to do at the provider to get the credentials, one action per line. */
    steps: string[];
    keysUrl: string;
    /** Something to paste at the provider, such as a permission policy. */
    snippet?: { label: string; code: string };
    /** What the app does with the access, in plain words. */
    promise: string;
  };
  /**
   * Every request the adapter may make, matched against "METHOD https://host/path".
   * The transport refuses anything else before it reaches the network.
   */
  allow: RegExp[];
  /** Milliseconds between requests, kept well under the provider's limit. */
  pace: number;
  /** How to read refusals, when the provider does not simply use 401 and 403. */
  classify?: Classify;
  refresh: {
    /** How often to sync. */
    every: number;
    /** How far back a normal sync looks for emails whose state may have changed. */
    lookback: number;
    /** How often to walk everything the provider still has. */
    fullEvery: number;
  };
  /** Check the credentials with the cheapest possible request. Throws ProviderError when refused. */
  verify(context: AdapterContext): Promise<void>;
  messages(context: AdapterContext, walk: Walk): AsyncGenerator<Page<ProviderMessage>>;
  /** Look up why these emails bounced, for providers that leave it out of the message list. */
  bounces?(
    context: AdapterContext,
    providerIds: string[],
  ): AsyncGenerator<{ providerId: string; bounce: ProviderBounce }>;
  domains?(context: AdapterContext): Promise<ProviderDomain[]>;
  suppressions?(context: AdapterContext): Promise<ProviderSuppression[]>;
  quota?(context: AdapterContext): Promise<QuotaWindow[]>;
  dailyCounts?(context: AdapterContext, since: number): Promise<ProviderDailyCount[]>;
  content?(context: AdapterContext, providerId: string): Promise<MessageContent>;
}
