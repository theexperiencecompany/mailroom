import { useEffect, useRef } from "react";

type Handler = (event: KeyboardEvent) => void;

const SEQUENCE_GAP = 900;

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

/**
 * Page shortcuts. A key is a single character or name ("/", "j", "Escape") or two characters
 * pressed in a row ("g e"). They stay out of the way while typing or while a menu is open.
 */
export function useKeys(handlers: Record<string, Handler>): void {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    let first: { key: string; at: number } | null = null;
    const listen = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (typing(event.target) || document.querySelector("[data-overlay]")) return;
      const sequence =
        first && event.timeStamp - first.at < SEQUENCE_GAP ? `${first.key} ${event.key}` : null;
      first = { key: event.key, at: event.timeStamp };
      const handler = (sequence && latest.current[sequence]) || latest.current[event.key];
      if (!handler) return;
      event.preventDefault();
      if (sequence) first = null;
      handler(event);
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
}
