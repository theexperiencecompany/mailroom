import { useMemo, useState } from "react";
import type { MessageDetail, Support } from "../../../../shared/api.ts";
import { useApi } from "../../lib/api.ts";
import { plural, sentence } from "../../lib/format.ts";
import { Card } from "../../ui/card.tsx";
import { CopyButton } from "../../ui/copy.tsx";
import { Segmented } from "../../ui/segmented.tsx";
import { Skeleton } from "../../ui/states.tsx";
import styles from "./email-content.module.css";
import { toPreview } from "./preview.ts";

type View = "preview" | "text" | "html";

/** What the email said. */
export function EmailContent(props: { message: MessageDetail; support: Support }) {
  return (
    <Card className={styles.card}>
      <Content {...props} />
    </Card>
  );
}

function Content({ message, support }: { message: MessageDetail; support: Support }) {
  const { data, error, isPlaceholderData } = useApi<{ html: string | null; text: string | null }>(
    `/messages/${message.id}/content`,
    { enabled: support === true },
  );
  const [chosen, setView] = useState<View>("preview");
  if (support !== true) return <p className={styles.missing}>{sentence(support)}</p>;
  if (error) {
    return (
      <p className={styles.missing}>
        The email itself could not be read. {sentence(error.message)}
      </p>
    );
  }
  if (!data || isPlaceholderData) {
    return (
      <div aria-busy="true">
        <Skeleton width="100%" height={420} radius={12} />
      </div>
    );
  }
  if (!data.html && !data.text) {
    return <p className={styles.missing}>Your provider no longer has a copy of this email.</p>;
  }
  const views: { value: View; label: string }[] = [
    ...(data.html ? [{ value: "preview" as const, label: "Preview" }] : []),
    ...(data.text ? [{ value: "text" as const, label: "Plain text" }] : []),
    ...(data.html ? [{ value: "html" as const, label: "HTML" }] : []),
  ];
  const view = views.some(({ value }) => value === chosen) ? chosen : (views[0]?.value ?? "text");
  const code = view === "text" ? data.text : data.html;
  return (
    <>
      <div className={styles.bar}>
        <Segmented label="Show the email as" value={view} options={views} onChange={setView} />
        {code && (
          <CopyButton text={code} label={view === "text" ? "Copy the text" : "Copy the HTML"} />
        )}
      </div>
      {view === "preview" && data.html ? (
        <PreviewFrame html={data.html} />
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling box must be reachable by keyboard
        <pre className={styles.code} tabIndex={0}>
          {code}
        </pre>
      )}
    </>
  );
}

function PreviewFrame({ html }: { html: string }) {
  const preview = useMemo(() => toPreview(html), [html]);
  const [height, setHeight] = useState(420);
  return (
    <figure>
      <iframe
        title="Email preview"
        className={styles.frame}
        style={{ height }}
        // No scripts, no forms, no navigation. Same origin only lets this page measure it.
        sandbox="allow-same-origin"
        srcDoc={preview.html}
        onLoad={(event) => {
          const page = event.currentTarget.contentDocument;
          if (page) setHeight(Math.min(2400, page.documentElement.offsetHeight));
        }}
      />
      {preview.blocked > 0 && (
        <figcaption className={styles.note}>
          {plural(preview.blocked, "picture")} not loaded, so looking here never counts as an open.
        </figcaption>
      )}
    </figure>
  );
}
