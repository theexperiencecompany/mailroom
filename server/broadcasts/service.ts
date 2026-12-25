import type {
  Audience,
  AudienceCount,
  AudienceRule,
  Broadcast,
  BroadcastDetail,
  DraftChange,
} from "../../shared/broadcasts.ts";
import type { Fetch } from "../providers/transport.ts";

/** A change to a draft, with the html made from what was written. */
type BroadcastChange = DraftChange & { html?: string };

export class ServiceError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The service that holds the people and does the sending. Its key never leaves this process. */
export class BroadcastService {
  readonly #url: string;
  readonly #token: string;
  readonly #fetch: Fetch;

  constructor(options: { url: string; token: string; fetch: Fetch }) {
    this.#url = options.url.replace(/\/$/, "");
    this.#token = options.token;
    this.#fetch = options.fetch;
  }

  async #ask<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.#fetch(
      new Request(`${this.#url}${path}`, {
        method,
        headers: { "X-Mailroom-Token": this.#token, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      }),
    ).catch(() => {
      throw new ServiceError(502, "The service that sends broadcasts did not answer.");
    });
    if (response.status === 204) return undefined as T;
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      throw new ServiceError(
        response.status,
        reply?.message ?? "The service that sends broadcasts refused this.",
      );
    }
    return reply as T;
  }

  audiences = () => this.#ask<Audience[]>("GET", "/audiences");
  count = (rule: AudienceRule) => this.#ask<AudienceCount>("POST", "/audiences/count", rule);
  saveAudience = (name: string, rule: AudienceRule, id?: string) =>
    this.#ask<Audience>(id ? "PUT" : "POST", id ? `/audiences/${id}` : "/audiences", {
      name,
      rule,
    });
  deleteAudience = (id: string) => this.#ask<void>("DELETE", `/audiences/${id}`);

  broadcasts = () => this.#ask<Broadcast[]>("GET", "/broadcasts");
  broadcast = (id: string) => this.#ask<BroadcastDetail>("GET", `/broadcasts/${id}`);
  create = (change: BroadcastChange & { name: string }) =>
    this.#ask<BroadcastDetail>("POST", "/broadcasts", change);
  /** Change a draft. */
  change = (id: string, change: BroadcastChange) =>
    this.#ask<BroadcastDetail>("PUT", `/broadcasts/${id}`, change);
  delete = (id: string) => this.#ask<void>("DELETE", `/broadcasts/${id}`);
  test = (id: string) => this.#ask<string[]>("POST", `/broadcasts/${id}/test`);
  /** Send exactly the draft that was read: the service refuses it if it changed since. */
  send = ({ id, updated_at }: BroadcastDetail, people: number) =>
    this.#ask<BroadcastDetail>("POST", `/broadcasts/${id}/send`, { people, updated_at });
  move = (id: string, to: "pause" | "resume" | "cancel") =>
    this.#ask<BroadcastDetail>("POST", `/broadcasts/${id}/${to}`);
}
