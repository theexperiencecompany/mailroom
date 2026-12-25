import { useMemo, useState } from "react";
import { plural } from "../../lib/format.ts";
import { toPreview } from "./preview.ts";
import styles from "./preview-frame.module.css";

/** An email as its reader sees it, as tall as it is. */
export function PreviewFrame({ html, pictures = false }: { html: string; pictures?: boolean }) {
  const preview = useMemo(() => toPreview(html, pictures), [html, pictures]);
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
