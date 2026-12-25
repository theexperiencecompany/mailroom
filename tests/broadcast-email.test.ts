import { expect, test } from "vitest";
import { toHtml } from "../server/broadcasts/email.ts";
import type { Brand, EmailDraft } from "../shared/broadcasts.ts";

const brand: Brand = {
  name: "Tidewater",
  address: "Tidewater Ltd, 4 Pier Road, Harbour",
  logo: "https://tidewater.demo/logo.png",
  site: "https://tidewater.demo",
  color: "#0b5c6b",
};
const draft: EmailDraft = {
  preview: "Tides on your lock screen",
  heading: "Tides, at a glance",
  body: "Hey {{name}},\n\nYour gauges are now on your **lock screen**.\n\n- No app to open\n- [How it works](https://tidewater.demo/help?a=1&b=2)",
  button: { label: "Turn it on", url: "https://tidewater.demo/lock" },
};

test("says what was written, with each reader's slots left whole", async () => {
  const html = await toHtml(draft, brand);
  for (const part of [
    "Hey {{name}},",
    "Tides, at a glance",
    "Tides on your lock screen",
    'href="https://tidewater.demo/lock"',
    'href="{{unsubscribe_url}}"',
    "Turn it on",
    brand.address,
  ]) {
    expect(html).toContain(part);
  }
  expect(html).toMatch(/<strong[^>]*>lock screen<\/strong>/);
  expect(html).toMatch(/href="https:\/\/tidewater\.demo\/help\?a=1&(amp;)?b=2"/);
});

test("leaves out what is empty, but never the way out or the address", async () => {
  const bare = { preview: "", heading: "", body: "Hi", button: null };
  const html = await toHtml(bare, { ...brand, logo: null });
  expect(html).not.toMatch(/<h1|<img/);
  expect(html).toContain('href="{{unsubscribe_url}}"');
  expect(html).toContain(brand.address);
});

test("treats tags in the text as text", async () => {
  const html = await toHtml({ ...draft, body: "<script>alert(1)</script> a < b" }, brand);
  expect(html).not.toContain("<script");
  expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; a &lt; b");
});
