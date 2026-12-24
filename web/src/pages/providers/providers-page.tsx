import { useConnections } from "../../shell/use-connected.ts";
import { PageHeader } from "../../ui/page-header.tsx";
import { ConnectionCard } from "./connection-card.tsx";
import { FirstRun } from "./first-run.tsx";
import { ProviderChoices } from "./provider-choices.tsx";
import styles from "./providers-page.module.css";

export function ProvidersPage() {
  const { workspace } = useConnections();
  const { connections, providers } = workspace;
  if (connections.length === 0) return <FirstRun providers={providers} />;
  return (
    <>
      <PageHeader title="Providers" />
      <div className={styles.connections}>
        {connections.map((connection) => (
          <ConnectionCard key={connection.id} connection={connection} />
        ))}
      </div>
      <section className={styles.add}>
        <h2>Connect another</h2>
        <ProviderChoices providers={providers} />
      </section>
    </>
  );
}
