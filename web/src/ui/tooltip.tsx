import { Tooltip as Base } from "@base-ui/react/tooltip";
import { type ReactElement, type ReactNode, useCallback, useState } from "react";
import { exact } from "../lib/format.ts";
import overlay from "./overlay.module.css";
import styles from "./tooltip.module.css";

/** Extra words on hover and on keyboard focus. */
export function Tooltip({
  content,
  children,
  side = "top",
}: {
  content: ReactNode;
  children: ReactElement<Record<string, unknown>>;
  side?: "top" | "right" | "bottom" | "left";
}) {
  return (
    <Base.Root>
      <Base.Trigger render={children} />
      <Base.Portal>
        <Base.Positioner side={side} sideOffset={6} className={overlay.positioner}>
          <Base.Popup className={overlay.tooltip}>{content}</Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}

export const TooltipProvider = Base.Provider;

/** Text cut short with an ellipsis. Shows all of itself on hover, but only when it was cut. */
export function Truncated({ text, className = "" }: { text: string; className?: string }) {
  const [cut, setCut] = useState(false);
  const measure = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const check = () => setCut(element.scrollWidth > element.clientWidth);
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const content = (
    <span ref={measure} className={`${styles.truncated} ${className}`}>
      {text}
    </span>
  );
  return cut ? <Tooltip content={text}>{content}</Tooltip> : content;
}

/** A moment, written however suits the place, with the exact local and UTC time on hover. */
export function Time({
  at,
  children,
  className,
}: {
  at: number;
  children: ReactNode;
  className?: string;
}) {
  const { local, utc } = exact(at);
  return (
    <Tooltip
      content={
        <span className={styles.times}>
          <span className={styles.zone}>Local</span>
          <span>{local}</span>
          <span className={styles.zone}>UTC</span>
          <span>{utc}</span>
        </span>
      }
    >
      <time dateTime={new Date(at).toISOString()} className={className}>
        {children}
      </time>
    </Tooltip>
  );
}

/** Stands where a number would be when the provider cannot give one, and says why on hover. */
export function NotReported({ reason }: { reason: string }) {
  return (
    <Tooltip content={reason}>
      <span className={styles.notReported}>Not reported</span>
    </Tooltip>
  );
}
