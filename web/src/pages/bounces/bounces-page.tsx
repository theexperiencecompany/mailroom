import { MailCheck } from "lucide-react";
import type { BouncesView } from "../../../../shared/api.ts";
import { BOUNCE_REASONS } from "../../../../shared/bounce.ts";
import { BounceRows } from "../../charts/bounce-rows.tsx";
import { useAxis } from "../../charts/timeline.tsx";
import { useApi } from "../../lib/api.ts";
import { useFilters } from "../../lib/filters.ts";
import { count, percent, plural } from "../../lib/format.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { Button } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { Figure } from "../../ui/figure.tsx";
import { Chip, FilterBar } from "../../ui/filter-bar.tsx";
import { PageHeader } from "../../ui/page-header.tsx";
import { Empty, Failure, Skeleton } from "../../ui/states.tsx";
import { Dot } from "../../ui/status.tsx";
import { FirstRun } from "../providers/first-run.tsx";
import { BounceTabs } from "./bounce-tabs.tsx";
import styles from "./bounces-page.module.css";

export function BouncesPage() {
  const { workspace } = useConnections();
  const { search } = useFilters();
  const { data, error, isPlaceholderData, refetch } = useApi<BouncesView>(`/bounces${search}`, {
    enabled: workspace.connections.length > 0,
  });
  if (workspace.connections.length === 0) return <FirstRun providers={workspace.providers} />;
  return (
    <>
      <PageHeader title="Bounces">
        <FilterBar />
      </PageHeader>
      <BounceTabs />
      {error && !data && <Failure error={error} retry={refetch} />}
      {!data && !error && (
        <div aria-busy="true">
          <Skeleton width="100%" height={420} radius={22} />
        </div>
      )}
      {data && (
        <div className={styles.page} data-stale={isPlaceholderData || undefined}>
          <Bounces data={data} />
        </div>
      )}
    </>
  );
}

function Bounces({ data }: { data: BouncesView }) {
  const { filters, change, linkTo } = useFilters();
  const axis = useAxis(data.unit, data.buckets);
  const { report, sent } = data;
  if (report.total === 0 && !filters.reason) {
    return (
      <Empty title="Nothing bounced" icon={MailCheck}>
        {sent === 0
          ? "Nothing was sent in this period."
          : `All ${plural(sent, "email")} got through, or are still on their way.`}
      </Empty>
    );
  }
  return (
    <div className={styles.cards}>
      <div className={styles.top}>
        <Card className={styles.summary}>
          <Figure
            label={
              <>
                <Dot tone="red" />
                Bounced
              </>
            }
            value={count(report.total)}
          />
          <p>
            {percent(report.total, sent)} of {plural(sent, "email")}
          </p>
          {filters.hideTest ? (
            <Chip label="Test mail is left out" onRemove={() => change({ test: null })} />
          ) : (
            report.domains.some(({ test }) => test) && (
              <Button onClick={() => change({ test: "hide" })}>Leave out test mail</Button>
            )
          )}
        </Card>
        <Card
          title="Why"
          aside={
            filters.reason && (
              <Chip
                label={BOUNCE_REASONS[filters.reason]}
                onRemove={() => change({ reason: null })}
              />
            )
          }
        >
          <ul className={styles.reasons}>
            {report.reasons.map(({ reason, count: bounced }) => (
              <li key={reason}>
                <button
                  type="button"
                  className={styles.reason}
                  aria-pressed={filters.reason === reason}
                  onClick={() => change({ reason: filters.reason === reason ? null : reason })}
                >
                  <span>{BOUNCE_REASONS[reason]}</span>
                  <span className={styles.bar} aria-hidden>
                    <span style={{ width: `${(bounced / report.total) * 100}%` }} />
                  </span>
                  <span className={styles.number}>{count(bounced)}</span>
                  <span className={styles.share}>{percent(bounced, report.total)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card title="Where and when">
        <BounceRows
          report={report}
          axis={axis}
          linkTo={(changes) => linkTo("/emails", { reason: filters.reason, ...changes })}
        />
      </Card>
    </div>
  );
}
