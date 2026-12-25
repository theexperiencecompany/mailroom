import { Tag } from "lucide-react";
import { useMemo } from "react";
import { useNavigate, useParams } from "react-router";
import type { EmailType, Overview, TypesView } from "../../../../shared/api.ts";
import { BounceRows } from "../../charts/bounce-rows.tsx";
import { useAxis } from "../../charts/timeline.tsx";
import { useApi, useSend } from "../../lib/api.ts";
import { PinnedFilters, useFilters } from "../../lib/filters.ts";
import { plural } from "../../lib/format.ts";
import { useKeys } from "../../lib/keys.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { Button, ButtonLink } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { Confirm } from "../../ui/confirm.tsx";
import { PageHero } from "../../ui/page-hero.tsx";
import { RangePicker } from "../../ui/range-picker.tsx";
import { Empty, Failure } from "../../ui/states.tsx";
import { Tile } from "../../ui/tile.tsx";
import { domainHealth, VERDICT } from "../domains/health.ts";
import { rateMetrics } from "../overview/metrics.ts";
import overview from "../overview/overview-page.module.css";
import { OverviewSkeleton } from "../overview/overview-skeleton.tsx";
import { RateCard } from "../overview/rate-card.tsx";
import { VolumeCard } from "../overview/volume-card.tsx";
import { Pattern } from "./pattern.tsx";
import { TypeDialog } from "./type-dialog.tsx";
import styles from "./type-page.module.css";
import { VisitsCard } from "./visits-card.tsx";

/** One type of email: everything here, and everything it links to, is about that type only. */
export function TypePage() {
  const { id = "" } = useParams();
  const pinned = useMemo(() => ({ type: id }), [id]);
  return (
    <PinnedFilters value={pinned}>
      <TypeView id={Number(id)} />
    </PinnedFilters>
  );
}

function TypeView({ id }: { id: number }) {
  const navigate = useNavigate();
  const { filters, change, search, linkTo } = useFilters();
  const all = useApi<TypesView>(`/types${search}`);
  const { data, error, isPlaceholderData, refetch } = useApi<Overview>(`/overview${search}`);
  const back = linkTo("/types", { type: null });
  useKeys({ Escape: () => navigate(back) });
  const type = all.data?.types.find((candidate) => candidate.id === id);

  if (all.data && !type) {
    return (
      <Empty
        title="This type is not here"
        icon={Tag}
        action={<ButtonLink to={back}>See your types</ButtonLink>}
      >
        It was deleted, or the link is from another copy of Mailroom.
      </Empty>
    );
  }
  const failure = error ?? all.error;
  return (
    <>
      <PageHero
        title={type?.name ?? ""}
        tile={
          <Tile
            icon={Tag}
            tone={
              type
                ? VERDICT[domainHealth({ counts: type.counts, recent: type.counts })].tone
                : "slate"
            }
            size="hero"
          />
        }
        back={{ to: back, label: "Types" }}
      >
        {type && type.counts.sent > 0 && (
          <ButtonLink to={linkTo("/emails")}>See {plural(type.counts.sent, "email")}</ButtonLink>
        )}
        <RangePicker range={filters.range} onChange={change} />
      </PageHero>
      {failure && !data && <Failure error={failure} retry={refetch} />}
      {!data && !failure && <OverviewSkeleton />}
      {data && type && (
        <div className={overview.page} data-stale={isPlaceholderData || undefined}>
          <div className={overview.cards}>
            <TypeNumbers data={data} name={type.name} />
            <Rules type={type} onDeleted={() => navigate(back)} />
          </div>
        </div>
      )}
    </>
  );
}

function TypeNumbers({ data, name }: { data: Overview; name: string }) {
  const { workspace } = useConnections();
  const { linkTo } = useFilters();
  const axis = useAxis(data.unit, data.buckets);
  if (data.totals.sent === 0) {
    return <p className={styles.none}>No email of this type was sent in this period.</p>;
  }
  // Only the providers that sent it: the others would make its open rate read "Not reported".
  const connections = workspace.connections.filter(({ id }) =>
    data.byConnection.some(({ connectionId, counts }) => connectionId === id && counts.sent > 0),
  );
  return (
    <>
      <VolumeCard data={data} axis={axis} connections={connections} />
      <div className={overview.rates}>
        {rateMetrics(connections).map((metric) => (
          <RateCard key={metric.id} metric={metric} data={data} axis={axis} />
        ))}
      </div>
      {workspace.visits && <VisitsCard name={name} axis={axis} />}
      {data.bounces.total > 0 && (
        <Card title="Where the bounces went">
          <BounceRows
            report={data.bounces}
            axis={axis}
            linkTo={(changes) => linkTo("/emails", changes)}
          />
        </Card>
      )}
    </>
  );
}

function Rules({ type, onDeleted }: { type: EmailType; onDeleted: () => void }) {
  const remove = useSend("DELETE", `/types/${type.id}`);
  return (
    <Card
      title="What makes an email this type"
      aside={
        <div className={styles.actions}>
          <Confirm
            trigger={<Button look="ghost">Delete</Button>}
            title={`Delete the type ${type.name}?`}
            action="Delete it"
            onConfirm={() => remove.mutate(undefined, { onSuccess: onDeleted })}
          >
            Its emails stay in Mailroom. They go to another type if one fits, or to no type.
          </Confirm>
          <TypeDialog
            title={`Change ${type.name}`}
            id={type.id}
            start={type}
            trigger={<Button>Change</Button>}
          />
        </div>
      }
    >
      <ul className={styles.rules}>
        {type.rules.map((rule) => (
          <li key={`${rule.field} ${rule.pattern}`}>
            <Pattern rule={rule} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
