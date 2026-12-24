import { type RefObject, useRef } from "react";
import { useKeys } from "./keys.ts";

/** J and K move through the rows of a list. The row in focus is the one Enter opens. */
export function useRowKeys<T extends HTMLElement>(): RefObject<T | null> {
  const list = useRef<T>(null);
  const move = (by: 1 | -1) => () => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const next = at === -1 ? 0 : Math.max(0, Math.min(rows.length - 1, at + by));
    rows[next]?.focus();
  };
  useKeys({ j: move(1), k: move(-1), ArrowDown: move(1), ArrowUp: move(-1) });
  return list;
}
