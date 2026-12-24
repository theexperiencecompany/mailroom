import type { ProviderInfo } from "../../../shared/api.ts";
import styles from "./provider-mark.module.css";

/** Which service sent it, drawn in one ink so it never competes with an outcome's colour. */
export function ProviderMark({
  provider,
  size = 20,
}: {
  provider: Pick<ProviderInfo, "mark" | "name">;
  size?: number;
}) {
  return (
    <span
      className={styles.mark}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}
      role="img"
      aria-label={provider.name}
    >
      <svg
        width={Math.round(size * 0.58)}
        height={Math.round(size * 0.58)}
        viewBox="0 0 24 24"
        aria-hidden
      >
        <path d={provider.mark} fill="currentColor" />
      </svg>
    </span>
  );
}
