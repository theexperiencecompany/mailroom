import { Dialog } from "@base-ui/react/dialog";
import { Plus, X } from "lucide-react";
import { type FormEvent, type ReactElement, useDeferredValue, useId, useState } from "react";
import type { RulesPreview } from "../../../../shared/api.ts";
import { LONGEST_NAME, type RuleField, type TypeRule } from "../../../../shared/type-rules.ts";
import { useApi, useSend } from "../../lib/api.ts";
import { plural, sentence } from "../../lib/format.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { Button } from "../../ui/button.tsx";
import field from "../../ui/field.module.css";
import overlay from "../../ui/overlay.module.css";
import { Select } from "../../ui/select.tsx";
import { Tooltip } from "../../ui/tooltip.tsx";
import styles from "./type-dialog.module.css";

interface Draft {
  name: string;
  rules: TypeRule[];
}

const FIELDS: { value: RuleField; label: string; placeholder: string }[] = [
  { value: "subject", label: "Subject is", placeholder: "Your receipt for *" },
  { value: "sender", label: "From has", placeholder: "billing@example.com" },
  { value: "tag", label: "Tag is", placeholder: "category: receipt" },
];

/** Names a type and says which emails belong to it. Without an id it makes one, or adds to it. */
export function TypeDialog({
  trigger,
  title,
  id,
  start,
}: {
  trigger: ReactElement<Record<string, unknown>>;
  title: string;
  id?: number;
  start: Draft;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger render={trigger} />
      <Dialog.Portal>
        <Dialog.Backdrop className={overlay.backdrop} />
        <Dialog.Popup className={`${overlay.dialog} ${styles.dialog}`} data-overlay>
          <Dialog.Title>{title}</Dialog.Title>
          <TypeForm id={id} start={start} close={() => setOpen(false)} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function TypeForm({ id, start, close }: { id?: number; start: Draft; close: () => void }) {
  const { types } = useConnections().workspace;
  const [name, setName] = useState(start.name);
  const [rules, setRules] = useState(() =>
    start.rules.map((rule, index) => ({ ...rule, key: index })),
  );
  const nameId = useId();
  const save = useSend<Draft>(id ? "PUT" : "POST", id ? `/types/${id}` : "/types");
  const filled = rules
    .filter(({ pattern }) => pattern.trim() !== "")
    .map((rule) => ({ field: rule.field, pattern: rule.pattern.trim() }));
  const existing =
    !id && types.find((type) => type.name.toLowerCase() === name.trim().toLowerCase());

  const change = (key: number, next: Partial<TypeRule>) =>
    setRules((all) => all.map((rule) => (rule.key === key ? { ...rule, ...next } : rule)));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ name: name.trim(), rules: filled }, { onSuccess: close });
  };

  return (
    <form onSubmit={submit}>
      <label className={field.label} htmlFor={nameId}>
        Name
      </label>
      <input
        id={nameId}
        className={field.input}
        value={name}
        maxLength={LONGEST_NAME}
        placeholder="Receipts"
        list={id ? undefined : `${nameId}-types`}
        autoComplete="off"
        onChange={(event) => {
          save.reset();
          setName(event.target.value);
        }}
      />
      {!id && (
        <datalist id={`${nameId}-types`}>
          {types.map((type) => (
            <option key={type.id} value={type.name} />
          ))}
        </datalist>
      )}
      <fieldset className={styles.rules}>
        <legend className={field.label}>Emails where any of these fit</legend>
        {rules.map((rule) => (
          <div key={rule.key} className={styles.rule}>
            <Select
              label="What to look at"
              value={rule.field}
              options={FIELDS}
              onChange={(value) => change(rule.key, { field: value as RuleField })}
            />
            <input
              className={field.input}
              value={rule.pattern}
              aria-label="What it has to be"
              placeholder={FIELDS.find(({ value }) => value === rule.field)?.placeholder}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => change(rule.key, { pattern: event.target.value })}
            />
            <Tooltip content="Remove this line">
              <Button
                look="ghost"
                square
                aria-label="Remove this line"
                disabled={rules.length === 1}
                onClick={() => setRules((all) => all.filter(({ key }) => key !== rule.key))}
              >
                <X size={15} aria-hidden />
              </Button>
            </Tooltip>
          </div>
        ))}
      </fieldset>
      <div className={styles.under}>
        <Button
          look="ghost"
          onClick={() =>
            setRules((all) => [
              ...all,
              { field: "subject", pattern: "", key: Math.max(...all.map(({ key }) => key)) + 1 },
            ])
          }
        >
          <Plus size={14} aria-hidden />
          Add a line
        </Button>
        <span>* stands for anything</span>
      </div>
      <Finds rules={filled} />
      {save.error && (
        <p className={field.error} role="alert">
          {sentence(save.error.message)}
        </p>
      )}
      <div className={styles.actions}>
        {existing && <span>Adds to your type {existing.name}</span>}
        <Dialog.Close render={<Button>Cancel</Button>} />
        <Button
          type="submit"
          look="solid"
          disabled={name.trim() === "" || filled.length === 0}
          busy={save.isPending}
        >
          {existing ? "Add" : "Save"}
        </Button>
      </div>
    </form>
  );
}

/** Which emails the lines find right now, so a mistake shows before it is saved. */
function Finds({ rules }: { rules: TypeRule[] }) {
  const query = useDeferredValue(encodeURIComponent(JSON.stringify(rules)));
  const { data } = useApi<RulesPreview>(`/types/preview?rules=${query}`);
  return (
    <div className={styles.finds} aria-live="polite">
      <p>{data ? `Finds ${plural(data.count, "email")} in all your history` : "Looking"}</p>
      <ul>
        {data?.subjects.map((subject) => (
          <li key={subject}>{subject || "No subject"}</li>
        ))}
      </ul>
    </div>
  );
}
