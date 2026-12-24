import { AwsV4Signer } from "aws4fetch";
import { z } from "zod";
import type { BounceKind, EventType } from "../../shared/status.ts";
import { ProviderError } from "./errors.ts";
import type {
  AdapterContext,
  DnsRecord,
  Page,
  ProviderAdapter,
  ProviderDomain,
  ProviderMessage,
  ProviderSuppression,
  Walk,
} from "./types.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const HISTORY = 30 * DAY;
const WINDOW = 5 * DAY;
/** The most an export can hold. Past it, SES returns a random sample. */
const EXPORT_LIMIT = 10_000;
const EXPORT_POLLS = 180;
const PAGE_SIZE = 25;

const POLICY = JSON.stringify(
  {
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Action: [
          "ses:GetAccount",
          "ses:ListEmailIdentities",
          "ses:GetEmailIdentity",
          "ses:ListSuppressedDestinations",
          "ses:CreateExportJob",
          "ses:GetExportJob",
          "ses:GetMessageInsights",
        ],
        Resource: "*",
      },
    ],
  },
  null,
  2,
);

const accountSchema = z.object({
  SendQuota: z.object({ Max24HourSend: z.number(), SentLast24Hours: z.number() }),
  VdmAttributes: z.object({ VdmEnabled: z.string() }).nullish(),
});
const jobSchema = z.object({
  JobStatus: z.string(),
  ExportDestination: z.object({ S3Url: z.string().nullish() }).nullish(),
  FailureInfo: z.object({ ErrorMessage: z.string().nullish() }).nullish(),
});
const insightsSchema = z.object({
  MessageId: z.string(),
  FromEmailAddress: z.string(),
  Subject: z.string().nullish(),
  EmailTags: z.array(z.object({ Name: z.string(), Value: z.string() })).nullish(),
  Insights: z.array(
    z.object({
      Destination: z.string(),
      Events: z.array(
        z.object({
          Type: z.string(),
          Timestamp: z.number(),
          Details: z
            .object({
              Bounce: z
                .object({
                  BounceType: z.enum(["UNDETERMINED", "TRANSIENT", "PERMANENT"]),
                  DiagnosticCode: z.string().nullish(),
                })
                .nullish(),
            })
            .nullish(),
        }),
      ),
    }),
  ),
});
type Insights = z.infer<typeof insightsSchema>;

const EVENTS: Record<string, EventType | null> = {
  SEND: "sent",
  DELIVERY: "delivered",
  DELIVERY_DELAY: "delayed",
  OPEN: "opened",
  CLICK: "clicked",
  BOUNCE: "bounced",
  COMPLAINT: "complained",
  REJECT: "failed",
  RENDERING_FAILURE: "failed",
  // A change to someone's list preferences says nothing about delivery.
  SUBSCRIPTION: null,
};

async function call<T>(
  { credentials, transport }: AdapterContext,
  method: "GET" | "POST",
  path: string,
  schema: z.ZodType<T>,
  payload?: unknown,
): Promise<T> {
  const { region = "", accessKeyId = "", secretAccessKey = "" } = credentials;
  const body = payload === undefined ? undefined : JSON.stringify(payload);
  const signed = await new AwsV4Signer({
    method,
    url: `https://email.${region}.amazonaws.com/v2/email${path}`,
    headers: body ? { "Content-Type": "application/json" } : {},
    body,
    accessKeyId,
    secretAccessKey,
    region,
    service: "ses",
  }).sign();
  const headers = Object.fromEntries(signed.headers);
  return transport.json({ method, url: signed.url.href, headers, body }, schema);
}

export function toMessages(insights: Insights, warnings: Set<string>): ProviderMessage[] {
  return insights.Insights.map(({ Destination: to, Events }) => {
    const message: ProviderMessage = {
      providerId: `${insights.MessageId} ${to}`,
      from: insights.FromEmailAddress,
      to: [to],
      subject: insights.Subject ?? "",
      sentAt: Math.min(...Events.map((event) => event.Timestamp * 1000)),
      tags: (insights.EmailTags ?? []).map(({ Name: name, Value: value }) => ({ name, value })),
      events: [],
    };
    for (const { Type, Timestamp, Details } of Events) {
      const type = EVENTS[Type];
      if (type === undefined) {
        warnings.add(`Amazon SES reported an event Mailroom does not know: ${Type}`);
      }
      if (!type) continue;
      const bounce = Details?.Bounce;
      const reply = bounce?.DiagnosticCode ?? "";
      message.events.push({ type, at: Timestamp * 1000, detail: reply || undefined });
      if (bounce) {
        message.bounce = { kind: bounce.BounceType.toLowerCase() as BounceKind, reply };
      }
    }
    return message;
  }).filter((message) => message.events.length > 0);
}

/**
 * Pull the message ids out of an export file.
 *
 * AWS documents how to ask for this file but not what is in it, so only the id is read here.
 * Everything else comes from GetMessageInsights, which is documented.
 */
export function readExport(file: string): string[] {
  const trimmed = file.trim();
  let rows: unknown[] = [];
  try {
    rows = trimmed.startsWith("[")
      ? (JSON.parse(trimmed) as unknown[])
      : trimmed
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line) as unknown);
  } catch {
    rows = [null];
  }
  const ids = rows.map((row) => (row as Record<string, unknown> | null)?.MessageId);
  if (!ids.every((id) => typeof id === "string")) {
    throw new ProviderError("unexpected", "Amazon SES wrote its export in an unknown layout.");
  }
  return [...new Set(ids)].sort();
}

async function exportIds(context: AdapterContext, from: number, to: number): Promise<string[]> {
  const { JobId } = await call(context, "POST", "/export-jobs", z.object({ JobId: z.string() }), {
    ExportDataSource: {
      MessageInsightsDataSource: {
        StartDate: Math.floor(from / 1000),
        EndDate: Math.ceil(to / 1000),
        MaxResults: EXPORT_LIMIT,
      },
    },
    ExportDestination: { DataFormat: "JSON" },
  });
  for (let poll = 0; poll < EXPORT_POLLS; poll++) {
    const job = await call(context, "GET", `/export-jobs/${encodeURIComponent(JobId)}`, jobSchema);
    if (job.JobStatus === "FAILED" || job.JobStatus === "CANCELLED") {
      const reason = job.FailureInfo?.ErrorMessage ?? "Amazon SES could not export your messages.";
      throw new ProviderError("unexpected", reason);
    }
    const url = job.ExportDestination?.S3Url;
    if (job.JobStatus === "COMPLETED" && url) {
      return readExport((await context.transport.send({ url })).text);
    }
  }
  throw new ProviderError("unavailable", "Amazon SES took too long to export your messages.");
}

async function* messages(
  context: AdapterContext,
  walk: Walk,
): AsyncGenerator<Page<ProviderMessage>> {
  const account = await call(context, "GET", "/account", accountSchema);
  if (account.VdmAttributes?.VdmEnabled !== "ENABLED") {
    throw new ProviderError(
      "forbidden",
      "Amazon SES only lists emails when Virtual Deliverability Manager is on for this region.",
    );
  }
  const end = context.now();
  const [resumeFrom, resumeAfter = ""] = walk.resume?.split(" ") ?? [];
  let from = Math.max(resumeFrom ? Number(resumeFrom) : (walk.since ?? 0), end - HISTORY);
  // Only skip ids when still inside the window they were read from.
  let after = from === Number(resumeFrom) ? resumeAfter : "";
  let width = WINDOW;
  while (from < end) {
    const to = Math.min(end, from + width);
    const ids = await exportIds(context, from, to);
    if (ids.length >= EXPORT_LIMIT) {
      width = Math.floor((to - from) / 2);
      if (width < MINUTE) {
        throw new ProviderError("unexpected", "Amazon SES holds too many emails in one minute.");
      }
      continue;
    }
    const left = ids.filter((id) => id > after);
    for (let start = 0; start < left.length; start += PAGE_SIZE) {
      const page = left.slice(start, start + PAGE_SIZE);
      const warnings = new Set<string>();
      const items: ProviderMessage[] = [];
      for (const id of page) {
        const path = `/insights/${encodeURIComponent(id)}/`;
        items.push(...toMessages(await call(context, "GET", path, insightsSchema), warnings));
      }
      yield { items, resume: `${from} ${page.at(-1)}`, warnings: [...warnings] };
    }
    after = "";
    from = to;
    yield { items: [], resume: from < end ? String(from) : null };
  }
}

type Verification = "SUCCESS" | "PENDING" | "NOT_STARTED" | "FAILED" | "TEMPORARY_FAILURE";
const verification = z.enum(["SUCCESS", "PENDING", "NOT_STARTED", "FAILED", "TEMPORARY_FAILURE"]);

function toStatus(status: Verification): ProviderDomain["status"] {
  if (status === "SUCCESS") return "verified";
  return status === "PENDING" || status === "NOT_STARTED" ? "pending" : "failed";
}

const identityList = z.object({
  EmailIdentities: z.array(z.object({ IdentityName: z.string(), IdentityType: z.string() })),
  NextToken: z.string().nullish(),
});
const identitySchema = z.object({
  VerificationStatus: verification,
  DkimAttributes: z
    .object({ Status: verification, Tokens: z.array(z.string()).nullish() })
    .nullish(),
  MailFromAttributes: z
    .object({
      MailFromDomain: z.string().nullish(),
      MailFromDomainStatus: verification.nullish(),
    })
    .nullish(),
});

export function toDomain(
  name: string,
  region: string,
  identity: z.infer<typeof identitySchema>,
): ProviderDomain {
  const { DkimAttributes: dkim, MailFromAttributes: mailFrom } = identity;
  const records: DnsRecord[] = (dkim?.Tokens ?? []).map((token) => ({
    purpose: "DKIM",
    type: "CNAME",
    name: `${token}._domainkey.${name}`,
    value: `${token}.dkim.amazonses.com`,
    status: dkim ? toStatus(dkim.Status) : "unknown",
  }));
  if (mailFrom?.MailFromDomain) {
    const status = mailFrom.MailFromDomainStatus
      ? toStatus(mailFrom.MailFromDomainStatus)
      : "unknown";
    records.push(
      {
        purpose: "Return path",
        type: "MX",
        name: mailFrom.MailFromDomain,
        value: `10 feedback-smtp.${region}.amazonses.com`,
        status,
      },
      {
        purpose: "SPF",
        type: "TXT",
        name: mailFrom.MailFromDomain,
        value: "v=spf1 include:amazonses.com ~all",
        status,
      },
    );
  }
  return {
    providerId: name,
    name,
    status: toStatus(identity.VerificationStatus),
    statusDetail: identity.VerificationStatus.toLowerCase().replaceAll("_", " "),
    region,
    records,
  };
}

async function domains(context: AdapterContext): Promise<ProviderDomain[]> {
  const found: ProviderDomain[] = [];
  for (let token: string | null | undefined; ; ) {
    const page = await call(context, "POST", "/list-identities", identityList, {
      PageSize: 100,
      ...(token ? { NextToken: token } : {}),
    });
    for (const { IdentityName: name, IdentityType: type } of page.EmailIdentities) {
      if (type === "EMAIL_ADDRESS") continue;
      const path = `/identities/${encodeURIComponent(name)}`;
      const identity = await call(context, "GET", path, identitySchema);
      found.push(toDomain(name, context.credentials.region ?? "", identity));
    }
    token = page.NextToken;
    if (!token) return found;
  }
}

const suppressionPage = z.object({
  SuppressedDestinationSummaries: z
    .array(
      z.object({
        EmailAddress: z.string(),
        LastUpdateTime: z.number(),
        Reason: z.enum(["BOUNCE", "COMPLAINT"]),
      }),
    )
    .nullish(),
  NextToken: z.string().nullish(),
});

async function suppressions(context: AdapterContext): Promise<ProviderSuppression[]> {
  const found: ProviderSuppression[] = [];
  for (let token = ""; ; ) {
    const path = `/suppression/addresses?PageSize=1000${token}`;
    const page = await call(context, "GET", path, suppressionPage);
    for (const entry of page.SuppressedDestinationSummaries ?? []) {
      found.push({
        providerId: entry.EmailAddress,
        address: entry.EmailAddress,
        reason: entry.Reason === "BOUNCE" ? "bounce" : "complaint",
        createdAt: entry.LastUpdateTime * 1000,
      });
    }
    if (!page.NextToken) return found;
    token = `&NextToken=${encodeURIComponent(page.NextToken)}`;
  }
}

export const ses: ProviderAdapter = {
  id: "ses",
  name: "Amazon SES",
  mark: "M4.6 3h14.8A2.6 2.6 0 0 1 22 5.6v8.8a2.6 2.6 0 0 1-2.6 2.6H4.6A2.6 2.6 0 0 1 2 14.4V5.6A2.6 2.6 0 0 1 4.6 3Zm.35 2.2L12 10.4l7.05-5.2H4.95Zm14.85 2.15-7.15 5.3a1.1 1.1 0 0 1-1.3 0L4.2 7.35v7.05c0 .22.18.4.4.4h14.8a.4.4 0 0 0 .4-.4V7.35ZM3.1 18.7a1 1 0 0 1 1.4-.2c4.6 3.3 10.4 3.3 15 0a1 1 0 0 1 1.17 1.62c-5.3 3.8-12.04 3.8-17.34 0a1 1 0 0 1-.23-1.42Z",
  color: 3,
  capabilities: {
    opens: true,
    clicks: true,
    complaints: true,
    eventTimes: true,
    content: "Amazon SES does not keep what an email said",
    domains: true,
    suppressions: true,
    quota: true,
    historyDays: 30,
  },
  connect: {
    fields: [
      {
        name: "region",
        label: "Region",
        placeholder: "us-east-1",
        secret: false,
        pattern: "^[a-z]{2}(-[a-z]+)+-\\d$",
        patternHint: "A region looks like us-east-1",
      },
      {
        name: "accessKeyId",
        label: "Access key ID",
        placeholder: "AKIA",
        secret: false,
        pattern: "^[A-Z0-9]{16,128}$",
        patternHint: "An access key ID is capital letters and digits",
      },
      { name: "secretAccessKey", label: "Secret access key", placeholder: "Secret", secret: true },
    ],
    steps: [
      "Turn on Virtual Deliverability Manager in the SES region you send from. SES lists emails only while it is on, and AWS charges for it.",
      "Create an IAM user for Mailroom and give it the policy below.",
      "Create an access key for that user.",
    ],
    snippet: { label: "IAM policy", code: POLICY },
    keysUrl: "https://console.aws.amazon.com/iam/home#/users",
    promise:
      "Mailroom cannot send with this policy. To list emails it asks SES to write an export file, which changes nothing in your account.",
  },
  allow: [
    /^GET https:\/\/email\.[a-z0-9-]+\.amazonaws\.com\/v2\/email\/(account|identities\/|suppression\/addresses|insights\/|export-jobs\/)/,
    /^POST https:\/\/email\.[a-z0-9-]+\.amazonaws\.com\/v2\/email\/(list-identities|export-jobs)$/,
    /^GET https:\/\/([a-z0-9-]+\.)*s3[.-][a-z0-9.-]*amazonaws\.com\//,
  ],
  // GetMessageInsights and CreateExportJob both allow one request a second.
  pace: 1050,
  classify: (status, message) =>
    status === 403 && !/not authorized to perform/i.test(message) ? "unauthorized" : null,
  refresh: { every: 30 * MINUTE, lookback: 2 * DAY, fullEvery: 7 * DAY },

  async verify(context) {
    await call(context, "GET", "/account", accountSchema);
  },
  messages,
  domains,
  suppressions,

  async quota(context) {
    const { SendQuota } = await call(context, "GET", "/account", accountSchema);
    const { Max24HourSend: allowed, SentLast24Hours: used } = SendQuota;
    return [{ period: "day", used, allowed: allowed < 0 ? null : allowed, resetsAt: null }];
  },
};
