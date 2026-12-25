import { ChevronDown, ChevronUp } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { MessageDetail } from "../../../../shared/api.ts";
import { nameFor, shapeOf } from "../../../../shared/type-rules.ts";
import { useApi } from "../../lib/api.ts";
import { useFilters } from "../../lib/filters.ts";
import { useKeys } from "../../lib/keys.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { Button, ButtonLink } from "../../ui/button.tsx";
import { CopyButton } from "../../ui/copy.tsx";
import { PageHero } from "../../ui/page-hero.tsx";
import { ProviderMark } from "../../ui/provider-mark.tsx";
import { Empty, Failure, Skeleton } from "../../ui/states.tsx";
import { StatusTile } from "../../ui/status.tsx";
import table from "../../ui/table.module.css";
import { Tooltip, Truncated } from "../../ui/tooltip.tsx";
import { TypeDialog } from "../types/type-dialog.tsx";
import { BounceNotice } from "./bounce-notice.tsx";
import { EmailContent } from "./email-content.tsx";
import styles from "./email-page.module.css";
import { EmailTrail } from "./email-trail.tsx";

export function EmailPage() {
  const { id = "" } = useParams();
  const { search } = useFilters();
  const navigate = useNavigate();
  const { data, error, isPlaceholderData, refetch } = useApi<MessageDetail>(
    `/messages/${id}${search}`,
  );
  const go = (to: number | null | undefined) => {
    if (to) navigate(`/emails/${to}${search}`, { replace: true });
  };
  useKeys({
    j: () => go(data?.older),
    k: () => go(data?.newer),
    Escape: () => navigate(`/emails${search}`),
  });

  if (error && !data) {
    return error.message === "No such email." ? (
      <Gone />
    ) : (
      <Failure error={error} retry={refetch} />
    );
  }
  if (!data) return <EmailSkeleton />;
  return (
    <article className={styles.page} data-stale={isPlaceholderData || undefined}>
      <PageHero
        title={data.recipient}
        tile={<StatusTile type={data.status} size="hero" />}
        back={{ to: `/emails${search}`, label: "Emails" }}
      >
        <Step label="Newer email" keys="K" to={data.newer} go={go} icon={<ChevronUp size={16} />} />
        <Step
          label="Older email"
          keys="J"
          to={data.older}
          go={go}
          icon={<ChevronDown size={16} />}
        />
      </PageHero>
      <EmailBody key={data.id} message={data} />
    </article>
  );
}

function Step({
  label,
  keys,
  icon,
  to,
  go,
}: {
  label: string;
  keys: string;
  icon: ReactNode;
  to: number | null;
  go: (to: number | null) => void;
}) {
  return (
    <Tooltip content={`${label} (${keys})`}>
      <Button square aria-label={label} disabled={!to} onClick={() => go(to)}>
        {icon}
      </Button>
    </Tooltip>
  );
}

function EmailBody({ message }: { message: MessageDetail }) {
  const { connection } = useConnections();
  const from = connection(message.connectionId);
  const capabilities = from?.provider.capabilities;
  return (
    <>
      <dl className={styles.details}>
        <Detail name="From">
          <Truncated text={message.sender} />
        </Detail>
        <Detail name="Subject">
          <Truncated text={message.subject || "No subject"} />
        </Detail>
        <Detail name="Type">
          <EmailTypeLink message={message} />
        </Detail>
        {from && (
          <Detail name="Provider">
            <span className={styles.provider}>
              <ProviderMark provider={from.provider} />
              {from.label}
            </span>
          </Detail>
        )}
        <Detail name="Id">
          <span className={styles.id}>
            <Truncated text={message.providerId} />
            <CopyButton text={message.providerId} label="Copy the id" />
          </span>
        </Detail>
        {message.to.length > 1 && <Addresses name="To" values={message.to} />}
        <Addresses name="Reply to" values={message.replyTo} />
        <Addresses name="Cc" values={message.cc} />
        <Addresses name="Bcc" values={message.bcc} />
        {message.tags.map(({ name, value }) => (
          <Detail key={name} name={name}>
            <Truncated text={value} />
          </Detail>
        ))}
      </dl>
      <section className={styles.trail}>
        <h2>What happened</h2>
        <EmailTrail message={message} timing={capabilities?.eventTimes ?? true} />
      </section>
      {message.outcome === "bounced" && <BounceNotice message={message} />}
      <EmailContent message={message} support={capabilities?.content ?? true} />
    </>
  );
}

/** What the email is, or the way to say so for every email like it. */
function EmailTypeLink({ message: { type, subject } }: { message: MessageDetail }) {
  const { linkTo } = useFilters();
  if (type) {
    return (
      <Link to={linkTo(`/types/${type.id}`, { type: null })} className={table.link}>
        {type.name}
      </Link>
    );
  }
  const pattern = shapeOf(subject);
  return (
    <TypeDialog
      title="What type of email is this?"
      start={{ name: nameFor(pattern), rules: [{ field: "subject", pattern }] }}
      trigger={
        <button type="button" className={table.link}>
          Choose a type
        </button>
      }
    />
  );
}

function Detail({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt>
        <Truncated text={name} />
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

function Addresses({ name, values }: { name: string; values: string[] }) {
  if (values.length === 0) return null;
  return (
    <Detail name={name}>
      <Truncated text={values.join(", ")} />
    </Detail>
  );
}

function Gone() {
  const { search } = useFilters();
  return (
    <Empty
      title="This email is not here"
      action={<ButtonLink to={`/emails${search}`}>Back to emails</ButtonLink>}
    >
      Its provider was disconnected, or the link is from another copy of Mailroom.
    </Empty>
  );
}

function EmailSkeleton() {
  return (
    <div aria-busy="true" className={styles.loading}>
      <span className="visually-hidden">Loading the email</span>
      <div>
        <Skeleton width={80} height={80} radius={24} />
        <Skeleton width={320} height={26} />
      </div>
      <Skeleton width="100%" height={44} radius={12} />
      <Skeleton width="100%" height={168} radius={22} />
      <Skeleton width="100%" height={420} radius={22} />
    </div>
  );
}
