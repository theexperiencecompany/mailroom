import type { Overview } from "../../../../shared/api.ts";
import { BounceRows } from "../../charts/bounce-rows.tsx";
import { useAxis } from "../../charts/timeline.tsx";
import { useApi } from "../../lib/api.ts";
import { useFilters } from "../../lib/filters.ts";
import { plural } from "../../lib/format.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { Button, ButtonLink } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { Chip, FilterBar } from "../../ui/filter-bar.tsx";
import { PageHeader } from "../../ui/page-header.tsx";
import { Empty, Failure } from "../../ui/states.tsx";
import { FirstRun } from "../providers/first-run.tsx";
import { findings } from "./findings.ts";
import { FindingsCard } from "./findings-card.tsx";
import { rateMetrics } from "./metrics.ts";
import styles from "./overview-page.module.css";
import { OverviewSkeleton } from "./overview-skeleton.tsx";
import { ProviderTable } from "./provider-table.tsx";
import { RateCard } from "./rate-card.tsx";
import { VolumeCard } from "./volume-card.tsx";

export function OverviewPage() {
  const { workspace } = useConnections();
  const { search } = useFilters();
  const { data, error, isPlaceholderData, refetch } = useApi<Overview>(`/overview${search}`, {
    enabled: workspace.connections.length > 0,
  });
  if (workspace.connections.length === 0) return <FirstRun providers={workspace.providers} />;
  return (
    <>
      <PageHeader title="Overview">
        <FilterBar />
      </PageHeader>
      {error && !data && <Failure error={error} retry={refetch} />}
      {!data && !error && <OverviewSkeleton />}
      {data && (
        <div className={styles.page} data-stale={isPlaceholderData || undefined}>
          <OverviewBody data={data} />
        </div>
      )}
    </>
  );
}

function NothingSent() {
  const { workspace } = useConnections();
  const { change } = useFilters();
  if (workspace.connections.some(({ syncing, messageCount }) => syncing && messageCount === 0)) {
    return (
      <Empty title="Reading your email history">
        This is the first sync. Numbers appear here as they arrive.
      </Empty>
    );
  }
  if (workspace.connections.every(({ messageCount }) => messageCount === 0)) {
    return (
      <Empty title="No email yet" action={<ButtonLink to="/providers">See providers</ButtonLink>}>
        Nothing has been read from your providers so far.
      </Empty>
    );
  }
  return (
    <Empty
      title="Nothing was sent in this period"
      action={
        <Button
          onClick={() =>
            change({
              range: "365d",
              from: null,
              to: null,
              connection: null,
              sender: null,
              type: null,
            })
          }
        >
          Look back 12 months
        </Button>
      }
    >
      Try a longer period or another provider.
    </Empty>
  );
}

function OverviewBody({ data }: { data: Overview }) {
  const { workspace } = useConnections();
  const { filters, change, linkTo } = useFilters();
  const axis = useAxis(data.unit, data.buckets);
  const { bounces } = data;
  if (data.totals.sent === 0) return <NothingSent />;
  const connections = filters.connection
    ? workspace.connections.filter(({ id }) => id === filters.connection)
    : workspace.connections;

  return (
    <div className={styles.cards}>
      {filters.hideTest && (
        <div>
          <Chip label="Test mail is left out" onRemove={() => change({ test: null })} />
        </div>
      )}
      <FindingsCard findings={findings(data, connections)} />
      <VolumeCard data={data} axis={axis} connections={connections} />
      <div className={styles.rates}>
        {rateMetrics(connections).map((metric) => (
          <RateCard key={metric.id} metric={metric} data={data} axis={axis} />
        ))}
      </div>
      {bounces.total > 0 && (
        <Card
          title="Where the bounces went"
          aside={
            <ButtonLink look="ghost" to={linkTo("/bounces")}>
              {bounces.more.domains > 0
                ? `See ${plural(bounces.more.domains, "more domain")}`
                : "See all bounces"}
            </ButtonLink>
          }
        >
          <BounceRows
            report={bounces}
            axis={axis}
            linkTo={(changes) => linkTo("/emails", changes)}
          />
        </Card>
      )}
      <Card title="Providers">
        <ProviderTable data={data} connections={connections} />
      </Card>
    </div>
  );
}
