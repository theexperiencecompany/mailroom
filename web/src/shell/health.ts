import type { Connection } from "../../../shared/api.ts";
import { ago } from "../lib/format.ts";

export type Health = "syncing" | "ok" | "partial" | "broken" | "waiting";

/** One word for how a connection is doing, and the sentence behind it. */
export function connectionHealth(connection: Connection): { health: Health; note: string } {
  const failed = connection.streams.filter(({ error }) => error);
  if (failed.some(({ error }) => error?.kind === "unauthorized")) {
    return { health: "broken", note: "Key refused" };
  }
  if (connection.syncing) return { health: "syncing", note: "Syncing" };
  if (failed.length > 0) return { health: "partial", note: "Some data is missing" };
  if (connection.lastSync === null) return { health: "waiting", note: "Not synced yet" };
  return { health: "ok", note: ago(connection.lastSync) };
}
