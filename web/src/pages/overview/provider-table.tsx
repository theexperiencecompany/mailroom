import { Link } from "react-router";
import type { Connection, Counts, Overview, Support } from "../../../../shared/api.ts";
import { useFilters } from "../../lib/filters.ts";
import { count, percent } from "../../lib/format.ts";
import { ProviderMark } from "../../ui/provider-mark.tsx";
import { QuotaMeter } from "../../ui/quota-meter.tsx";
import table from "../../ui/table.module.css";
import { NotReported, Tooltip } from "../../ui/tooltip.tsx";
import styles from "./provider-table.module.css";

/** How each provider did over the same period. */
export function ProviderTable({
  data,
  connections,
}: {
  data: Overview;
  connections: Connection[];
}) {
  const { linkTo } = useFilters();
  return (
    <div className={`${table.scroll} ${styles.scroll}`}>
      <table className={`${table.table} ${styles.table}`}>
        <thead>
          <tr>
            <th scope="col">Provider</th>
            <th scope="col">Sent</th>
            <th scope="col">Delivered</th>
            <th scope="col">Opened</th>
            <th scope="col">Clicked</th>
            <th scope="col">Bounced</th>
            <th scope="col">Used today</th>
          </tr>
        </thead>
        <tbody>
          {connections.map((connection) => {
            const counts = data.byConnection.find(
              ({ connectionId }) => connectionId === connection.id,
            )?.counts;
            const { capabilities } = connection.provider;
            const messages = connection.streams.find(({ name }) => name === "messages");
            return (
              <tr key={connection.id}>
                <th scope="row">
                  <Link
                    to={linkTo("/emails", { connection: connection.id })}
                    className={styles.provider}
                  >
                    <ProviderMark provider={connection.provider} size={24} />
                    <span className={table.link}>{connection.label}</span>
                  </Link>
                </th>
                {counts || !messages?.error ? (
                  <Numbers counts={counts} capabilities={capabilities} />
                ) : (
                  <td colSpan={5} className={styles.blocked}>
                    <Link to={`/providers#${connection.id}`}>{messages.error.message}</Link>
                  </td>
                )}
                <td>
                  <Quota connection={connection} support={capabilities.quota} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Numbers({
  counts,
  capabilities,
}: {
  counts: Counts | undefined;
  capabilities: Connection["provider"]["capabilities"];
}) {
  if (!counts || counts.sent === 0) {
    return (
      <>
        <td>0</td>
        <td colSpan={4} className={table.quiet}>
          Nothing sent in this period
        </td>
      </>
    );
  }
  return (
    <>
      <td>{count(counts.sent)}</td>
      <Rate part={counts.delivered} whole={counts.sent} />
      <Rate part={counts.opened} whole={counts.openBase} support={capabilities.opens} />
      <Rate part={counts.clicked} whole={counts.clickBase} support={capabilities.clicks} />
      <Rate part={counts.bounced} whole={counts.sent} />
    </>
  );
}

function Rate({ part, whole, support = true }: { part: number; whole: number; support?: Support }) {
  if (support !== true) {
    return (
      <td>
        <NotReported reason={support} />
      </td>
    );
  }
  return (
    <td>
      <Tooltip content={`${count(part)} of ${count(whole)}`}>
        <span>{percent(part, whole)}</span>
      </Tooltip>
    </td>
  );
}

function Quota({ connection, support }: { connection: Connection; support: Support }) {
  const daily = connection.quotas.find(({ period }) => period === "day");
  if (daily) return <QuotaMeter quota={daily} />;
  return support === true ? null : <NotReported reason={support} />;
}
