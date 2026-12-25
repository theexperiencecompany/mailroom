import type { Audience, BroadcastView, DeskView } from "../../../../shared/broadcasts.ts";
import { useApi, useSend } from "../../lib/api.ts";
import { count, percent, plural, sentence } from "../../lib/format.ts";
import { useApproved } from "../../lib/passkey.ts";
import { Button, ButtonLink } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { Confirm } from "../../ui/confirm.tsx";
import { Figure } from "../../ui/figure.tsx";
import { PageHero } from "../../ui/page-hero.tsx";
import { Badge } from "../../ui/status.tsx";
import { Tile } from "../../ui/tile.tsx";
import { Letter } from "./letter.tsx";
import styles from "./sent-broadcast.module.css";
import { audienceSize, daysFor, PROGRESS } from "./words.ts";

/** A broadcast that left: how far it got, how it did, and how to stop it. */
export function SentBroadcast({ broadcast }: { broadcast: BroadcastView }) {
  const { id, name, subject, status, audience_id, source, html, held } = broadcast;
  const { data: desk } = useApi<DeskView>("/broadcasts/desk");
  const { data: audiences } = useApi<Audience[]>("/broadcasts/audiences");
  const audience = audiences?.find((each) => each.id === audience_id);
  const pause = useSend("POST", `/broadcasts/${id}/pause`);
  const stop = useSend("POST", `/broadcasts/${id}/cancel`);
  const resume = useApproved<Record<string, never>>(`/broadcasts/${id}/resume`);
  const { label, tone, icon } = PROGRESS[status];
  const going = status === "sending" || status === "paused";
  const error = pause.error ?? stop.error ?? resume.error;
  return (
    <>
      <PageHero
        title={name}
        tile={<Tile icon={icon} tone={tone} size="hero" />}
        back={{ to: "/broadcasts", label: "Broadcasts" }}
        badge={<Badge tone={tone}>{label}</Badge>}
      >
        {going && (
          <Confirm
            trigger={<Button look="ghost">Stop</Button>}
            title="Stop it for good?"
            action="Stop it"
            onConfirm={() => stop.mutate()}
          >
            {plural(broadcast.waiting, "person", "people")} will never get it. What already left
            cannot be called back.
          </Confirm>
        )}
        {status === "sending" && (
          <Button busy={pause.isPending} onClick={() => pause.mutate()}>
            Pause
          </Button>
        )}
        {status === "paused" && (
          <Button look="solid" busy={resume.isPending} onClick={() => resume.mutate({})}>
            Carry on
          </Button>
        )}
        {broadcast.results.sent > 0 && (
          <ButtonLink to={`/emails?q=${encodeURIComponent(subject)}`}>
            See {plural(broadcast.results.sent, "email")}
          </ButtonLink>
        )}
      </PageHero>
      {error && (
        <p className={styles.notice} data-tone="red" role="alert">
          {sentence(error.message)}
        </p>
      )}
      {status === "paused" && held && (
        <p className={styles.notice} data-tone="amber">
          <strong>Mailroom paused this.</strong> {held} See who bounced before you carry on: from
          here on it is your call, and Mailroom will not stop it again.
        </p>
      )}
      <div className={styles.cards}>
        <Card title={going ? "How it is going" : "How it went"}>
          <Progress broadcast={broadcast} />
          <Results broadcast={broadcast} />
          <p className={styles.who}>
            {audience && `Sent to ${audience.name}. `}
            {broadcast.skipped > 0 &&
              `${plural(broadcast.skipped, "person", "people")} left, said no or stopped fitting the audience first, and got nothing.`}
          </p>
        </Card>
        <Letter brand={desk?.brand} subject={subject} preview={source?.preview ?? ""} html={html} />
      </div>
    </>
  );
}

function Progress({ broadcast }: { broadcast: BroadcastView }) {
  const { owed, waiting, status, per_day } = broadcast;
  const all = audienceSize(broadcast);
  const share = all === 0 ? 1 : (all - waiting) / all;
  return (
    <div className={styles.progress}>
      <p>
        <strong>{count(owed)}</strong> of {plural(all, "person", "people")}
        {waiting > 0 && status !== "cancelled" && (
          <span>
            {" "}
            · {count(waiting)} still waiting, {plural(daysFor(waiting, per_day), "day")} at{" "}
            {count(per_day)} a day
          </span>
        )}
      </p>
      <div className={styles.track} data-tone={PROGRESS[status].tone} aria-hidden>
        <span style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

function Results({ broadcast: { results } }: { broadcast: BroadcastView }) {
  const { sent, delivered, bounced, complained, opened, openBase, clicked, clickBase } = results;
  if (sent === 0) {
    return <p className={styles.none}>Results show here as providers report them.</p>;
  }
  return (
    <div className={styles.figures}>
      <Figure label="Delivered" value={percent(delivered, sent)}>
        {count(delivered)} of {count(sent)}
      </Figure>
      <Figure label="Bounced" value={percent(bounced, sent)}>
        {count(bounced)}
      </Figure>
      <Figure label="Marked as spam" value={percent(complained, delivered)}>
        {count(complained)}
      </Figure>
      {openBase > 0 && (
        <Figure label="Opened" value={percent(opened, openBase)}>
          {count(opened)}
        </Figure>
      )}
      {clickBase > 0 && (
        <Figure label="Clicked" value={percent(clicked, clickBase)}>
          {count(clicked)}
        </Figure>
      )}
    </div>
  );
}
