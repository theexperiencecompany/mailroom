import type { Fetch } from "../providers/transport.ts";
import { createDataset, DEMO_DOMAINS, type DemoEmail, toHtml } from "./dataset.ts";

const HOUR = 3_600_000;
const iso = (time: number) => new Date(time).toISOString();
const seconds = (time: number) => Math.floor(time / 1000);

/**
 * Stands in for the providers in demo mode. It answers in each provider's own format, so demo
 * mail goes through the same adapters, sync and storage as real mail.
 */
export function createDemoProviders(now: number): Fetch {
  const emails = createDataset(now);
  const of = (provider: DemoEmail["provider"]) =>
    emails.filter((email) => email.provider === provider);
  const resend = answerAsResend(of("resend").reverse(), now);
  const cloudflare = answerAsCloudflare(of("cloudflare"), now);
  const ses = answerAsSes(of("ses"), now);
  return async (request) => {
    const url = new URL(request.url);
    if (url.hostname === "api.resend.com") return resend(url);
    if (url.hostname === "api.cloudflare.com") return cloudflare(url, await request.text());
    if (url.hostname.endsWith(".amazonaws.com")) return ses(url, await request.text());
    return new Response(null, { status: 404 });
  };
}

const RESEND_WORDS: Record<string, string> = { delayed: "delivery_delayed" };

function answerAsResend(emails: DemoEmail[], now: number) {
  const byId = new Map(emails.map((email) => [email.id, email]));
  const list = (data: unknown[], has_more = false) => Response.json({ has_more, data });
  const domain = {
    id: "demo-domain",
    name: DEMO_DOMAINS.main,
    status: "verified",
    created_at: iso(now - 400 * 24 * HOUR),
    region: "eu-west-1",
    open_tracking: true,
    click_tracking: true,
  };
  const record = (purpose: string, type: string, name: string, value: string) => ({
    record: purpose,
    type,
    name,
    value,
    status: "verified",
  });

  return (url: URL): Response => {
    const [, section, id] = url.pathname.split("/");
    if (section === "domains") {
      if (!id) return list([domain]);
      return Response.json({
        ...domain,
        records: [
          record("SPF", "MX", "send", "feedback-smtp.eu-west-1.amazonses.com"),
          record("SPF", "TXT", "send", "v=spf1 include:amazonses.com ~all"),
          record(
            "DKIM",
            "TXT",
            "resend._domainkey",
            "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDdemo",
          ),
        ],
      });
    }
    if (section === "suppressions") {
      return list(
        suppressed(emails).map(({ id: source, to, events }) => ({
          id: `suppression-${source}`,
          email: to,
          origin: events.at(-1)?.type === "complained" ? "complaint" : "bounce",
          created_at: iso(events.at(-1)?.at ?? now),
        })),
      );
    }
    if (id === "metrics") {
      const asked = url.searchParams.get("email_id")?.split(",") ?? [];
      return Response.json({ data: asked.flatMap((key) => hours(byId.get(key))) });
    }
    if (id) {
      const email = byId.get(id);
      if (!email) return Response.json({ message: "Email not found" }, { status: 404 });
      const type = email.bounce?.kind.replace(/^./, (letter) => letter.toUpperCase());
      return Response.json({
        html: toHtml(email),
        text: `${email.subject}\n\n${email.body}`,
        ...(email.bounce && {
          bounce: { type, subType: "General", diagnosticCode: [`smtp; ${email.bounce.reply}`] },
        }),
      });
    }
    const limit = Number(url.searchParams.get("limit"));
    const after = url.searchParams.get("after");
    const start = after ? emails.findIndex((email) => email.id === after) + 1 : 0;
    const page = emails.slice(start, start + limit).map((email) => {
      const last = email.events.at(-1)?.type ?? "sent";
      return {
        id: email.id,
        from: email.from,
        to: [email.to],
        subject: email.subject,
        created_at: iso(email.events[0]?.at ?? now),
        last_event: RESEND_WORDS[last] ?? last,
      };
    });
    return list(page, start + limit < emails.length);
  };
}

/** One email's events counted per hour, as Resend's metrics return them. */
function hours(email: DemoEmail | undefined) {
  if (!email) return [];
  const none = {
    delivered: 0,
    delivery_delayed: 0,
    opened: 0,
    clicked: 0,
    bounced: 0,
    complained: 0,
    suppressed: 0,
    failed: 0,
  };
  return email.events
    .filter(({ type }) => type !== "sent")
    .map(({ type, at }) => ({
      email_id: email.id,
      period: iso(Math.floor(at / HOUR) * HOUR).slice(0, 19),
      ...none,
      [RESEND_WORDS[type] ?? type]: 1,
    }));
}

const suppressed = (emails: DemoEmail[]) =>
  emails.filter(
    ({ bounce, events }) =>
      (bounce?.kind === "permanent" && !bounce.reply.includes("5.4.4")) ||
      events.at(-1)?.type === "complained",
  );

const CLOUDFLARE_WORDS: Record<string, string> = {
  delayed: "deferred",
  bounced: "deliveryFailed",
  suppressed: "rejected",
};

function answerAsCloudflare(emails: DemoEmail[], now: number) {
  const rows = emails
    .flatMap((email) =>
      email.events.map(({ type, at }, index) => ({
        datetime: iso(at),
        messageId: `<${email.id}@${DEMO_DOMAINS.main}>`,
        from: email.from,
        to: email.to,
        envelopeTo: email.to,
        subject: email.subject,
        status: CLOUDFLARE_WORDS[type] ?? type,
        errorCause: "",
        errorDetail: type === "bounced" ? (email.bounce?.reply ?? "") : "",
        isLastEvent: Number(index === email.events.length - 1),
        sampleInterval: 1,
      })),
    )
    .sort((a, b) => a.datetime.localeCompare(b.datetime));
  const today = new Date(now).setUTCHours(0, 0, 0, 0);
  const page = (result: unknown[]) => Response.json({ result, result_info: { total_pages: 1 } });

  return (url: URL, body: string): Response => {
    const path = url.pathname;
    if (path.endsWith("/graphql")) {
      const { query, variables } = JSON.parse(body);
      const account = query.includes("emailComplaints")
        ? {
            emailComplaintsAdaptiveGroups: [
              {
                count: 1,
                dimensions: {
                  deliveryDate: iso(now - 4 * 24 * HOUR).slice(0, 10),
                  sendingDomain: DEMO_DOMAINS.main,
                },
              },
            ],
          }
        : {
            emailSendingAdaptive: rows.filter(
              ({ datetime }) => datetime >= variables.from && datetime < variables.to,
            ),
          };
      return Response.json({ data: { viewer: { accounts: [account] } }, errors: null });
    }
    if (path.endsWith("/limits")) {
      const sent = emails.filter(({ events }) => (events[0]?.at ?? 0) >= today).length;
      return Response.json({
        result: {
          quota: { value: 2000, unit: "day" },
          usage: { sent, over_quota: false, resets_at: iso(today + 24 * HOUR) },
        },
      });
    }
    if (path.endsWith("/suppressions")) {
      const result = suppressed(emails).map(({ id, to, events }) => ({
        id,
        email: to,
        reason: "hard_bounce",
        created_at: iso(events.at(-1)?.at ?? now),
        expires_at: null,
        scope: { type: "sending_domain", value: DEMO_DOMAINS.main },
      }));
      return Response.json({ result, result_info: { next_cursor: null } });
    }
    if (path.includes("/messages/")) {
      const email = emails.find(({ id }) => decodeURIComponent(path).includes(`<${id}@`));
      if (!email) return Response.json({ errors: [{ message: "not found" }] }, { status: 404 });
      return new Response(
        `Subject: ${email.subject}\r\nContent-Type: text/html; charset=utf-8\r\n\r\n${toHtml(email)}`,
      );
    }
    if (path.endsWith("/zones")) return page([{ id: "demo-zone" }]);
    if (path.endsWith("/subdomains")) {
      const created = iso(now - 13 * 24 * HOUR);
      return page([{ tag: "demo", name: DEMO_DOMAINS.main, enabled: true, created }]);
    }
    return page([
      {
        type: "TXT",
        name: `cf-bounce.${DEMO_DOMAINS.main}`,
        content: "v=spf1 include:_spf.demo ~all",
      },
      {
        type: "TXT",
        name: `cf-bounce._domainkey.${DEMO_DOMAINS.main}`,
        content: "v=DKIM1; p=MIIBdemo",
      },
    ]);
  };
}

const SES_WORDS: Record<string, string> = {
  sent: "SEND",
  delivered: "DELIVERY",
  delayed: "DELIVERY_DELAY",
  opened: "OPEN",
  clicked: "CLICK",
  bounced: "BOUNCE",
  complained: "COMPLAINT",
};

function answerAsSes(emails: DemoEmail[], now: number) {
  const byId = new Map(emails.map((email) => [email.id, email]));
  const exports: string[][] = [];

  return (url: URL, body: string): Response => {
    if (url.hostname.startsWith("demo.s3.")) {
      const ids = exports[Number(url.pathname.slice(1))] ?? [];
      return Response.json(ids.map((MessageId) => ({ MessageId })));
    }
    const [section, id = ""] = url.pathname.replace("/v2/email/", "").split("/");
    const key = decodeURIComponent(id);
    switch (section) {
      case "account":
        return Response.json({
          SendQuota: {
            Max24HourSend: 50_000,
            MaxSendRate: 14,
            SentLast24Hours: emails.filter(({ events }) => (events[0]?.at ?? 0) > now - 24 * HOUR)
              .length,
          },
          VdmAttributes: { VdmEnabled: "ENABLED" },
        });
      case "export-jobs": {
        if (id) {
          const S3Url = `https://demo.s3.eu-west-1.amazonaws.com/${key}`;
          return Response.json({ JobStatus: "COMPLETED", ExportDestination: { S3Url } });
        }
        const { StartDate, EndDate } = JSON.parse(body).ExportDataSource.MessageInsightsDataSource;
        const inside = emails.filter(({ events }) => {
          const sent = seconds(events[0]?.at ?? 0);
          return sent >= StartDate && sent <= EndDate;
        });
        exports.push(inside.map((email) => email.id));
        return Response.json({ JobId: String(exports.length - 1) });
      }
      case "insights": {
        const email = byId.get(key);
        if (!email) return Response.json({ message: "Not found" }, { status: 404 });
        return Response.json({
          MessageId: email.id,
          FromEmailAddress: email.from,
          Subject: email.subject,
          EmailTags: [{ Name: "campaign", Value: "weekly" }],
          Insights: [
            {
              Destination: email.to,
              Events: email.events.map(({ type, at }) => ({
                Type: SES_WORDS[type],
                Timestamp: seconds(at),
                ...(type === "bounced" &&
                  email.bounce && {
                    Details: {
                      Bounce: {
                        BounceType: email.bounce.kind.toUpperCase(),
                        DiagnosticCode: email.bounce.reply,
                      },
                    },
                  }),
              })),
            },
          ],
        });
      }
      case "list-identities":
        return Response.json({
          EmailIdentities: [{ IdentityName: DEMO_DOMAINS.news, IdentityType: "DOMAIN" }],
        });
      case "identities":
        return Response.json({
          VerificationStatus: "SUCCESS",
          DkimAttributes: { Status: "SUCCESS", Tokens: ["demo1", "demo2", "demo3"] },
          MailFromAttributes: {
            MailFromDomain: `mail.${DEMO_DOMAINS.news}`,
            MailFromDomainStatus: "PENDING",
          },
        });
      default:
        return Response.json({
          SuppressedDestinationSummaries: suppressed(emails).map(({ to, events }) => ({
            EmailAddress: to,
            Reason: events.at(-1)?.type === "complained" ? "COMPLAINT" : "BOUNCE",
            LastUpdateTime: seconds(events.at(-1)?.at ?? now),
          })),
        });
    }
  };
}
