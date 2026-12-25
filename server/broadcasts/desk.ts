import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Brand } from "../../shared/broadcasts.ts";
import type { Db } from "../db/open.ts";
import type { Fetch } from "../providers/transport.ts";
import { Passkeys } from "./passkey.ts";
import { BroadcastService } from "./service.ts";

/** Everything broadcasts need. A Mailroom without a service to send them has no desk. */
export interface Desk {
  service: BroadcastService;
  brand: Brand;
  /** Null only in the demo, where nothing is really sent. */
  passkeys: Passkeys | null;
}

const brandFile = z.object({
  name: z.string().min(1),
  address: z.string().min(1),
  logo: z.url().nullable().default(null),
  site: z.url(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
});

/** Read the desk from the environment and data/brand.json. Half a setup stops the start, with words. */
export function openDesk(options: {
  db: Db;
  data: string;
  origin: string;
  fetch: Fetch;
  env: NodeJS.ProcessEnv;
}): Desk | null {
  const { db, data, origin, fetch, env } = options;
  const { MAILROOM_BROADCASTS_URL: url, MAILROOM_BROADCASTS_TOKEN: token } = env;
  if (!url && !token) return null;
  if (!url || !token) {
    throw new Error("Broadcasts need both MAILROOM_BROADCASTS_URL and MAILROOM_BROADCASTS_TOKEN.");
  }
  const path = join(data, "brand.json");
  if (!existsSync(path)) {
    throw new Error(
      `Broadcasts need ${path}: the name, postal address, site and colour they show.`,
    );
  }
  return {
    service: new BroadcastService({ url, token, fetch }),
    brand: brandFile.parse(JSON.parse(readFileSync(path, "utf8"))),
    passkeys: new Passkeys(db, origin),
  };
}
