import type { MessagePage } from "../../../../shared/api.ts";
import { BOUNCE_REASONS } from "../../../../shared/bounce.ts";
import { STATUS_FILTERS } from "../../../../shared/filters.ts";
import { useApi } from "../../lib/api.ts";
import { useFilters } from "../../lib/filters.ts";
import { count } from "../../lib/format.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { Button } from "../../ui/button.tsx";
import { Chip, FilterBar } from "../../ui/filter-bar.tsx";
import { PageHeader } from "../../ui/page-header.tsx";
import { Pager } from "../../ui/pager.tsx";
import { SearchField } from "../../ui/search-field.tsx";
import { Select } from "../../ui/select.tsx";
import { Empty, Failure } from "../../ui/states.tsx";
import { Dot, STATUS_FILTER } from "../../ui/status.tsx";
import { FirstRun } from "../providers/first-run.tsx";
import { EmailList, EmailListSkeleton } from "./email-list.tsx";
import styles from "./emails-page.module.css";

export function EmailsPage() {
  const { workspace } = useConnections();
  const { filters, search, change } = useFilters();
  const { data, error, isPlaceholderData, refetch } = useApi<MessagePage>(`/messages${search}`, {
    enabled: workspace.connections.length > 0,
  });
  if (workspace.connections.length === 0) return <FirstRun providers={workspace.providers} />;

  const chips = [
    filters.recipient && { name: "recipient", label: `To ${filters.recipient}` },
    filters.reason && { name: "reason", label: BOUNCE_REASONS[filters.reason] },
    filters.hideTest && { name: "test", label: "Test mail is left out" },
  ].filter((chip) => chip !== false && chip !== null && chip !== "");

  return (
    <>
      <PageHeader title="Emails" />
      <div className={styles.toolbar}>
        <SearchField
          value={filters.query}
          placeholder="Search by address or subject"
          onChange={(q) => change({ q }, { replace: true })}
        />
        <FilterBar>
          <Select
            label="Status"
            all="Any status"
            value={filters.status}
            options={STATUS_FILTERS.map((status) => ({
              value: status,
              label: STATUS_FILTER[status].label,
              icon: <Dot tone={STATUS_FILTER[status].tone} />,
              note: data && count(data.statuses[status]),
            }))}
            onChange={(status) => change({ status })}
          />
        </FilterBar>
      </div>
      {chips.length > 0 && (
        <div className={styles.chips}>
          {chips.map(({ name, label }) => (
            <Chip key={name} label={label} onRemove={() => change({ [name]: null })} />
          ))}
        </div>
      )}
      {error && !data && <Failure error={error} retry={refetch} />}
      {!data && !error && (
        <div className={styles.results}>
          <EmailListSkeleton />
        </div>
      )}
      {data && data.total === 0 && <NoEmails />}
      {data && data.total > 0 && (
        <div className={styles.results} data-stale={isPlaceholderData || undefined}>
          <EmailList rows={data.rows} search={search} />
          <Pager {...data} />
        </div>
      )}
    </>
  );
}

function NoEmails() {
  const { workspace } = useConnections();
  const { change, filters } = useFilters();
  if (workspace.connections.some(({ syncing, messageCount }) => syncing && messageCount === 0)) {
    return (
      <Empty title="Reading your email history">
        This is the first sync. Emails appear here as they arrive.
      </Empty>
    );
  }
  const clear = { q: null, status: null, connection: null, sender: null, type: null };
  const more = { recipient: null, reason: null, test: null };
  return (
    <Empty
      title={filters.query ? `No email matches “${filters.query}”` : "No emails here"}
      action={
        <>
          <Button onClick={() => change({ ...clear, ...more })}>Clear the filters</Button>
          <Button look="ghost" onClick={() => change({ range: "365d", from: null, to: null })}>
            Look back 12 months
          </Button>
        </>
      }
    >
      Nothing was sent that fits these filters in this period.
    </Empty>
  );
}
