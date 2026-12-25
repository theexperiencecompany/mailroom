import type { Desk } from "./broadcasts/desk.ts";
import type { Db } from "./db/open.ts";
import type { Fetch } from "./providers/transport.ts";
import { SyncEngine } from "./sync/engine.ts";
import type { Vault } from "./vault.ts";
import type { Visits } from "./visits.ts";

/** Everything one set of data needs. Live and demo each get their own and share nothing. */
export interface Workspace {
  mode: "live" | "demo";
  db: Db;
  vault: Vault;
  engine: SyncEngine;
  /** What broadcasts need; null when no service sends them. */
  desk: Desk | null;
  /** What counts the visits emails bring; null when nothing does. */
  visits: Visits | null;
}

export function createWorkspace(options: {
  mode: Workspace["mode"];
  db: Db;
  vault: Vault;
  fetch: Fetch;
  desk?: Desk | null;
  visits?: Visits | null;
  /** Overrides how far apart requests are spaced. */
  pace?: number;
}): Workspace {
  const { mode, db, vault, fetch, pace, desk = null, visits = null } = options;
  return { mode, db, vault, desk, visits, engine: new SyncEngine({ db, vault, fetch, pace }) };
}
