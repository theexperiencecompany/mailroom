import { Dialog } from "@base-ui/react/dialog";
import { Fingerprint } from "lucide-react";
import { useState } from "react";
import type { Audience, BroadcastView, DeskView } from "../../../../shared/broadcasts.ts";
import { count, day, plural, sentence } from "../../lib/format.ts";
import { useApproved, useTouchIdSetup } from "../../lib/passkey.ts";
import { Button } from "../../ui/button.tsx";
import field from "../../ui/field.module.css";
import overlay from "../../ui/overlay.module.css";
import { notesOn, useAudienceCount } from "./audience-count.tsx";
import styles from "./send-dialog.module.css";
import type { Draft } from "./use-draft.ts";
import { daysFor } from "./words.ts";

const DAY = 24 * 60 * 60_000;

/** The last look before many people get an email, and the finger that lets it go. */
export function SendDialog({
  broadcast,
  draft,
  audience,
  desk,
}: {
  broadcast: BroadcastView;
  draft: Draft;
  audience: Audience;
  desk: DeskView;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger render={<Button look="solid">Send</Button>} />
      <Dialog.Portal>
        <Dialog.Backdrop className={overlay.backdrop} />
        <Dialog.Popup className={`${overlay.dialog} ${styles.dialog}`} data-overlay>
          <LastLook broadcast={broadcast} draft={draft} audience={audience} desk={desk} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function LastLook({
  broadcast,
  draft,
  audience,
  desk,
}: {
  broadcast: BroadcastView;
  draft: Draft;
  audience: Audience;
  desk: DeskView;
}) {
  const { data: found } = useAudienceCount(audience.rule);
  const send = useApproved<{ people: number }>(`/broadcasts/${broadcast.id}/send`);
  const setup = useTouchIdSetup();
  const people = found?.people ?? 0;
  const days = daysFor(people, draft.perDay);
  const error = draft.error ?? send.error ?? setup.error;
  const go = async () => {
    await draft.settle();
    send.mutate({ people });
  };
  return (
    <>
      <Dialog.Title>
        {found ? `Send to ${plural(people, "person", "people")}?` : "Counting who gets it"}
      </Dialog.Title>
      <Dialog.Description className={styles.subject}>{draft.subject}</Dialog.Description>
      <p className={styles.words}>
        {days === 1
          ? "It goes out over the next day."
          : `${count(draft.perDay)} go out a day, so the last one leaves around ${day(Date.now() + (days - 1) * DAY)}.`}{" "}
        You can pause it at any time, and Mailroom pauses it by itself if too many bounce or are
        marked as spam.
      </p>
      {found &&
        notesOn(found).map((note) => (
          <p key={note} className={styles.words}>
            {note}
          </p>
        ))}
      {error && (
        <p className={field.error} role="alert">
          {sentence(error.message)}
        </p>
      )}
      <div className={styles.actions}>
        <Dialog.Close render={<Button>Not yet</Button>} />
        {desk.ready ? (
          <Button
            look="solid"
            disabled={people === 0}
            busy={send.isPending}
            onClick={() => go().catch(() => {})}
          >
            {desk.locked && <Fingerprint size={15} aria-hidden />}
            Send to {plural(people, "person", "people")}
          </Button>
        ) : (
          <Button look="solid" busy={setup.isPending} onClick={() => setup.mutate()}>
            <Fingerprint size={15} aria-hidden />
            Set up Touch ID to send
          </Button>
        )}
      </div>
    </>
  );
}
