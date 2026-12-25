import { Plus, Tag } from "lucide-react";
import { Link } from "react-router";
import type { Counts, TypeSuggestion, TypesView, VisitsView } from "../../../../shared/api.ts";
import { useApi } from "../../lib/api.ts";
import { useFilters } from "../../lib/filters.ts";
import { count, percent, plural } from "../../lib/format.ts";
import { useRowKeys } from "../../lib/row-keys.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { Button } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { PageHeader } from "../../ui/page-header.tsx";
import { RangePicker } from "../../ui/range-picker.tsx";
import { Empty, Failure, Skeleton } from "../../ui/states.tsx";
import table from "../../ui/table.module.css";
import { Tile } from "../../ui/tile.tsx";
import { NotReported, Tooltip } from "../../ui/tooltip.tsx";
import { domainHealth, VERDICT } from "../domains/health.ts";
import { FirstRun } from "../providers/first-run.tsx";
import { Pattern } from "./pattern.tsx";
import { Trend } from "./trend.tsx";
import { TypeDialog } from "./type-dialog.tsx";
import styles from "./types-page.module.css";
import { countedSince } from "./visits.ts";

const BLANK = { name: "", rules: [{ field: "subject" as const, pattern: "" }] };

export function TypesPage() {
  const { workspace } = useConnections();
  const { filters, change, search } = useFilters();
  const { data, error, isPlaceholderData, refetch } = useApi<TypesView>(`/types${search}`, {
    enabled: workspace.connections.length > 0,
  });
  if (workspace.connections.length === 0) return <FirstRun providers={workspace.providers} />;
  return (
    <>
      <PageHeader title="Types">
        <TypeDialog
          title="New type"
          start={BLANK}
          trigger={
            <Button>
              <Plus size={14} aria-hidden />
              New type
            </Button>
          }
        />
        <RangePicker range={filters.range} onChange={change} />
      </PageHeader>
      {error && !data && <Failure error={error} retry={refetch} />}
      {!data && !error && (
        <div aria-busy="true">
          <Skeleton width="100%" height={280} radius={22} />
        </div>
      )}
      {data && (
        <div className={styles.page} data-stale={isPlaceholderData || undefined}>
          {data.types.length > 0 ? (
            <TypeTable view={data} />
          ) : (
            <Empty title="Sort your email into types" icon={Tag}>
              Name what you send, such as receipts or welcome emails, and see how each one does.
              Emails you already sent are sorted too.
            </Empty>
          )}
          {data.suggestions.length > 0 && <Suggestions suggestions={data.suggestions} />}
        </div>
      )}
    </>
  );
}

function TypeTable({ view: { buckets, types, unsorted } }: { view: TypesView }) {
  const { workspace } = useConnections();
  const { linkTo, search } = useFilters();
  const visits = useApi<VisitsView>(`/types/visits${search}`, { enabled: workspace.visits });
  const since = visits.data && countedSince(visits.data, buckets);
  const list = useRowKeys<HTMLTableSectionElement>();
  return (
    <div className={table.scroll}>
      <table className={`${table.table} ${styles.table}`}>
        <thead>
          <tr>
            <th scope="col">Type</th>
            <th scope="col">Over time</th>
            {["Sent", "Delivered", "Opened", "Clicked", "Bounced"].map((label) => (
              <th key={label} scope="col" className={table.number}>
                {label}
              </th>
            ))}
            {workspace.visits && (
              <th scope="col" className={table.number}>
                {since ? (
                  <Tooltip content={since}>
                    <span className={styles.since}>Visits</span>
                  </Tooltip>
                ) : (
                  "Visits"
                )}
              </th>
            )}
          </tr>
        </thead>
        <tbody ref={list}>
          {types.map(({ id, name, counts, series }) => (
            <tr key={id}>
              <th scope="row">
                <Link to={linkTo(`/types/${id}`, { type: null })} className={styles.name} data-row>
                  <Tile icon={Tag} tone={VERDICT[domainHealth({ counts, recent: counts })].tone} />
                  <span className={table.link}>{name}</span>
                </Link>
              </th>
              <td>
                <Trend series={series} />
              </td>
              <Numbers counts={counts} />
              {workspace.visits && (
                <td className={table.number}>
                  <Visited name={name} view={visits.data} error={visits.error} />
                </td>
              )}
            </tr>
          ))}
          {unsorted.sent > 0 && (
            <tr>
              <th scope="row">
                <Link to={linkTo("/emails", { type: "none" })} className={styles.name} data-row>
                  <Tile icon={Tag} tone="slate" />
                  <span className={`${table.link} ${table.quiet}`}>No type yet</span>
                </Link>
              </th>
              <td />
              <Numbers counts={unsorted} />
              {workspace.visits && <td />}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Numbers({ counts }: { counts: Counts }) {
  const { sent, delivered, opened, openBase, clicked, clickBase, bounced } = counts;
  return (
    <>
      <td className={table.number}>{count(sent)}</td>
      <td className={table.number}>{sent > 0 && percent(delivered, sent)}</td>
      <td className={table.number}>
        <Tracked part={opened} whole={openBase} delivered={delivered} what="opens" />
      </td>
      <td className={table.number}>
        <Tracked part={clicked} whole={clickBase} delivered={delivered} what="clicks" />
      </td>
      <td className={table.number}>{sent > 0 && percent(bounced, sent)}</td>
    </>
  );
}

function Visited({
  name,
  view,
  error,
}: {
  name: string;
  view: VisitsView | undefined;
  error: Error | null;
}) {
  if (!view) return error ? <NotReported reason={error.message} /> : null;
  const series = view.types[name];
  if (!series) return <NotReported reason="Links in these emails are not counted" />;
  return count(series.reduce((sum, visits) => sum + visits, 0));
}

function Tracked({
  part,
  whole,
  delivered,
  what,
}: {
  part: number;
  whole: number;
  delivered: number;
  what: string;
}) {
  if (whole > 0) return percent(part, whole);
  return (
    delivered > 0 && <NotReported reason={`The provider that sent these does not track ${what}`} />
  );
}

function Suggestions({ suggestions }: { suggestions: TypeSuggestion[] }) {
  return (
    <Card title="Emails that look alike and have no type">
      <ul className={styles.suggestions}>
        {suggestions.map(({ name, rule, count: found }) => (
          <li key={rule.pattern}>
            <Pattern rule={rule} />
            <span className={styles.found}>{plural(found, "email")}</span>
            <TypeDialog
              title="Name this type"
              start={{ name, rules: [rule] }}
              trigger={<Button>Name it</Button>}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}
