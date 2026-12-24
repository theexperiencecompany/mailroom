import type { z } from "zod";
import { ProviderError, type ProviderErrorKind } from "./errors.ts";

export type Fetch = (request: Request) => Promise<Response>;

export interface Call {
  method?: "GET" | "POST";
  url: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface Reply {
  headers: Headers;
  text: string;
}

/** A provider's own reading of a refusal, for the ones that do not use 401 and 403 as intended. */
export type Classify = (status: number, message: string) => ProviderErrorKind | null;

const MAX_ATTEMPTS = 5;
const TIMEOUT = 30_000;
const LONGEST_WAIT = 60_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The only way an adapter reaches the network.
 *
 * It refuses requests the adapter did not declare, spaces the rest out so the owner's own
 * sending never hits a shared rate limit, and turns failures into ProviderErrors.
 */
export class Transport {
  readonly #fetch: Fetch;
  readonly #allow: readonly RegExp[];
  readonly #pace: number;
  readonly #classify: Classify | undefined;
  #nextSlot = 0;

  constructor(options: {
    fetch: Fetch;
    allow: readonly RegExp[];
    pace: number;
    classify?: Classify;
  }) {
    this.#fetch = options.fetch;
    this.#allow = options.allow;
    this.#pace = options.pace;
    this.#classify = options.classify;
  }

  async send(call: Call): Promise<Reply> {
    const method = call.method ?? "GET";
    const url = new URL(call.url);
    const signature = `${method} ${url.origin}${url.pathname}`;
    if (!this.#allow.some((pattern) => pattern.test(signature))) {
      throw new Error(`Refused a request this provider never declared: ${signature}`);
    }

    for (let attempt = 1; ; attempt++) {
      await this.#turn();
      const last = attempt === MAX_ATTEMPTS;
      let response: Response;
      let text: string;
      try {
        response = await this.#fetch(
          new Request(url, {
            method,
            headers: call.headers,
            body: call.body,
            redirect: "error",
            signal: AbortSignal.timeout(TIMEOUT),
          }),
        );
        text = await response.text();
      } catch (cause) {
        if (last) {
          throw new ProviderError("unavailable", `Could not reach ${url.hostname}.`);
        }
        console.warn(`${url.hostname} did not answer, retrying (${(cause as Error).name})`);
        await sleep(this.#backoff(attempt));
        continue;
      }

      if (response.ok) return { headers: response.headers, text };
      const { status } = response;
      const message = explain(text) ?? `${url.hostname} answered ${status}.`;
      const kind = this.#classify?.(status, message) ?? kindOf(status);
      const retryable = kind === "rate_limited" || kind === "unavailable";
      if (!retryable || last) throw new ProviderError(kind, message);
      await sleep(retryAfter(response.headers) ?? this.#backoff(attempt));
    }
  }

  async json<T>(call: Call, schema: z.ZodType<T>): Promise<T> {
    return (await this.jsonWithHeaders(call, schema)).data;
  }

  async jsonWithHeaders<T>(
    call: Call,
    schema: z.ZodType<T>,
  ): Promise<{ data: T; headers: Headers }> {
    const reply = await this.send(call);
    return { data: parse(reply.text, schema, new URL(call.url).pathname), headers: reply.headers };
  }

  #backoff(attempt: number): number {
    return Math.min(LONGEST_WAIT, Math.max(this.#pace, 250) * 2 ** attempt);
  }

  async #turn(): Promise<void> {
    const now = Date.now();
    const slot = Math.max(now, this.#nextSlot);
    this.#nextSlot = slot + this.#pace;
    if (slot > now) await sleep(slot - now);
  }
}

/** Parse a provider's JSON, naming only the field that did not match: bodies hold personal data. */
function parse<T>(text: string, schema: z.ZodType<T>, where: string): T {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProviderError("unexpected", `${where} did not answer with JSON.`);
  }
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new ProviderError(
    "unexpected",
    `${where} changed shape at "${issue?.path.join(".") ?? "root"}": ${issue?.message ?? "invalid"}.`,
  );
}

function kindOf(status: number): ProviderErrorKind {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 429) return "rate_limited";
  return status >= 500 ? "unavailable" : "unexpected";
}

function retryAfter(headers: Headers): number | null {
  const seconds = Number(headers.get("retry-after"));
  return seconds > 0 ? Math.min(LONGEST_WAIT, seconds * 1000) : null;
}

/** Dig the human sentence out of a provider's error body. */
function explain(text: string): string | null {
  try {
    const body = JSON.parse(text) as {
      message?: unknown;
      Message?: unknown;
      errors?: { message?: unknown }[];
    };
    const message = body.message ?? body.Message ?? body.errors?.[0]?.message;
    return typeof message === "string" && message ? message : null;
  } catch {
    return null;
  }
}
