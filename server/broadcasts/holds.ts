import type { Counts } from "../../shared/api.ts";
import type { Broadcast } from "../../shared/broadcasts.ts";
import { LIMITS } from "../../shared/limits.ts";
import type { Db } from "../db/open.ts";
import type { Desk } from "./desk.ts";
import { broadcastResults } from "./results.ts";
import type { BroadcastService } from "./service.ts";

const MINUTE = 60_000;
/** Below this, a few bad addresses move the rate too much to stop anything. */
const ENOUGH_SENT = 200;

const percent = (rate: number) => `${(rate * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** Why sending should stop, or null while it is going well. */
export function riskOf({ sent, delivered, bounced, complained }: Counts): string | null {
  if (sent < ENOUGH_SENT) return null;
  if (bounced / sent >= LIMITS.bounced.risk) {
    return `${bounced} of ${sent} emails bounced. Providers step in at ${percent(LIMITS.bounced.risk)}.`;
  }
  if (delivered > 0 && complained / delivered >= LIMITS.complained.risk) {
    return `${complained} of ${delivered} people marked it as spam. Providers step in at ${percent(LIMITS.complained.risk)}.`;
  }
  return null;
}

export function heldBecause(db: Db, broadcastId: string): string | null {
  const row = db.prepare("SELECT reason FROM holds WHERE broadcast_id = ?").get(broadcastId);
  return (row as { reason: string } | undefined)?.reason ?? null;
}

/** Pause every broadcast that is hurting the sender's name, once each. Then a person decides. */
export async function holdRisky(db: Db, service: BroadcastService, now: number): Promise<void> {
  const sending = ({ status }: Broadcast) => status === "sending";
  for (const broadcast of (await service.broadcasts()).filter(sending)) {
    const reason = riskOf(broadcastResults(db, broadcast, now));
    if (!reason || heldBecause(db, broadcast.id)) continue;
    await service.move(broadcast.id, "pause");
    db.prepare("INSERT INTO holds VALUES (?, ?, ?)").run(broadcast.id, reason, now);
  }
}

/** Look at the broadcasts being sent every minute, for as long as Mailroom runs. */
export function watchBroadcasts(db: Db, { service }: Desk): void {
  setInterval(() => {
    holdRisky(db, service, Date.now()).catch((error: Error) => {
      console.error(`Broadcasts could not be checked: ${error.message}`);
    });
  }, MINUTE);
}
