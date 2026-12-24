import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useKeys } from "../lib/keys.ts";
import { Kbd } from "./kbd.tsx";
import styles from "./search-field.module.css";

const TYPING_PAUSE = 180;

/** Search as you type. The address bar follows once you pause. Press / to get here. */
export function SearchField({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => latest.current(text), TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [text, value]);
  useKeys({ "/": () => input.current?.select() });

  return (
    <div className={styles.field}>
      <Search size={15} aria-hidden />
      <input
        ref={input}
        type="search"
        value={text}
        placeholder={placeholder}
        aria-label={placeholder}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          if (text) setText("");
          else event.currentTarget.blur();
        }}
      />
      {text ? (
        <button type="button" aria-label="Clear the search" onClick={() => setText("")}>
          <X size={14} aria-hidden />
        </button>
      ) : (
        <Kbd keys="/" />
      )}
    </div>
  );
}
