import type { StreamName } from "../../shared/api.ts";
import { type Db, transaction } from "../db/open.ts";
import { ProviderError } from "../providers/errors.ts";
import { providerById } from "../providers/registry.ts";
import { type Fetch, Transport } from "../providers/transport.ts";
import type { AdapterContext, Credentials, ProviderAdapter } from "../providers/types.ts";
import type { Vault } from "../vault.ts";
import {
  storeBounce,
  storeDailyCounts,
  storeDomains,
  storeMessages,
  storeQuota,
  storeSuppressions,
} from "./store.ts";

const TICK = 15_000;
const DAY = 24 * 60 * 60_000;

type Step = [StreamName, () => Promise<void>];
type Store<T> = (db: Db, connectionId: string, value: T, now: number) => void;

interface StreamRow {
  resume: string | null;
  walk_since: number | null;
  walk_started: number | null;
  last_ok: number | null;
  last_full: number | null;
}

/** Keeps the local copy up to date. One sync per connection at a time, always safe to repeat. */
export class SyncEngine {
  readonly #db: Db;
  readonly #vault: Vault;
  readonly #fetch: Fetch;
  readonly #now: () => number;
  readonly #pace: number | undefined;
  readonly #running = new Map<string, Promise<void>>();
  #timer: NodeJS.Timeout | null = null;

  constructor(options: {
    db: Db;
    vault: Vault;
    fetch: Fetch;
    now?: () => number;
    pace?: number;
  }) {
    this.#db = options.db;
    this.#vault = options.vault;
    this.#fetch = options.fetch;
    this.#now = options.now ?? Date.now;
    this.#pace = options.pace;
  }

  start(): void {
    this.#syncDue();
    this.#timer = setInterval(() => this.#syncDue(), TICK);
  }

  stop(): void {
    if (this.#timer) clearInterval(this.#timer);
  }

  isRunning(connectionId: string): boolean {
    return this.#running.has(connectionId);
  }

  context(adapter: ProviderAdapter, credentials: Credentials): AdapterContext {
    const { allow, classify } = adapter;
    const pace = this.#pace ?? adapter.pace;
    const transport = new Transport({ fetch: this.#fetch, allow, pace, classify });
    return { credentials, transport, now: this.#now };
  }

  /** The adapter and an open context for a stored connection. */
  open(connectionId: string): { adapter: ProviderAdapter; context: AdapterContext } {
    const row = this.#db
      .prepare("SELECT provider, credentials FROM connections WHERE id = ?")
      .get(connectionId) as { provider: string; credentials: Uint8Array } | undefined;
    if (!row) throw new Error("That connection no longer exists");
    const adapter = providerById(row.provider);
    return { adapter, context: this.context(adapter, this.#vault.open(row.credentials)) };
  }

  /** Sync now. Asking while a sync is running joins it instead of starting a second one. */
  sync(connectionId: string): Promise<void> {
    const current = this.#running.get(connectionId);
    if (current) return current;
    const run = this.#syncAll(connectionId).finally(() => this.#running.delete(connectionId));
    this.#running.set(connectionId, run);
    return run;
  }

  /** When the next automatic sync is due, or null while the credentials are refused. */
  nextSync(connectionId: string): number | null {
    const row = this.#db
      .prepare(`
        SELECT c.provider, MAX(s.tried_at) AS tried, MAX(s.error_kind = 'unauthorized') AS refused,
               MAX(s.resume IS NOT NULL AND s.error_kind IS NULL) AS unfinished
        FROM connections c LEFT JOIN streams s ON s.connection_id = c.id
        WHERE c.id = ?
      `)
      .get(connectionId) as {
      provider: string | null;
      tried: number | null;
      refused: number | null;
      unfinished: number | null;
    };
    if (!row.provider || row.refused) return null;
    if (row.tried === null || row.unfinished) return this.#now();
    return row.tried + providerById(row.provider).refresh.every;
  }

  #syncDue(): void {
    const ids = this.#db.prepare("SELECT id FROM connections").all() as { id: string }[];
    for (const { id } of ids) {
      const due = this.nextSync(id);
      if (due === null || due > this.#now()) continue;
      this.sync(id).catch((error: unknown) => {
        console.error(`Sync stopped: ${error instanceof Error ? error.message : "unknown error"}`);
      });
    }
  }

  async #syncAll(connectionId: string): Promise<void> {
    const { adapter, context } = this.open(connectionId);
    const db = this.#db;
    const since = this.#now() - adapter.capabilities.historyDays * DAY;
    const { quota, bounces, domains, suppressions, dailyCounts } = adapter;
    const whole = <T>(name: StreamName, read: (() => Promise<T>) | undefined, store: Store<T>) =>
      read ? [[name, () => this.#replace(connectionId, name, read, store)] as Step] : [];
    const steps: Step[] = [
      ...whole("quota", quota && (() => quota(context)), storeQuota),
      ["messages", () => this.#walkMessages(connectionId, adapter, context)],
      ...(bounces
        ? [
            [
              "bounces",
              () => this.#explainBounces(connectionId, (ids) => bounces(context, ids), since),
            ] as Step,
          ]
        : []),
      ...whole("domains", domains && (() => domains(context)), storeDomains),
      ...whole("suppressions", suppressions && (() => suppressions(context)), storeSuppressions),
      ...whole("complaints", dailyCounts && (() => dailyCounts(context, since)), storeDailyCounts),
    ];
    const begin = db.prepare(`
      INSERT INTO streams (connection_id, name, tried_at) VALUES (?, ?, ?)
      ON CONFLICT DO UPDATE SET tried_at = excluded.tried_at
    `);
    const settle = db.prepare(`
      UPDATE streams SET error_kind = ?, error_message = ? WHERE connection_id = ? AND name = ?
    `);
    for (const [name, step] of steps) {
      if (!this.#exists(connectionId)) return;
      begin.run(connectionId, name, this.#now());
      try {
        await step();
        settle.run(null, null, connectionId, name);
      } catch (error) {
        if (!(error instanceof ProviderError)) throw error;
        settle.run(error.kind, error.message, connectionId, name);
        if (error.kind === "unauthorized") return;
      }
    }
  }

  #exists(connectionId: string): boolean {
    return Boolean(this.#db.prepare("SELECT 1 FROM connections WHERE id = ?").get(connectionId));
  }

  /** Read a whole list and swap it in at once. */
  async #replace<T>(
    connectionId: string,
    name: StreamName,
    read: () => Promise<T>,
    store: Store<T>,
  ): Promise<void> {
    const startedAt = this.#now();
    const value = await read();
    if (!this.#exists(connectionId)) return;
    transaction(this.#db, () => {
      store(this.#db, connectionId, value, this.#now());
      this.#finish(connectionId, name, startedAt);
    });
  }

  #finish(connectionId: string, name: StreamName, startedAt: number): void {
    this.#db
      .prepare("UPDATE streams SET last_ok = ? WHERE connection_id = ? AND name = ?")
      .run(startedAt, connectionId, name);
  }

  /** Ask why emails bounced, one at a time, for the ones still missing an answer. */
  async #explainBounces(
    connectionId: string,
    read: (ids: string[]) => ReturnType<NonNullable<ProviderAdapter["bounces"]>>,
    since: number,
  ): Promise<void> {
    const startedAt = this.#now();
    const waiting = this.#db
      .prepare(`
        SELECT provider_id AS id FROM messages
        WHERE connection_id = ? AND bounce_kind IS NULL AND sent_at > ?
          AND EXISTS (SELECT 1 FROM events WHERE message_id = messages.id AND type = 'bounced')
        ORDER BY sent_at DESC
      `)
      .all(connectionId, since) as { id: string }[];
    for await (const { providerId, bounce } of read(waiting.map(({ id }) => id))) {
      if (!this.#exists(connectionId)) return;
      transaction(this.#db, () => storeBounce(this.#db, connectionId, providerId, bounce));
    }
    this.#finish(connectionId, "bounces", startedAt);
  }

  /**
   * Read messages page by page. Each page is stored together with the point to continue from,
   * so a sync that dies halfway continues there instead of starting again or skipping mail.
   */
  async #walkMessages(
    connectionId: string,
    adapter: ProviderAdapter,
    context: AdapterContext,
  ): Promise<void> {
    const db = this.#db;
    const state = db
      .prepare("SELECT * FROM streams WHERE connection_id = ? AND name = 'messages'")
      .get(connectionId) as unknown as StreamRow;

    const continuing = state.resume !== null && state.walk_started !== null;
    const startedAt = continuing ? (state.walk_started as number) : this.#now();
    const fullIsDue =
      state.last_full === null || startedAt - state.last_full >= adapter.refresh.fullEvery;
    const since = continuing
      ? state.walk_since
      : fullIsDue || state.last_ok === null
        ? null
        : state.last_ok - adapter.refresh.lookback;

    const saveProgress = db.prepare(`
      UPDATE streams SET resume = ?, walk_since = ?, walk_started = ?, warnings = ?
      WHERE connection_id = ? AND name = 'messages'
    `);
    const warnings = new Set<string>();
    for await (const page of adapter.messages(context, { since, resume: state.resume })) {
      if (!this.#exists(connectionId)) return;
      for (const warning of page.warnings ?? []) warnings.add(warning);
      transaction(db, () => {
        storeMessages(db, connectionId, page.items, this.#now());
        saveProgress.run(
          page.resume,
          since,
          startedAt,
          JSON.stringify([...warnings]),
          connectionId,
        );
      });
    }
    db.prepare(`
      UPDATE streams
      SET resume = NULL, last_ok = ?1, last_full = CASE WHEN ?2 THEN ?1 ELSE last_full END
      WHERE connection_id = ?3 AND name = 'messages'
    `).run(startedAt, since === null ? 1 : 0, connectionId);
  }
}
