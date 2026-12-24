const REMOVED = "script, style[src], link, meta, base, iframe, object, embed, video, audio, source";

export interface Preview {
  html: string;
  /** Pictures left out because they would have been fetched from the internet. */
  blocked: number;
}

/**
 * Make an email safe to look at.
 *
 * Nothing may be fetched and no link may be followed: a tracking picture would count as an open
 * and a tracked link as a click, and both would be ours instead of the reader's.
 */
export function toPreview(source: string): Preview {
  const page = new DOMParser().parseFromString(source, "text/html");
  for (const element of page.querySelectorAll(REMOVED)) element.remove();
  let blocked = 0;
  for (const image of page.querySelectorAll("img")) {
    image.removeAttribute("srcset");
    if (image.getAttribute("src")?.startsWith("data:")) continue;
    image.removeAttribute("src");
    // Trackers are one pixel, and nobody misses those.
    if (Number(image.getAttribute("width") ?? 9) > 2) blocked++;
  }
  for (const link of page.querySelectorAll("a[href]")) {
    link.setAttribute("title", link.getAttribute("href") ?? "");
    link.removeAttribute("href");
  }
  const policy = page.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";
  const base = page.createElement("style");
  base.textContent = `
    html { color-scheme: light; background: #fff; }
    img:not([src]) { background: #e8eaed; border-radius: 4px; min-height: 8px; }
    a[title] { cursor: help; }
  `;
  page.head.prepend(policy, base);
  return { html: `<!doctype html>${page.documentElement.outerHTML}`, blocked };
}
