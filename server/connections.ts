import { randomUUID } from "node:crypto";
import type { Connection, ProviderInfo, StreamName } from "../shared/api.ts";
import { ProviderError } from "./providers/errors.ts";
import { PROVIDERS, providerById } from "./providers/registry.ts";
import type { Credentials, ProviderAdapter } from "./providers/types.ts";
import type { Workspace } from "./workspace.ts";

function describeProvider(adapter: ProviderAdapter): ProviderInfo {
  const { id, name, mark, color, capabilities, connect } = adapter;
  return { id, name, mark, color, capabilities, connect };
}

/** Keep only the fields the adapter asks for, and say which one is wrong before going online. */
function readCredentials(adapter: ProviderAdapter, input: Credentials): Credentials {
  const credentials: Credentials = {};
  for (const field of adapter.connect.fields) {
    const value = input[field.name]?.trim() ?? "";
    if (!value) throw new ProviderError("unauthorized", `${field.label} is empty.`);
    if (field.pattern && !new RegExp(field.pattern).test(value)) {
      throw new ProviderError("unauthorized", `${field.patternHint ?? `Check ${field.label}`}.`);
    }
    credentials[field.name] = value;
  }
  return credentials;
}

/** Check new credentials with the provider, then store them sealed and start reading. */
export async function connect(
  workspace: Workspace,
  providerId: string,
  input: Credentials,
): Promise<string> {
  const { db, engine, vault } = workspace;
  const adapter = providerById(providerId);
  const credentials = readCredentials(adapter, input);
  await adapter.verify(engine.context(adapter, credentials));
  const id = randomUUID();
  const { n: others } = db
    .prepare("SELECT COUNT(*) AS n FROM connections WHERE provider = ?")
    .get(adapter.id) as { n: number };
  db.prepare("INSERT INTO connections VALUES (?, ?, ?, ?, ?)").run(
    id,
    adapter.id,
    others === 0 ? adapter.name : `${adapter.name} ${others + 1}`,
    vault.seal(credentials),
    Date.now(),
  );
  return id;
}

/** Swap in new credentials for a connection, keeping its history. */
export async function replaceCredentials(
  workspace: Workspace,
  connectionId: string,
  input: Credentials,
): Promise<void> {
  const { db, engine, vault } = workspace;
  const { adapter } = engine.open(connectionId);
  const credentials = readCredentials(adapter, input);
  await adapter.verify(engine.context(adapter, credentials));
  db.prepare("UPDATE connections SET credentials = ? WHERE id = ?").run(
    vault.seal(credentials),
    connectionId,
  );
  db.prepare(
    "UPDATE streams SET error_kind = NULL, error_message = NULL WHERE connection_id = ?",
  ).run(connectionId);
}

export function disconnect({ db }: Workspace, connectionId: string): void {
  db.prepare("DELETE FROM connections WHERE id = ?").run(connectionId);
}

export function listConnections({ db, engine }: Workspace): Connection[] {
  const connections = db
    .prepare("SELECT id, provider, label, created_at FROM connections ORDER BY created_at")
    .all() as {
    id: string;
    provider: string;
    label: string;
    created_at: number;
  }[];
  const streams = db.prepare("SELECT * FROM streams WHERE connection_id = ? ORDER BY rowid");
  const stats = db.prepare(
    "SELECT COUNT(*) AS count, MIN(sent_at) AS oldest FROM messages WHERE connection_id = ?",
  );
  const quotas = db.prepare(
    "SELECT period, used, allowed, resets_at FROM quotas WHERE connection_id = ? ORDER BY period",
  );
  return connections.map(({ id, provider, label, created_at }) => {
    const rows = streams.all(id) as {
      name: StreamName;
      resume: string | null;
      last_ok: number | null;
      error_kind: string | null;
      error_message: string | null;
      warnings: string;
    }[];
    const { count, oldest } = stats.get(id) as { count: number; oldest: number | null };
    return {
      id,
      provider: describeProvider(providerById(provider)),
      label,
      createdAt: created_at,
      syncing: engine.isRunning(id),
      lastSync: rows.reduce<number | null>(
        (latest, row) => (row.last_ok === null ? latest : Math.max(latest ?? 0, row.last_ok)),
        null,
      ),
      nextSync: engine.nextSync(id),
      streams: rows.map((row) => ({
        name: row.name,
        lastOk: row.last_ok,
        unfinished: row.resume !== null,
        error: row.error_kind ? { kind: row.error_kind, message: row.error_message ?? "" } : null,
        warnings: JSON.parse(row.warnings) as string[],
      })),
      messageCount: count,
      oldestMessage: oldest,
      quotas: (
        quotas.all(id) as {
          period: "day" | "month";
          used: number;
          allowed: number | null;
          resets_at: number | null;
        }[]
      ).map((row) => ({
        period: row.period,
        used: row.used,
        allowed: row.allowed,
        resetsAt: row.resets_at,
      })),
    };
  });
}

export function listProviders(): ProviderInfo[] {
  return PROVIDERS.map(describeProvider);
}
