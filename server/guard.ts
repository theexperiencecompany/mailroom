import type { MiddlewareHandler } from "hono";

/**
 * Only the app itself may talk to the server.
 *
 * Listening on 127.0.0.1 keeps other machines out. This keeps other websites out: the Host
 * check stops a hostile domain that resolves to 127.0.0.1, and the Origin check stops a page
 * in another tab from sending requests here. Behind a private proxy, url is the address people
 * open, and it is trusted the same way.
 */
export function guard(port: number, url?: string): MiddlewareHandler {
  const own = [`http://127.0.0.1:${port}`, `http://localhost:${port}`, ...(url ? [url] : [])];
  const origins = new Map(own.map((address) => [new URL(address).host, new URL(address).origin]));
  return async (c, next) => {
    const host = c.req.header("host") ?? "";
    const origin = c.req.header("origin");
    if (!origins.has(host) || (origin && origin !== origins.get(host))) {
      return c.text("Mailroom only answers its own page.", 403);
    }
    if (c.req.method !== "GET" && c.req.header("content-type") !== "application/json") {
      return c.text("Requests must be JSON.", 415);
    }
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    c.header("X-Frame-Options", "SAMEORIGIN");
  };
}
