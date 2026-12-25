import { type ReactNode, useId } from "react";
import styles from "./field.module.css";

/** Something to type in, named above it. With rows it takes more than one line. */
export function TextField({
  label,
  value,
  onChange,
  rows,
  placeholder,
  maxLength,
  type = "text",
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  maxLength?: number;
  type?: "text" | "url" | "number";
  hint?: ReactNode;
}) {
  const id = useId();
  const shared = {
    id,
    value,
    placeholder,
    maxLength,
    className: styles.input,
    "aria-describedby": hint ? `${id}-hint` : undefined,
  };
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      {rows ? (
        <textarea {...shared} rows={rows} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input
          {...shared}
          type={type}
          min={type === "number" ? 1 : undefined}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {hint && (
        <p className={styles.hint} id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}
