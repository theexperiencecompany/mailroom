import { Link } from "react-router";
import type { MessageRow } from "../../../../shared/api.ts";
import { BOUNCE_REASONS } from "../../../../shared/bounce.ts";
import { ago } from "../../lib/format.ts";
import { useRowKeys } from "../../lib/row-keys.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { ProviderMark } from "../../ui/provider-mark.tsx";
import { Skeleton } from "../../ui/states.tsx";
import { StatusBadge, StatusTile } from "../../ui/status.tsx";
import { Time, Tooltip, Truncated } from "../../ui/tooltip.tsx";
import styles from "./email-list.module.css";

/** Emails, newest first. */
export function EmailList({ rows, search }: { rows: MessageRow[]; search: string }) {
  const list = useRowKeys<HTMLUListElement>();
  const { workspace } = useConnections();
  const several = workspace.connections.length > 1;
  return (
    <div className={styles.list} data-several={several || undefined}>
      <Head />
      <ul ref={list}>
        {rows.map((row) => (
          <li key={row.id}>
            <EmailRow row={row} search={search} several={several} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The rows are links, not table cells, so the headings are for the eye only. */
function Head() {
  return (
    <div className={styles.head} aria-hidden>
      <span>To</span>
      <span>Status</span>
      <span>Subject</span>
      <span>Sent</span>
    </div>
  );
}

function EmailRow({ row, search, several }: { row: MessageRow; search: string; several: boolean }) {
  const { connection } = useConnections();
  const from = connection(row.connectionId);
  return (
    <Link to={`/emails/${row.id}${search}`} className={styles.row} data-row>
      <span className={styles.recipient}>
        <StatusTile type={row.status} />
        <Truncated text={row.recipient} className={styles.address} />
        {row.moreRecipients > 0 && (
          <span className={styles.more}>and {row.moreRecipients} more</span>
        )}
      </span>
      <span className={styles.status}>
        <StatusBadge type={row.status} label={why(row)} />
      </span>
      <Truncated text={row.subject || "No subject"} className={styles.subject} />
      <Time at={row.sentAt} className={styles.time}>
        {ago(row.sentAt)}
      </Time>
      {several && from && (
        <Tooltip content={`Sent through ${from.label}`}>
          <span className={styles.provider}>
            <ProviderMark provider={from.provider} />
          </span>
        </Tooltip>
      )}
    </Link>
  );
}

/** A list of bounces should say why, not "Bounced" on every line. */
function why({ outcome, bounceReason }: MessageRow): string | undefined {
  const known = outcome === "bounced" && bounceReason && bounceReason !== "unknown";
  return known ? BOUNCE_REASONS[bounceReason] : undefined;
}

const WIDTHS = [168, 204, 142, 188, 156, 212, 174, 150, 196, 162, 180, 146];

export function EmailListSkeleton() {
  const { workspace } = useConnections();
  const several = workspace.connections.length > 1;
  return (
    <div className={styles.list} data-several={several || undefined} aria-busy="true">
      <span className="visually-hidden">Loading emails</span>
      <Head />
      {WIDTHS.map((width) => (
        <div key={width} className={styles.row}>
          <span className={styles.recipient}>
            <Skeleton width={32} height={32} radius={10} />
            <Skeleton width={width} />
          </span>
          <Skeleton width={76} height={24} radius={8} />
          <Skeleton width={width * 1.3} />
          <span className={styles.time}>
            <Skeleton width={48} />
          </span>
        </div>
      ))}
    </div>
  );
}
