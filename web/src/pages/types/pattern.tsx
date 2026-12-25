import type { TypeRule } from "../../../../shared/type-rules.ts";
import styles from "./pattern.module.css";

const FIELD = { subject: "Subject", sender: "From", tag: "Tag" } as const;

/** A rule in words, with the parts that can be anything drawn as gaps. */
export function Pattern({ rule }: { rule: TypeRule }) {
  let at = 0;
  const parts = rule.pattern.split(/(\*)/).map((text) => {
    at += text.length;
    return { text, key: at };
  });
  return (
    <span className={styles.pattern}>
      {rule.field !== "subject" && <span className={styles.field}>{FIELD[rule.field]}</span>}
      {parts.map(({ text, key }) =>
        text === "*" ? (
          <span key={`gap-${key}`} className={styles.gap}>
            <span className="visually-hidden">anything</span>
          </span>
        ) : (
          text
        ),
      )}
    </span>
  );
}
