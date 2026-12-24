import {
  Ban,
  CalendarClock,
  Clock,
  Flag,
  type LucideIcon,
  Mail,
  MailOpen,
  MousePointerClick,
  Send,
  Undo2,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import type { StatusFilter } from "../../../shared/filters.ts";
import type { EventType } from "../../../shared/status.ts";
import styles from "./status.module.css";
import { Tile, type Tone } from "./tile.tsx";

export const STATUS: Record<EventType, { label: string; icon: LucideIcon; tone: Tone }> = {
  scheduled: { label: "Scheduled", icon: CalendarClock, tone: "slate" },
  queued: { label: "Queued", icon: Clock, tone: "slate" },
  sent: { label: "Sent", icon: Send, tone: "slate" },
  delayed: { label: "Delayed", icon: Clock, tone: "slate" },
  delivered: { label: "Delivered", icon: Mail, tone: "green" },
  opened: { label: "Opened", icon: MailOpen, tone: "blue" },
  clicked: { label: "Clicked", icon: MousePointerClick, tone: "violet" },
  complained: { label: "Marked as spam", icon: Flag, tone: "amber" },
  bounced: { label: "Bounced", icon: Undo2, tone: "red" },
  suppressed: { label: "Suppressed", icon: Ban, tone: "slate" },
  failed: { label: "Failed", icon: X, tone: "red" },
  cancelled: { label: "Cancelled", icon: Ban, tone: "slate" },
};

export const STATUS_FILTER: Record<StatusFilter, { label: string; tone: Tone }> = {
  delivered: STATUS.delivered,
  opened: STATUS.opened,
  clicked: STATUS.clicked,
  unopened: { label: "Delivered, not opened", tone: "green" },
  complained: STATUS.complained,
  bounced: STATUS.bounced,
  delayed: STATUS.delayed,
  pending: { label: "On its way", tone: "slate" },
  suppressed: STATUS.suppressed,
  failed: STATUS.failed,
};

/** A word tinted with how good or bad it is. */
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={styles.badge} data-tone={tone}>
      {children}
    </span>
  );
}

export function StatusBadge({
  type,
  label = STATUS[type].label,
}: {
  type: EventType;
  label?: string;
}) {
  return <Badge tone={STATUS[type].tone}>{label}</Badge>;
}

export function StatusTile({ type, size }: { type: EventType; size?: "row" | "hero" }) {
  const { icon, tone } = STATUS[type];
  return <Tile icon={icon} tone={tone} size={size} />;
}

export function Dot({ tone, color }: { tone?: Tone; color?: string }) {
  return <span className={styles.dot} data-tone={tone} style={{ background: color }} aria-hidden />;
}
