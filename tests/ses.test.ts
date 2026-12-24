import { describe, expect, test } from "vitest";
import { readExport, toDomain, toMessages } from "../server/providers/ses.ts";
import { connected, count, fakeProvider } from "./helpers.ts";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const seconds = (iso: string) => Date.parse(iso) / 1000;

type Event = Parameters<typeof toMessages>[0]["Insights"][number]["Events"][number];
const insights = (id: string, events: Event[]) => ({
  MessageId: id,
  FromEmailAddress: "hello@send.example",
  Subject: "Hello",
  EmailTags: [{ Name: "ses:source-tls-version", Value: "TLSv1.3" }],
  Insights: [{ Destination: "ada@inbox.example", Isp: "Gmail", Events: events }],
});
const sent = { Type: "SEND", Timestamp: seconds("2026-12-20T10:00:00Z") };

describe("mapping", () => {
  test("times are seconds, and every event keeps its own", () => {
    const [message] = toMessages(
      insights("m1", [
        sent,
        { Type: "DELIVERY", Timestamp: seconds("2026-12-20T10:00:03Z") },
        { Type: "OPEN", Timestamp: seconds("2026-12-20T11:00:00Z") },
      ]),
      new Set(),
    );
    expect(message?.sentAt).toBe(Date.parse("2026-12-20T10:00:00Z"));
    expect(message?.events).toMatchObject([
      { type: "sent", at: Date.parse("2026-12-20T10:00:00Z") },
      { type: "delivered", at: Date.parse("2026-12-20T10:00:03Z") },
      { type: "opened", at: Date.parse("2026-12-20T11:00:00Z") },
    ]);
  });

  test("a bounce carries its kind and the server's reply", () => {
    const [message] = toMessages(
      insights("m1", [
        sent,
        {
          Type: "BOUNCE",
          Timestamp: sent.Timestamp + 2,
          Details: {
            Bounce: { BounceType: "PERMANENT", DiagnosticCode: "550 5.1.1 User unknown" },
          },
        },
      ]),
      new Set(),
    );
    expect(message?.bounce).toEqual({ kind: "permanent", reply: "550 5.1.1 User unknown" });
  });

  test("an unknown event is a warning, a list change is not an email event", () => {
    const warnings = new Set<string>();
    const [message] = toMessages(
      insights("m1", [
        sent,
        { Type: "SUBSCRIPTION", Timestamp: sent.Timestamp },
        { Type: "TELEPORT", Timestamp: sent.Timestamp },
      ]),
      warnings,
    );
    expect(message?.events).toHaveLength(1);
    expect([...warnings][0]).toContain("TELEPORT");
  });

  test("domain records come from the DKIM tokens and the return path", () => {
    const domain = toDomain("send.example", "eu-west-1", {
      VerificationStatus: "SUCCESS",
      DkimAttributes: { Status: "SUCCESS", Tokens: ["abc"] },
      MailFromAttributes: { MailFromDomain: "mail.send.example", MailFromDomainStatus: "FAILED" },
    });
    expect(domain.status).toBe("verified");
    expect(domain.records.map(({ purpose, status }) => [purpose, status])).toEqual([
      ["DKIM", "verified"],
      ["Return path", "failed"],
      ["SPF", "failed"],
    ]);
    expect(domain.records[1]?.value).toContain("eu-west-1");
  });

  test("reads ids from both JSON layouts and refuses anything else", () => {
    expect(readExport('[{"MessageId":"b"},{"MessageId":"a"}]')).toEqual(["a", "b"]);
    expect(readExport('{"MessageId":"a"}\n{"MessageId":"a"}\n')).toEqual(["a"]);
    expect(readExport("")).toEqual([]);
    expect(readExport("[]")).toEqual([]);
    expect(() => readExport("Id,Subject\n1,Hi")).toThrow("unknown layout");
    expect(() => readExport('[{"Identifier":"a"}]')).toThrow("unknown layout");
  });
});

/** SES as documented: export jobs, one insight per message, signed requests. */
function sesApi(options: { ids: string[]; vdm?: string; failAfter?: number }) {
  let insightsRead = 0;
  return fakeProvider((url, body) => {
    if (url.hostname.startsWith("empty")) return new Response("[]");
    if (url.hostname.startsWith("exports")) {
      return new Response(JSON.stringify(options.ids.map((MessageId) => ({ MessageId }))));
    }
    const path = url.pathname.replace("/v2/email", "");
    if (path === "/account") {
      return Response.json({
        SendQuota: { Max24HourSend: 50000, MaxSendRate: 14, SentLast24Hours: 120 },
        VdmAttributes: { VdmEnabled: options.vdm ?? "ENABLED" },
      });
    }
    if (path === "/export-jobs") {
      const { EndDate } = JSON.parse(body).ExportDataSource.MessageInsightsDataSource;
      return Response.json({ JobId: EndDate === NOW / 1000 ? "newest" : "older" });
    }
    if (path.startsWith("/export-jobs/")) {
      const S3Url = "https://exports.s3.us-east-1.amazonaws.com/file.json?X-Amz-Signature=x";
      return path.endsWith("newest")
        ? Response.json({ JobStatus: "COMPLETED", ExportDestination: { S3Url } })
        : Response.json({
            JobStatus: "COMPLETED",
            ExportDestination: { S3Url: S3Url.replace("exports", "empty") },
          });
    }
    if (path.startsWith("/insights/")) {
      if (options.failAfter !== undefined && insightsRead >= options.failAfter) {
        return Response.json({ message: "stop here" }, { status: 418 });
      }
      insightsRead++;
      const id = decodeURIComponent(path.split("/")[2] ?? "");
      return Response.json(insights(id, [sent]));
    }
    if (path === "/list-identities") return Response.json({ EmailIdentities: [] });
    return Response.json({ SuppressedDestinationSummaries: [] });
  });
}

const connect = (fetch: ReturnType<typeof sesApi>["fetch"]) =>
  connected({
    provider: "ses",
    credentials: {
      region: "us-east-1",
      accessKeyId: "AKIAEXAMPLEEXAMPLE",
      secretAccessKey: "not-a-real-secret",
    },
    fetch,
    now: () => NOW,
  });

describe("syncing", () => {
  test("signs its requests and never sends the secret", async () => {
    const headers: Headers[] = [];
    const api = sesApi({ ids: ["a"] });
    const { id, engine } = connect((request) => {
      if (!request.url.includes("s3")) headers.push(request.headers);
      return api.fetch(request);
    });
    await engine.sync(id);
    for (const header of headers) {
      expect(header.get("authorization")).toMatch(
        /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLEEXAMPLE\/\d{8}\/us-east-1\/ses\/aws4_request/,
      );
    }
    expect(JSON.stringify([...headers.map((header) => [...header])])).not.toContain("not-a-real");
  });

  test("continues inside an export instead of reading every message again", async () => {
    const ids = Array.from({ length: 60 }, (_, index) => `m${String(index).padStart(3, "0")}`);
    let api = sesApi({ ids, failAfter: 30 });
    const { db, id, engine } = connect((request) => api.fetch(request));
    await engine.sync(id);
    expect(count(db, "messages")).toBe(25);
    api = sesApi({ ids });
    await engine.sync(id);
    expect(count(db, "messages")).toBe(60);
    const read = api.requests.filter(({ url }) => url.pathname.includes("/insights/"));
    expect(read).toHaveLength(35);
  });

  test("explains what to switch on when SES will not list emails", async () => {
    const { db, id, engine } = connect(sesApi({ ids: [], vdm: "DISABLED" }).fetch);
    await engine.sync(id);
    const row = db.prepare("SELECT error_kind, error_message FROM streams WHERE name = 'messages'");
    expect(row.get()).toMatchObject({ error_kind: "forbidden" });
    expect((row.get() as { error_message: string }).error_message).toContain(
      "Virtual Deliverability Manager",
    );
  });
});
