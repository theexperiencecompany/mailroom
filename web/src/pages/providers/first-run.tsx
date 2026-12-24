import { Mail } from "lucide-react";
import type { ProviderInfo } from "../../../../shared/api.ts";
import { Tile } from "../../ui/tile.tsx";
import styles from "./first-run.module.css";
import { ProviderChoices } from "./provider-choices.tsx";

/** The first thing anyone sees: what this is, and the one step that makes it useful. */
export function FirstRun({ providers }: { providers: ProviderInfo[] }) {
  return (
    <div className={styles.page}>
      <Tile icon={Mail} tone="blue" size="hero" />
      <h1>Connect where you send email from</h1>
      <p className={styles.intro}>
        Mailroom reads your sending history and keeps a copy on this computer, so it stays after
        your provider deletes it. Your keys are encrypted and never leave it.
      </p>
      <ProviderChoices providers={providers} />
      <p className={styles.demo}>
        Not ready? <a href="/demo/">Look around with invented data</a>
      </p>
    </div>
  );
}
