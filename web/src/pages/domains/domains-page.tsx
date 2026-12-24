import { Globe } from "lucide-react";
import { Link } from "react-router";
import type { SendingDomain } from "../../../../shared/api.ts";
import { useApi } from "../../lib/api.ts";
import { useFilters } from "../../lib/filters.ts";
import { count, percent } from "../../lib/format.ts";
import { useRowKeys } from "../../lib/row-keys.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { PageHeader } from "../../ui/page-header.tsx";
import { ProviderMark } from "../../ui/provider-mark.tsx";
import { RangePicker } from "../../ui/range-picker.tsx";
import { Empty, Failure, Skeleton } from "../../ui/states.tsx";
import { Badge } from "../../ui/status.tsx";
import table from "../../ui/table.module.css";
import { Tile } from "../../ui/tile.tsx";
import { Tooltip } from "../../ui/tooltip.tsx";
import { FirstRun } from "../providers/first-run.tsx";
import styles from "./domains-page.module.css";
import { domainHealth, VERDICT } from "./health.ts";

export function DomainsPage() {
  const { workspace } = useConnections();
  const { filters, change, search } = useFilters();
  const { data, error, isPlaceholderData, refetch } = useApi<SendingDomain[]>(`/domains${search}`, {
    enabled: workspace.connections.length > 0,
  });
  if (workspace.connections.length === 0) return <FirstRun providers={workspace.providers} />;
  return (
    <>
      <PageHeader title="Domains">
        <RangePicker range={filters.range} onChange={change} />
      </PageHeader>
      {error && !data && <Failure error={error} retry={refetch} />}
      {!data && !error && (
        <div aria-busy="true">
          <Skeleton width="100%" height={200} radius={22} />
        </div>
      )}
      {data?.length === 0 && (
        <Empty title="No sending domains yet" icon={Globe}>
          Domains appear once a provider lists one or you send from it.
        </Empty>
      )}
      {data && data.length > 0 && (
        <div className={styles.page} data-stale={isPlaceholderData || undefined}>
          <DomainTable domains={data} />
        </div>
      )}
    </>
  );
}

function DomainTable({ domains }: { domains: SendingDomain[] }) {
  const { linkTo } = useFilters();
  const list = useRowKeys<HTMLTableSectionElement>();
  return (
    <div className={table.scroll}>
      <table className={`${table.table} ${styles.table}`}>
        <thead>
          <tr>
            <th scope="col">Domain</th>
            <th scope="col">Set up at</th>
            <th scope="col">Health</th>
            <th scope="col" className={table.number}>
              Sent
            </th>
            <th scope="col" className={table.number}>
              Delivered
            </th>
            <th scope="col" className={table.number}>
              Bounced
            </th>
            <th scope="col" className={table.number}>
              Spam reports
            </th>
          </tr>
        </thead>
        <tbody ref={list}>
          {domains.map(({ name, placements, counts, recent }) => {
            const { label, tone } = VERDICT[domainHealth({ counts, recent })];
            return (
              <tr key={name}>
                <th scope="row">
                  <Link to={linkTo(`/domains/${name}`)} className={styles.name} data-row>
                    <Tile icon={Globe} tone={tone} />
                    <span className={table.link}>{name}</span>
                  </Link>
                </th>
                <td>
                  <Placements placements={placements} />
                </td>
                <td>
                  <Badge tone={tone}>{label}</Badge>
                </td>
                <td className={table.number}>{count(counts.sent)}</td>
                <td className={table.number}>
                  {counts.sent > 0 && percent(counts.delivered, counts.sent)}
                </td>
                <td className={table.number}>
                  {counts.sent > 0 && percent(counts.bounced, counts.sent)}
                </td>
                <td className={table.number}>{count(counts.complained)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Placements({ placements }: { placements: SendingDomain["placements"] }) {
  const { connection } = useConnections();
  if (placements.length === 0) return <span className={table.quiet}>Not listed</span>;
  return (
    <span className={styles.placements}>
      {placements.map(({ connectionId, status, statusDetail }) => {
        const at = connection(connectionId);
        return (
          at && (
            <Tooltip key={connectionId} content={`${at.label}: ${statusDetail}`}>
              <span className={styles.placement} data-status={status}>
                <ProviderMark provider={at.provider} />
              </span>
            </Tooltip>
          )
        );
      })}
    </span>
  );
}
