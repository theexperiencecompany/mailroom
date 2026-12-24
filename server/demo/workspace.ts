import { randomBytes } from "node:crypto";
import { connect } from "../connections.ts";
import { openDb } from "../db/open.ts";
import { Vault } from "../vault.ts";
import { createWorkspace, type Workspace } from "../workspace.ts";
import { createDemoProviders } from "./providers.ts";

/** A workspace with invented mail. It lives in memory and never touches the network or your data. */
export async function createDemoWorkspace(): Promise<Workspace> {
  const demo = createWorkspace({
    mode: "demo",
    db: openDb(":memory:"),
    vault: new Vault(randomBytes(32)),
    fetch: createDemoProviders(Date.now()),
    pace: 0,
  });
  await connect(demo, "resend", { apiKey: "re_demo" });
  await connect(demo, "cloudflare", { accountId: "d".repeat(32), apiToken: "demo" });
  await connect(demo, "ses", {
    region: "eu-west-1",
    accessKeyId: "AKIADEMODEMODEMO",
    secretAccessKey: "demo",
  });
  demo.engine.start();
  return demo;
}
