import { useDeferredValue } from "react";
import type { AudienceRule, AudienceCount as Found } from "../../../../shared/broadcasts.ts";
import { useApi } from "../../lib/api.ts";
import { count, plural } from "../../lib/format.ts";
import styles from "./audience-count.module.css";

/** Who a rule finds right now. */
export function useAudienceCount(rule: AudienceRule | undefined) {
  const query = useDeferredValue(encodeURIComponent(JSON.stringify(rule ?? null)));
  return useApi<Found>(`/broadcasts/audiences/count?rule=${query}`, { enabled: Boolean(rule) });
}

/** How many people a rule reaches, and what to know about them before writing. */
export function AudienceCount({ rule }: { rule: AudienceRule }) {
  const { data, isPlaceholderData } = useAudienceCount(rule);
  return (
    <div className={styles.count} aria-live="polite" data-stale={isPlaceholderData || undefined}>
      <p>{data ? `${plural(data.people, "person", "people")} would get it` : "Counting"}</p>
      {data && notesOn(data).map((note) => <p key={note}>{note}</p>)}
    </div>
  );
}

/** Who is left out of an audience, and who in it is a risk. */
export function notesOn({ people, turned_off, long_unseen }: Found): string[] {
  const away = long_unseen === people ? "None of them has" : `${count(long_unseen)} have not`;
  return [
    ...(turned_off > 0
      ? [`${count(turned_off)} more turned this kind of email off, and are left out.`]
      : []),
    ...(long_unseen > 0
      ? [`${away} been seen for 90 days. They are the most likely to bounce or report spam.`]
      : []),
  ];
}
