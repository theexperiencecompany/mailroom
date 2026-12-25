import { randomBytes } from "node:crypto";
import { connect } from "../connections.ts";
import { openDb } from "../db/open.ts";
import { addToType } from "../types.ts";
import { Vault } from "../vault.ts";
import { createWorkspace, type Workspace } from "../workspace.ts";
import { createDemoDesk } from "./broadcasts.ts";
import { createDemoProviders } from "./providers.ts";
import { createDemoVisits } from "./visits.ts";

/** Some of the demo's mail is sorted, and the rest is left for you to try it on. */
const DEMO_TYPES = [
  ["Welcome", "Welcome to Tidewater"],
  ["Receipts", "Your receipt for *"],
  ["Password resets", "Reset your password"],
  ["Weekly digest", "Your week by the water"],
  ["Weekly digest", "Three gauges to watch*"],
  ["Weekly digest", "What changed in *"],
] as const;

/** A workspace with invented mail. It lives in memory and never touches the network or your data. */
export async function createDemoWorkspace(): Promise<Workspace> {
  const now = Date.now();
  const demo = createWorkspace({
    mode: "demo",
    desk: await createDemoDesk(now),
    visits: createDemoVisits(now),
    db: openDb(":memory:"),
    vault: new Vault(randomBytes(32)),
    fetch: createDemoProviders(now),
    pace: 0,
  });
  await connect(demo, "resend", { apiKey: "re_demo" });
  await connect(demo, "cloudflare", { accountId: "d".repeat(32), apiToken: "demo" });
  await connect(demo, "ses", {
    region: "eu-west-1",
    accessKeyId: "AKIADEMODEMODEMO",
    secretAccessKey: "demo",
  });
  for (const [name, pattern] of DEMO_TYPES) {
    addToType(demo.db, name, [{ field: "subject", pattern }]);
  }
  demo.engine.start();
  return demo;
}
