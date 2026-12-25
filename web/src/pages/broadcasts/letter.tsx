import { type Brand, NAME_SLOT } from "../../../../shared/broadcasts.ts";
import { Card } from "../../ui/card.tsx";
import { Truncated } from "../../ui/tooltip.tsx";
import { PreviewFrame } from "../email/preview-frame.tsx";
import styles from "./letter.module.css";

const SOMEONE = "Sam";

/** The email as it lands: its line in an inbox, then what opens. */
export function Letter({
  brand,
  subject,
  preview,
  html,
}: {
  brand: Brand | undefined;
  subject: string;
  preview: string;
  html: string;
}) {
  const named = html.includes(NAME_SLOT);
  return (
    <Card className={styles.card}>
      <div className={styles.line}>
        <strong>{brand?.name}</strong>
        <Truncated text={[subject || "No subject", preview].filter(Boolean).join(" · ")} />
      </div>
      <PreviewFrame html={html.replaceAll(NAME_SLOT, SOMEONE)} pictures />
      {named && <p className={styles.note}>{SOMEONE} stands for each reader's own first name.</p>}
    </Card>
  );
}
