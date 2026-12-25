import { Dialog } from "@base-ui/react/dialog";
import { type FormEvent, type ReactElement, useState } from "react";
import {
  type Audience,
  type AudienceRule,
  CHAT_APPS,
  EVERYONE,
  LONGEST_NAME,
  PLANS,
} from "../../../../shared/broadcasts.ts";
import { useSend } from "../../lib/api.ts";
import { sentence } from "../../lib/format.ts";
import { Button } from "../../ui/button.tsx";
import field from "../../ui/field.module.css";
import { TextField } from "../../ui/field.tsx";
import overlay from "../../ui/overlay.module.css";
import { type Option, Select } from "../../ui/select.tsx";
import { AudienceCount } from "./audience-count.tsx";
import styles from "./audience-dialog.module.css";
import { CHAT_APP, PLAN } from "./words.ts";

const PERIODS = [7, 30, 90, 180];

/** Names an audience and says who is in it. Without an audience it makes one. */
export function AudienceDialog({
  trigger,
  audience,
  onSaved,
}: {
  trigger: ReactElement<Record<string, unknown>>;
  audience?: Audience;
  onSaved?: (audience: Audience) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger render={trigger} />
      <Dialog.Portal>
        <Dialog.Backdrop className={overlay.backdrop} />
        <Dialog.Popup className={`${overlay.dialog} ${styles.dialog}`} data-overlay>
          <Dialog.Title>{audience ? `Change ${audience.name}` : "New audience"}</Dialog.Title>
          <Dialog.Description className={styles.about}>
            People are looked up when you send, so it is never out of date.
          </Dialog.Description>
          <AudienceForm
            audience={audience}
            onSaved={(saved) => {
              setOpen(false);
              onSaved?.(saved);
            }}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function AudienceForm({
  audience,
  onSaved,
}: {
  audience?: Audience;
  onSaved: (audience: Audience) => void;
}) {
  const [name, setName] = useState(audience?.name ?? "");
  const [rule, setRule] = useState<AudienceRule>(audience?.rule ?? EVERYONE);
  const change = (next: Partial<AudienceRule>) => setRule((all) => ({ ...all, ...next }));
  const save = useSend<Omit<Audience, "id">, Audience>(
    audience ? "PUT" : "POST",
    `/broadcasts/audiences${audience ? `/${audience.id}` : ""}`,
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ name: name.trim(), rule }, { onSuccess: onSaved });
  };
  return (
    <form onSubmit={submit}>
      <TextField
        label="Name"
        value={name}
        maxLength={LONGEST_NAME}
        placeholder="Seen this month"
        onChange={(next) => {
          save.reset();
          setName(next);
        }}
      />
      <fieldset className={styles.rule}>
        <legend className={field.label}>People who fit all of these</legend>
        <Row name="Plan">
          <Select
            label="Plan"
            all="Any plan"
            value={rule.plan}
            options={PLANS.map((value) => ({ value, label: PLAN[value] }))}
            onChange={(plan) => change({ plan: plan as AudienceRule["plan"] })}
          />
        </Row>
        <Row name="Last seen">
          <LastSeen rule={rule} onChange={change} />
        </Row>
        <Row name="Joined">
          <Select
            label="Joined"
            all="Any time"
            value={rule.joined_within_days?.toString() ?? null}
            options={periods(rule.joined_within_days, (days) => `In the last ${days} days`)}
            onChange={(days) => change({ joined_within_days: days ? Number(days) : null })}
          />
        </Row>
        <Row name="Chat app">
          <Select
            label="Chat app"
            all="Any or none"
            value={rule.chat_app}
            options={CHAT_APPS.map((value) => ({ value, label: CHAT_APP[value] }))}
            onChange={(app) => change({ chat_app: app as AudienceRule["chat_app"] })}
          />
        </Row>
      </fieldset>
      <AudienceCount rule={rule} />
      {save.error && (
        <p className={field.error} role="alert">
          {sentence(save.error.message)}
        </p>
      )}
      <div className={styles.actions}>
        <Dialog.Close render={<Button>Cancel</Button>} />
        <Button type="submit" look="solid" disabled={name.trim() === ""} busy={save.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}

function Row({ name, children }: { name: string; children: ReactElement }) {
  return (
    <div className={styles.row}>
      <span>{name}</span>
      {children}
    </div>
  );
}

/** The usual periods, and the one a rule already has when it is another. */
function periods(chosen: number | null, label: (days: number) => string, mark = ""): Option[] {
  const days = [...new Set([...PERIODS, ...(chosen ? [chosen] : [])])].sort((a, b) => a - b);
  return days.map((each) => ({ value: `${mark}${each}`, label: label(each) }));
}

/** Seen and not seen are one question, so they are one choice. */
function LastSeen({
  rule: { used_within_days: within, unused_for_days: away },
  onChange,
}: {
  rule: AudienceRule;
  onChange: (next: Partial<AudienceRule>) => void;
}) {
  return (
    <Select
      label="Last seen"
      all="Any time"
      value={within ? `${within}` : away ? `-${away}` : null}
      options={[
        ...periods(within, (days) => `In the last ${days} days`),
        ...periods(away, (days) => `Not for ${days} days`, "-"),
      ]}
      onChange={(choice) => {
        const days = Number(choice);
        onChange({
          used_within_days: days > 0 ? days : null,
          unused_for_days: days < 0 ? -days : null,
        });
      }}
    />
  );
}
