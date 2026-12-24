import { type ReactNode, useEffect } from "react";
import { DEMO } from "../lib/mode.ts";
import styles from "./page-header.module.css";

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Mailroom${DEMO ? " demo" : ""}`;
  }, [title]);
}

/** The top of a page that lists things. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  useTitle(title);
  return (
    <header className={styles.header}>
      <h1>{title}</h1>
      <div className={styles.controls}>{children}</div>
    </header>
  );
}
