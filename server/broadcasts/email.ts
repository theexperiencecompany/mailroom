import { createElement as h, type ReactNode } from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Markdown,
  Preview,
  render,
  Section,
  Text,
} from "react-email";
import { type Brand, type EmailDraft, UNSUBSCRIBE_SLOT } from "../../shared/broadcasts.ts";

const FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const INK = "#1c1f23";
const QUIET = "#6b7280";
const TEXT = { margin: "0 0 18px", fontSize: "16px", lineHeight: "26px", color: INK };

/** Markdown lets html through; what someone types is words, so a tag is shown and never obeyed. */
const asText = (body: string) => body.replaceAll("<", "&lt;");

/** The email itself: a plain letter with one thing to press. */
function Letter({ draft, brand }: { draft: EmailDraft; brand: Brand }): ReactNode {
  const { heading, body, button, preview } = draft;
  return h(
    Html,
    { lang: "en" },
    h(Head, null, h("meta", { name: "color-scheme", content: "light" })),
    preview ? h(Preview, null, preview) : null,
    h(
      Body,
      { style: { margin: 0, backgroundColor: "#ffffff", fontFamily: FONT } },
      h(
        Container,
        { style: { maxWidth: "560px", margin: "0 auto", padding: "40px 24px" } },
        brand.logo
          ? h(Img, {
              src: brand.logo,
              alt: brand.name,
              height: 32,
              style: { height: "32px", margin: "0 0 28px" },
            })
          : null,
        heading
          ? h(
              Heading,
              {
                as: "h1",
                style: { margin: "0 0 18px", fontSize: "24px", lineHeight: "32px", color: INK },
              },
              heading,
            )
          : null,
        h(Markdown, {
          markdownCustomStyles: {
            p: TEXT,
            li: { ...TEXT, margin: "0 0 8px" },
            ul: { margin: "0 0 18px", paddingLeft: "22px" },
            ol: { margin: "0 0 18px", paddingLeft: "22px" },
            h2: { margin: "28px 0 10px", fontSize: "18px", lineHeight: "26px", color: INK },
            link: { color: brand.color, textDecoration: "underline" },
            image: { maxWidth: "100%", borderRadius: "12px" },
          },
          // biome-ignore lint/correctness/noChildrenProp: this file has no JSX, so node can run it as it is
          children: asText(body),
        }),
        button
          ? h(
              Section,
              { style: { margin: "28px 0" } },
              h(
                Button,
                {
                  href: button.url,
                  style: {
                    padding: "12px 20px",
                    borderRadius: "10px",
                    backgroundColor: brand.color,
                    color: "#ffffff",
                    fontSize: "16px",
                    fontWeight: 600,
                  },
                },
                button.label,
              ),
            )
          : null,
        h(Hr, { style: { margin: "36px 0 20px", borderColor: "#e5e7eb" } }),
        h(
          Text,
          { style: { margin: 0, fontSize: "13px", lineHeight: "20px", color: QUIET } },
          "Don't want news and offers? ",
          h(
            Link,
            { href: UNSUBSCRIBE_SLOT, style: { color: QUIET, textDecoration: "underline" } },
            "Unsubscribe",
          ),
          h("br"),
          brand.address,
        ),
      ),
    ),
  );
}

/** Turn a draft into the html that is sent, with the slots each reader's own words go into. */
export async function toHtml(draft: EmailDraft, brand: Brand): Promise<string> {
  return render(h(Letter, { draft, brand }));
}
