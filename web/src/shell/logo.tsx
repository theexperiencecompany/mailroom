import styles from "./logo.module.css";

/** An M that is also the back of an envelope. */
export function Logo() {
  return (
    <span className={styles.logo}>
      <span className={styles.mark}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <path d="M1.75 11.5V3L7 7.5 12.25 3v8.5" />
        </svg>
      </span>
      <span className={styles.word}>Mailroom</span>
    </span>
  );
}
