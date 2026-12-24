import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { dayKey, dayStart, PRESETS, type Range, rangeDays } from "../../../shared/range.ts";
import { day } from "../lib/format.ts";
import button from "./button.module.css";
import { Button } from "./button.tsx";
import overlay from "./overlay.module.css";
import styles from "./range-picker.module.css";
import select from "./select.module.css";

export type RangeChange = { range: string | null; from: string | null; to: string | null };

function rangeLabel(range: Range): string {
  if ("preset" in range) {
    return PRESETS.find(({ id }) => id === range.preset)?.label ?? range.preset;
  }
  const from = day(dayStart(range.from));
  return range.from === range.to ? from : `${from} to ${day(dayStart(range.to))}`;
}

export function RangePicker({
  range,
  onChange,
}: {
  range: Range;
  onChange: (change: RangeChange) => void;
}) {
  const [open, setOpen] = useState(false);
  const choose = (change: Partial<RangeChange>) => {
    onChange({ range: null, from: null, to: null, ...change });
    setOpen(false);
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label="Period"
        className={`${button.button} ${button.soft} ${select.trigger}`}
        data-active=""
      >
        <span className={select.value}>{rangeLabel(range)}</span>
        <ChevronDown size={14} className={select.chevron} aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className={overlay.positioner}
          sideOffset={6}
          align="end"
          collisionPadding={12}
          data-overlay
        >
          <Popover.Popup className={`${overlay.menu} ${overlay.panel} ${styles.panel}`}>
            <div className={styles.presets}>
              {PRESETS.map(({ id, label }) => {
                const chosen = "preset" in range && range.preset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`${overlay.item} ${styles.preset}`}
                    data-selected={chosen ? "" : undefined}
                    onClick={() => choose({ range: id })}
                  >
                    <span className={overlay.itemText}>{label}</span>
                    {chosen && <Check size={14} strokeWidth={2.5} aria-label="Chosen" />}
                  </button>
                );
              })}
            </div>
            <Calendar range={range} onChoose={(from, to) => choose({ from, to })} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

const monthName = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: "narrow" });
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });
/** A week starting on a Sunday, only used for its day names. */
const WEEK = Array.from({ length: 7 }, (_, index) => new Date(2026, 1, index + 1));

/** Click the first day, then the last. Both are included. */
function Calendar({
  range,
  onChoose,
}: {
  range: Range;
  onChoose: (from: string, to: string) => void;
}) {
  const today = dayKey(Date.now());
  const current = rangeDays(range, Date.now());
  const [month, setMonth] = useState(() => new Date(`${current.to.slice(0, 7)}-01T00:00`));
  const [first, setFirst] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);

  const [from, to] = first ? [first, hovered ?? first].sort() : [current.from, current.to];
  const shift = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const isLatest = dayKey(month.getTime()).slice(0, 7) >= today.slice(0, 7);

  return (
    <div className={styles.calendar}>
      <div className={styles.month}>
        <Button look="ghost" square aria-label="Previous month" onClick={() => shift(-1)}>
          <ChevronLeft size={16} aria-hidden />
        </Button>
        <span aria-live="polite">{monthName.format(month)}</span>
        <Button
          look="ghost"
          square
          aria-label="Next month"
          disabled={isLatest}
          onClick={() => shift(1)}
        >
          <ChevronRight size={16} aria-hidden />
        </Button>
      </div>
      <div className={styles.grid}>
        {WEEK.map((date) => (
          <span key={date.getDay()} className={styles.weekday} aria-hidden>
            {weekday.format(date)}
          </span>
        ))}
        {Array.from({ length: days }, (_, index) => {
          const date = new Date(month.getFullYear(), month.getMonth(), index + 1);
          const key = dayKey(date.getTime());
          return (
            <button
              key={key}
              type="button"
              className={styles.day}
              style={index === 0 ? { gridColumnStart: date.getDay() + 1 } : undefined}
              disabled={key > today}
              aria-label={fullDate.format(date)}
              data-inside={from !== undefined && to !== undefined && key >= from && key <= to}
              data-edge={key === from || key === to}
              data-start={key === from}
              data-end={key === to}
              onPointerEnter={() => setHovered(key)}
              onFocus={() => setHovered(key)}
              onClick={() => {
                if (!first) return setFirst(key);
                const [start = key, end = key] = [first, key].sort();
                onChoose(start, end);
              }}
            >
              <span>{index + 1}</span>
            </button>
          );
        })}
      </div>
      <p className={styles.hint}>{first ? "Now choose the last day" : "Or choose the first day"}</p>
    </div>
  );
}
