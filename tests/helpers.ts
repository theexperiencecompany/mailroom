import { randomBytes, randomUUID } from "node:crypto";
import { type Db, openDb } from "../server/db/open.ts";
import type { Fetch } from "../server/providers/transport.ts";
import type { Credentials } from "../server/providers/types.ts";
import { SyncEngine } from "../server/sync/engine.ts";
import { Vault } from "../server/vault.ts";

export interface Recorded {
  method: string;
  url: URL;
  body: string;
}

/** A fake provider: answers from the handler and remembers every request it was sent. */
export function fakeProvider(handler: (url: URL, body: string) => Response | Promise<Response>): {
  fetch: Fetch;
  requests: Recorded[];
} {
  const requests: Recorded[] = [];
  return {
    requests,
    fetch: async (request) => {
      const url = new URL(request.url);
      const body = await request.text();
      requests.push({ method: request.method, url, body });
      return handler(url, body);
    },
  };
}

export function connected(options: {
  provider: string;
  credentials: Credentials;
  fetch: Fetch;
  now?: () => number;
}): { db: Db; id: string; engine: SyncEngine } {
  const db = openDb(":memory:");
  const vault = new Vault(randomBytes(32));
  const id = randomUUID();
  db.prepare("INSERT INTO connections VALUES (?, ?, ?, ?, ?)").run(
    id,
    options.provider,
    options.provider,
    vault.seal(options.credentials),
    0,
  );
  const { fetch, now } = options;
  return { db, id, engine: new SyncEngine({ db, vault, fetch, now, pace: 0 }) };
}

export const count = (db: Db, sql: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get() as { n: number }).n;
