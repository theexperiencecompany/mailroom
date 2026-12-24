import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import type { Hono } from "hono";

const ROOT = join(import.meta.dirname, "..");
const DIST = join(ROOT, "dist");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

/** Nothing may load from anywhere else. Styles are inline because charts size themselves. */
const POLICY = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Serve the built app. Any address without a file is a page, so it gets the app itself. */
export function serveBuild(app: Hono): void {
  app.get("*", async (c) => {
    const path = normalize(decodeURIComponent(c.req.path));
    const type = TYPES[extname(path)];
    const file = type && !path.includes("..") ? path : "index.html";
    const body = await readFile(join(DIST, file)).catch(() => null);
    if (!body) return c.notFound();
    c.header("Content-Type", TYPES[extname(file)] as string);
    c.header("Content-Security-Policy", POLICY);
    c.header(
      "Cache-Control",
      path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    );
    return c.body(new Uint8Array(body));
  });
}

type Next = (error?: unknown) => void;

/** Serve the app from source with live reload, for working on Mailroom itself. */
export async function serveSource(): Promise<
  (request: IncomingMessage, response: ServerResponse, next: Next) => void
> {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: join(ROOT, "vite.config.ts"),
    server: { middlewareMode: true, ws: { port: 24_180 } },
  });
  return vite.middlewares;
}
