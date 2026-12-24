import type { MessageDetail, Support, TimelineEvent } from "../../../../shared/api.ts";
import { day, duration, time } from "../../lib/format.ts";
import { STATUS, StatusBadge } from "../../ui/status.tsx";
import { Time, Tooltip, Truncated } from "../../ui/tooltip.tsx";
import styles from "./email-trail.module.css";

/** Everything known to have happened, left to right, with the wait written on the line between. */
export function EmailTrail({
  message,
  timing,
}: {
  message: MessageDetail;
  /** Why times are not exact, when they are not. */
  timing: Support;
}) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling box must be reachable by keyboard
    <section className={styles.ground} tabIndex={0} aria-label="What happened, in order">
      <ol className={styles.trail}>
        {message.events.map((event, index) => {
          const { icon: Icon, tone } = STATUS[event.type];
          const before = message.events[index - 1];
          const wait = event.at !== null && before?.at ? duration(event.at - before.at) : null;
          return (
            <li key={`${event.type} ${event.at ?? event.between?.by}`} className={styles.event}>
              {wait && <span className={styles.wait}>{wait}</span>}
              <span className={styles.icon} data-tone={tone}>
                <Icon size={17} strokeWidth={1.75} aria-hidden />
              </span>
              <span className={styles.badge}>
                <StatusBadge type={event.type} />
              </span>
              <span className={styles.when}>
                <When event={event} timing={timing} />
              </span>
              {event.detail && event.type !== "bounced" && (
                <Truncated text={event.detail} className={styles.detail} />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function When({ event, timing }: { event: TimelineEvent; timing: Support }) {
  if (event.at !== null) {
    return (
      <Time at={event.at}>
        {day(event.at)}, {time(event.at)}
      </Time>
    );
  }
  if (!event.between) return null;
  const { after, by } = event.between;
  const words = event.noticed
    ? `Some time before ${day(by)}, ${time(by)}`
    : `${day(after)}, between ${time(after)} and ${time(by)}`;
  return (
    <Tooltip content={timing === true ? words : `${words}. ${timing}`}>
      <span className={styles.rough}>
        {event.noticed ? `Before ${day(by)}, ${time(by)}` : `About ${day(by)}, ${time(by)}`}
      </span>
    </Tooltip>
  );
}
