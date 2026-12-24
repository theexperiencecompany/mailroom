import type { Db } from "./db/open.ts";
import type { Fetch } from "./providers/transport.ts";
import { SyncEngine } from "./sync/engine.ts";
import type { Vault } from "./vault.ts";

/** Everything one set of data needs. Live and demo each get their own and share nothing. */
export interface Workspace {
  mode: "live" | "demo";
  db: Db;
  vault: Vault;
  engine: SyncEngine;
}

export function createWorkspace(options: {
  mode: Workspace["mode"];
  db: Db;
  vault: Vault;
  fetch: Fetch;
  /** Overrides how far apart requests are spaced. */
  pace?: number;
}): Workspace {
  const { mode, db, vault, fetch, pace } = options;
  return { mode, db, vault, engine: new SyncEngine({ db, vault, fetch, pace }) };
}
