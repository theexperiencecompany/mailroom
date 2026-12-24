import { Ban, ChevronRight, Flag, type LucideIcon, Undo2 } from "lucide-react";
import { useSearchParams } from "react-router";
import type { Connection, SuppressedAddress, SuppressionPage } from "../../../../shared/api.ts";
import { useApi } from "../../lib/api.ts";
import { useFilters } from "../../lib/filters.ts";
import { ago, plural } from "../../lib/format.ts";
import { useRowKeys } from "../../lib/row-keys.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { CopyButton } from "../../ui/copy.tsx";
import { Chip } from "../../ui/filter-bar.tsx";
import { PageHeader } from "../../ui/page-header.tsx";
import { Pager } from "../../ui/pager.tsx";
import { ProviderMark } from "../../ui/provider-mark.tsx";
import { SearchField } from "../../ui/search-field.tsx";
import { Select } from "../../ui/select.tsx";
import { Empty, Failure, Skeleton } from "../../ui/states.tsx";
import { Badge, Dot } from "../../ui/status.tsx";
import table from "../../ui/table.module.css";
import { Tile, type Tone } from "../../ui/tile.tsx";
import { Time, Tooltip, Truncated } from "../../ui/tooltip.tsx";
import { FirstRun } from "../providers/first-run.tsx";
import { BounceTabs } from "./bounce-tabs.tsx";
import styles from "./suppressed-page.module.css";

const REASONS = {
  bounce: { label: "Bounced", tone: "red", icon: Undo2 },
  complaint: { label: "Marked as spam", tone: "amber", icon: Flag },
  manual: { label: "Added by hand", tone: "slate", icon: Ban },
} satisfies Record<string, { label: string; tone: Tone; icon: LucideIcon }>;

/** Addresses a provider refuses to mail, side by side for every provider. */
export function SuppressedPage() {
  const { workspace } = useConnections();
  const { filters, change } = useFilters();
  const [params] = useSearchParams();
  const origin = params.get("origin");
  const missing = params.get("missing");
  const { data, error, isPlaceholderData, refetch } = useApi<SuppressionPage>(
    `/suppressions?${params}`,
    { enabled: workspace.connections.length > 0 },
  );
  if (workspace.connections.length === 0) return <FirstRun providers={workspace.providers} />;
  // Only providers whose list was read: an unread list is unknown, not empty.
  const readable = workspace.connections.filter((connection) =>
    data?.gaps.some(({ connectionId }) => connectionId === connection.id),
  );
  const labelOf = (id: string) => readable.find((connection) => connection.id === id)?.label ?? "";

  return (
    <>
      <PageHeader title="Bounces" />
      <BounceTabs />
      <div className={styles.toolbar}>
        <SearchField
          value={filters.query}
          placeholder="Search by address"
          onChange={(q) => change({ q }, { replace: true })}
        />
        <Select
          label="Reason"
          all="Any reason"
          value={origin}
          options={Object.entries(REASONS).map(([value, { label, tone }]) => ({
            value,
            label,
            icon: <Dot tone={tone} />,
          }))}
          onChange={(next) => change({ origin: next })}
        />
      </div>
      {readable.length > 1 && !missing && (
        <ul className={styles.gaps}>
          {readable.map(({ id, provider, label }) => {
            const gap = data?.gaps.find(({ connectionId }) => connectionId === id)?.missing ?? 0;
            return (
              gap > 0 && (
                <li key={id}>
                  <button type="button" onClick={() => change({ missing: id })}>
                    <ProviderMark provider={provider} size={32} />
                    <span>
                      <span>{label} would still mail</span>
                      <strong>{plural(gap, "address", "addresses")} refused elsewhere</strong>
                    </span>
                    <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                </li>
              )
            );
          })}
        </ul>
      )}
      {missing && (
        <div className={styles.chip}>
          <Chip
            label={`${labelOf(missing)} would still mail these`}
            onRemove={() => change({ missing: null })}
          />
        </div>
      )}
      {error && !data && <Failure error={error} retry={refetch} />}
      {!data && !error && (
        <div aria-busy="true" className={styles.results}>
          <Skeleton width="100%" height={320} radius={22} />
        </div>
      )}
      {data && data.total === 0 && (
        <Empty
          title={filters.query || origin ? "No address matches" : "No suppressed addresses"}
          icon={Ban}
        >
          {filters.query || origin
            ? "Try another search or reason."
            : "Providers add an address here when it bounces for good or someone reports spam."}
        </Empty>
      )}
      {data && data.total > 0 && (
        <div className={styles.results} data-stale={isPlaceholderData || undefined}>
          <SuppressedTable rows={data.rows} connections={readable} />
          <Pager {...data} />
        </div>
      )}
    </>
  );
}

function SuppressedTable({
  rows,
  connections,
}: {
  rows: SuppressedAddress[];
  connections: Connection[];
}) {
  const body = useRowKeys<HTMLTableSectionElement>();
  return (
    <div className={table.scroll}>
      <table className={`${table.table} ${styles.table}`}>
        <thead>
          <tr>
            <th scope="col">Address</th>
            {connections.map(({ id, label, provider }) => (
              <th key={id} scope="col">
                <span className={styles.provider}>
                  <ProviderMark provider={provider} size={16} />
                  {label}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={body}>
          {rows.map(({ address, entries }) => (
            <tr key={address} data-row tabIndex={-1}>
              <th scope="row">
                <span className={styles.address}>
                  <Tile {...lookOf(entries)} />
                  <Truncated text={address} />
                  <span className={styles.copy}>
                    <CopyButton text={address} label="Copy the address" />
                  </span>
                </span>
              </th>
              {connections.map(({ id, label }) => {
                const entry = entries.find(({ connectionId }) => connectionId === id);
                return (
                  <td key={id}>
                    {entry ? (
                      <Entry entry={entry} />
                    ) : (
                      <Tooltip content={`${label} would still mail this address`}>
                        <span className={table.quiet}>Not listed</span>
                      </Tooltip>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** An address refused for several reasons is shown by the first. */
const lookOf = ([first]: SuppressedAddress["entries"]) => REASONS[first?.reason ?? "manual"];

function Entry({ entry }: { entry: SuppressedAddress["entries"][number] }) {
  return (
    <span className={styles.entry}>
      <Badge tone={REASONS[entry.reason].tone}>{REASONS[entry.reason].label}</Badge>
      <Time at={entry.createdAt} className={styles.when}>
        {ago(entry.createdAt)}
      </Time>
    </span>
  );
}
