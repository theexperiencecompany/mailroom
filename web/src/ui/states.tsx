import { Inbox, type LucideIcon, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { ApiError } from "../lib/api.ts";
import { Button } from "./button.tsx";
import styles from "./states.module.css";
import { Tile } from "./tile.tsx";

/** What a page says when it has nothing to show: why, and what to do next. */
export function Empty({
  title,
  children,
  action,
  icon = Inbox,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className={styles.state}>
      <Tile icon={icon} tone="slate" size="hero" />
      <h2>{title}</h2>
      <p>{children}</p>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}

export function Failure({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div className={styles.state} role="alert">
      <Tile icon={TriangleAlert} tone="red" size="hero" />
      <h2>This did not load</h2>
      <p>{error instanceof ApiError ? error.message : "Something went wrong on this page."}</p>
      <div className={styles.action}>
        <Button onClick={retry}>Try again</Button>
      </div>
    </div>
  );
}

/** Holds the exact space of what is loading. */
export function Skeleton({
  width,
  height = 12,
  radius = 6,
}: {
  width: number | string;
  height?: number | string;
  radius?: number;
}) {
  return (
    <span className={styles.skeleton} style={{ width, height, borderRadius: radius }} aria-hidden />
  );
}
