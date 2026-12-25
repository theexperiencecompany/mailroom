import { Plus, Users } from "lucide-react";
import type { Audience } from "../../../../shared/broadcasts.ts";
import { useApi, useSend } from "../../lib/api.ts";
import { count } from "../../lib/format.ts";
import { Button } from "../../ui/button.tsx";
import { Confirm } from "../../ui/confirm.tsx";
import { PageHeader } from "../../ui/page-header.tsx";
import { Empty, Failure, Skeleton } from "../../ui/states.tsx";
import table from "../../ui/table.module.css";
import { Tile } from "../../ui/tile.tsx";
import { useAudienceCount } from "./audience-count.tsx";
import { AudienceDialog } from "./audience-dialog.tsx";
import styles from "./audiences-page.module.css";
import { BroadcastTabs } from "./broadcast-tabs.tsx";
import { ruleWords } from "./words.ts";

const MINUTE = 60_000;
const NewAudience = () => (
  <AudienceDialog
    trigger={
      <Button>
        <Plus size={14} aria-hidden />
        New audience
      </Button>
    }
  />
);

/** Who broadcasts can go to. */
export function AudiencesPage() {
  const { data, error, refetch } = useApi<Audience[]>("/broadcasts/audiences", { every: MINUTE });
  return (
    <>
      <PageHeader title="Broadcasts">
        <NewAudience />
      </PageHeader>
      <BroadcastTabs />
      {error && !data && <Failure error={error} retry={refetch} />}
      {!data && !error && (
        <div aria-busy="true">
          <Skeleton width="100%" height={280} radius={22} />
        </div>
      )}
      {data?.length === 0 && (
        <Empty title="Decide who you write to" icon={Users} action={<NewAudience />}>
          Describe people once, such as everyone seen this month, and use it for any broadcast.
        </Empty>
      )}
      {data && data.length > 0 && (
        <div className={table.scroll}>
          <table className={`${table.table} ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">Audience</th>
                <th scope="col">Who</th>
                <th scope="col" className={table.number}>
                  People now
                </th>
                <th scope="col" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {data.map((audience) => (
                <AudienceRow key={audience.id} audience={audience} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function AudienceRow({ audience }: { audience: Audience }) {
  const { id, name, rule } = audience;
  const { data: found } = useAudienceCount(rule);
  const remove = useSend("DELETE", `/broadcasts/audiences/${id}`);
  return (
    <tr>
      <th scope="row">
        <span className={styles.name}>
          <Tile icon={Users} tone="slate" />
          {name}
        </span>
      </th>
      <td className={styles.who}>{ruleWords(rule)}</td>
      <td className={table.number}>{found && count(found.people)}</td>
      <td>
        <span className={styles.actions}>
          <Confirm
            trigger={<Button look="ghost">Delete</Button>}
            title={`Delete the audience ${name}?`}
            action="Delete it"
            onConfirm={() => remove.mutate()}
          >
            Nobody is deleted. A draft that uses it has to choose another audience.
          </Confirm>
          <AudienceDialog audience={audience} trigger={<Button>Change</Button>} />
        </span>
      </td>
    </tr>
  );
}
