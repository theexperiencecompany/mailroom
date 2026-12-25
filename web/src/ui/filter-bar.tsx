import { X } from "lucide-react";
import { useFilters } from "../lib/filters.ts";
import { useConnections } from "../shell/use-connected.ts";
import styles from "./filter-bar.module.css";
import { ProviderMark } from "./provider-mark.tsx";
import { RangePicker } from "./range-picker.tsx";
import { Select } from "./select.tsx";
import { Tooltip } from "./tooltip.tsx";

/** Period, provider, sending domain and type: the filters every page shares. */
export function FilterBar({ children }: { children?: React.ReactNode }) {
  const { filters, change } = useFilters();
  const { workspace } = useConnections();
  const { connections, sendingDomains, types } = workspace;
  return (
    <>
      {children}
      {connections.length > 1 && (
        <Select
          label="Provider"
          all="All providers"
          value={filters.connection}
          options={connections.map((connection) => ({
            value: connection.id,
            label: connection.label,
            icon: <ProviderMark provider={connection.provider} size={16} />,
          }))}
          onChange={(connection) => change({ connection })}
        />
      )}
      {sendingDomains.length > 1 && (
        <Select
          label="Sent from"
          all="All domains"
          value={filters.sender}
          options={sendingDomains.map((name) => ({ value: name, label: name }))}
          onChange={(sender) => change({ sender })}
        />
      )}
      {types.length > 0 && (
        <Select
          label="Type"
          all="All types"
          value={filters.type === null ? null : String(filters.type)}
          options={[
            ...types.map(({ id, name }) => ({ value: String(id), label: name })),
            { value: "none", label: "No type yet" },
          ]}
          onChange={(type) => change({ type })}
        />
      )}
      <RangePicker range={filters.range} onChange={change} />
    </>
  );
}

/** A filter that arrived through a link. It has no menu of its own, only a way to remove it. */
export function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className={styles.chip}>
      {label}
      <Tooltip content="Remove this filter">
        <button type="button" onClick={onRemove} aria-label={`Remove the filter ${label}`}>
          <X size={13} strokeWidth={2.25} aria-hidden />
        </button>
      </Tooltip>
    </span>
  );
}
