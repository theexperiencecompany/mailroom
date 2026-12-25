import { Select as Base } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import button from "./button.module.css";
import overlay from "./overlay.module.css";
import styles from "./select.module.css";

export interface Option {
  value: string;
  label: string;
  icon?: ReactNode;
  note?: string;
}

const ALL = "";

/** One choice. A filter also has a first choice that clears it, and looks different while it is on. */
export function Select({
  label,
  all,
  value,
  options,
  onChange,
}: {
  /** What is being chosen, for screen readers. */
  label: string;
  /** The words for no filter, such as "All providers". Left out when there must be a choice. */
  all?: Option["label"];
  value: string | null;
  options: Option[];
  onChange: (value: string | null) => void;
}) {
  const chosen = options.find((option) => option.value === value);
  const row = (option: Option) => (
    <Base.Item key={option.value} value={option.value} className={overlay.item}>
      {option.icon}
      <Base.ItemText className={overlay.itemText}>{option.label}</Base.ItemText>
      {option.note && <span className={overlay.itemNote}>{option.note}</span>}
      <span className={overlay.check}>
        <Base.ItemIndicator>
          <Check size={14} strokeWidth={2.5} />
        </Base.ItemIndicator>
      </span>
    </Base.Item>
  );
  return (
    <Base.Root
      value={value ?? ALL}
      onValueChange={(next) => onChange(next === ALL ? null : (next as string))}
      modal={false}
    >
      <Base.Trigger
        aria-label={label}
        className={`${button.button} ${button.soft} ${styles.trigger}`}
        data-active={all && chosen ? "" : undefined}
      >
        {chosen?.icon}
        <span className={styles.value}>{chosen?.label ?? all}</span>
        <ChevronDown size={14} className={styles.chevron} />
      </Base.Trigger>
      <Base.Portal>
        <Base.Positioner
          className={overlay.positioner}
          sideOffset={6}
          align="end"
          alignItemWithTrigger={false}
          data-overlay
        >
          <Base.Popup className={overlay.menu}>
            {all && (
              <>
                {row({ value: ALL, label: all })}
                <div className={overlay.separator} />
              </>
            )}
            {options.map(row)}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
