import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useTitle } from "./page-header.tsx";
import styles from "./page-hero.module.css";
import { Truncated } from "./tooltip.tsx";

/** The top of a page about one thing: what it looks like, where it lives, its name. */
export function PageHero({
  title,
  tile,
  back,
  badge,
  children,
}: {
  title: string;
  tile: ReactNode;
  back: { to: string; label: string };
  badge?: ReactNode;
  children?: ReactNode;
}) {
  useTitle(title);
  return (
    <header className={styles.hero}>
      {tile}
      <div className={styles.words}>
        <Link to={back.to} className={styles.back}>
          <ArrowLeft size={13} strokeWidth={2} aria-hidden />
          {back.label}
        </Link>
        <div className={styles.title}>
          <h1>
            <Truncated text={title} />
          </h1>
          {badge}
        </div>
      </div>
      <div className={styles.controls}>{children}</div>
    </header>
  );
}
