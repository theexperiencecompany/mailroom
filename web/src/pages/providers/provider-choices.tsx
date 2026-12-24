import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import type { ProviderInfo } from "../../../../shared/api.ts";
import { ProviderMark } from "../../ui/provider-mark.tsx";
import styles from "./provider-choices.module.css";

/** The services Mailroom can read, each a way into connecting it. */
export function ProviderChoices({ providers }: { providers: ProviderInfo[] }) {
  return (
    <ul className={styles.choices}>
      {providers.map((provider) => (
        <li key={provider.id}>
          <Link to={`/providers/connect/${provider.id}`} className={styles.choice}>
            <ProviderMark provider={provider} size={40} />
            <span>
              {provider.name}
              <span className={styles.history}>
                Keeps {provider.capabilities.historyDays} days of email
              </span>
            </span>
            <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
