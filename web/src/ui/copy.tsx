import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import styles from "./copy.module.css";
import { Tooltip } from "./tooltip.tsx";

/** Copies text and says so in place, without moving anything. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Tooltip content={copied ? "Copied" : label}>
      <button
        type="button"
        className={styles.copy}
        data-copied={copied || undefined}
        aria-label={copied ? "Copied" : label}
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
        }}
      >
        <Copy size={14} className={styles.idle} aria-hidden />
        <Check size={14} strokeWidth={2.5} className={styles.done} aria-hidden />
      </button>
    </Tooltip>
  );
}
