import { Megaphone, Plus } from "lucide-react";
import { Link, useNavigate } from "react-router";
import {
  type Audience,
  type Broadcast,
  type BroadcastView,
  type DraftChange,
  NO_WORDS,
} from "../../../../shared/broadcasts.ts";
import { useApi, useSend } from "../../lib/api.ts";
import { ago, count } from "../../lib/format.ts";
import { useRowKeys } from "../../lib/row-keys.ts";
import { Button } from "../../ui/button.tsx";
import { PageHeader } from "../../ui/page-header.tsx";
import { Empty, Failure, Skeleton } from "../../ui/states.tsx";
import { Badge } from "../../ui/status.tsx";
import table from "../../ui/table.module.css";
import { Tile } from "../../ui/tile.tsx";
import { Time, Truncated } from "../../ui/tooltip.tsx";
import { BroadcastTabs } from "./broadcast-tabs.tsx";
import styles from "./broadcasts-page.module.css";
import { audienceSize, PROGRESS } from "./words.ts";

const MINUTE = 60_000;

/** Every broadcast, newest first. */
export function BroadcastsPage() {
  const { data, error, refetch } = useApi<Broadcast[]>("/broadcasts", { every: MINUTE });
  return (
    <>
      <PageHeader title="Broadcasts">
        <NewBroadcast />
      </PageHeader>
      <BroadcastTabs />
      {error && !data && <Failure error={error} retry={refetch} />}
      {!data && !error && (
        <div aria-busy="true">
          <Skeleton width="100%" height={280} radius={22} />
        </div>
      )}
      {data?.length === 0 && (
        <Empty title="Tell people something" icon={Megaphone} action={<NewBroadcast />}>
          Write one email to many people. Nothing goes out until you press Send.
        </Empty>
      )}
      {data && data.length > 0 && <BroadcastTable broadcasts={data} />}
    </>
  );
}

function NewBroadcast() {
  const navigate = useNavigate();
  const create = useSend<DraftChange, BroadcastView>("POST", "/broadcasts");
  return (
    <Button
      busy={create.isPending}
      onClick={() =>
        create.mutate(
          { name: "New broadcast", source: NO_WORDS },
          { onSuccess: ({ id }) => navigate(`/broadcasts/${id}`) },
        )
      }
    >
      <Plus size={14} aria-hidden />
      New broadcast
    </Button>
  );
}

function BroadcastTable({ broadcasts }: { broadcasts: Broadcast[] }) {
  const { data: audiences } = useApi<Audience[]>("/broadcasts/audiences");
  const list = useRowKeys<HTMLTableSectionElement>();
  return (
    <div className={table.scroll}>
      <table className={`${table.table} ${styles.table}`}>
        <thead>
          <tr>
            <th scope="col">Broadcast</th>
            <th scope="col">Audience</th>
            <th scope="col">Status</th>
            <th scope="col" className={table.number}>
              Sent
            </th>
            <th scope="col" className={table.number}>
              When
            </th>
          </tr>
        </thead>
        <tbody ref={list}>
          {broadcasts.map((broadcast) => {
            const { id, name, subject, audience_id, status, owed } = broadcast;
            const { label, tone, icon } = PROGRESS[status];
            const when = Date.parse(broadcast.started_at ?? broadcast.updated_at);
            const audience = audiences?.find((each) => each.id === audience_id);
            return (
              <tr key={id}>
                <th scope="row">
                  <Link to={`/broadcasts/${id}`} className={styles.name} data-row>
                    <Tile icon={icon} tone={tone} />
                    <span className={styles.words}>
                      <Truncated text={name} className={table.link} />
                      <Truncated text={subject || "No subject yet"} className={styles.subject} />
                    </span>
                  </Link>
                </th>
                <td className={audience ? undefined : table.quiet}>
                  {audience?.name ?? "Not chosen"}
                </td>
                <td>
                  <Badge tone={tone}>{label}</Badge>
                </td>
                <td className={table.number}>
                  {status !== "draft" && `${count(owed)} of ${count(audienceSize(broadcast))}`}
                </td>
                <td className={`${table.number} ${table.quiet}`}>
                  <Time at={when}>{ago(when)}</Time>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
