import { useEffect, useRef, useState } from "react";
import {
  type BroadcastView,
  type DraftChange,
  type EmailDraft,
  NO_WORDS,
} from "../../../../shared/broadcasts.ts";
import { type ApiError, useSend } from "../../lib/api.ts";

const PAUSE_IN_TYPING = 600;

/** What the page holds while someone types. A button that is half written is kept here only. */
export interface Words extends Omit<EmailDraft, "button"> {
  buttonLabel: string;
  buttonUrl: string;
}

const toWords = ({ button, ...rest }: EmailDraft): Words => ({
  ...rest,
  buttonLabel: button?.label ?? "",
  buttonUrl: button?.url ?? "",
});
const toSource = ({ buttonLabel, buttonUrl, ...rest }: Words): EmailDraft => ({
  ...rest,
  button:
    buttonLabel.trim() && buttonUrl.trim()
      ? { label: buttonLabel.trim(), url: buttonUrl.trim() }
      : null,
});

export interface Draft {
  name: string;
  subject: string;
  audienceId: string | null;
  perDay: number;
  words: Words;
  change: (next: DraftChange) => void;
  write: (next: Partial<Words>) => void;
  /** Save what is still waiting. Rejects when it could not be saved. */
  settle: () => Promise<void>;
  state: "saved" | "saving" | "unsaved";
  error: ApiError | null;
}

/**
 * A draft that saves itself. Only what was typed here is sent, so what someone else, or an agent,
 * changed in the meantime stays.
 */
export function useDraft(broadcast: BroadcastView): Draft {
  const path = `/broadcasts/${broadcast.id}`;
  const save = useSend<DraftChange, BroadcastView>("PUT", path, path);
  const [mine, setMine] = useState<DraftChange>({});
  const [written, setWritten] = useState<Words | null>(null);
  const [waiting, setWaiting] = useState(false);
  const unsaved = useRef<DraftChange | null>(null);
  const timer = useRef<number>(undefined);
  const line = useRef<Promise<void>>(Promise.resolve());

  const send = async () => {
    const change = unsaved.current;
    if (!change) return;
    unsaved.current = null;
    try {
      await save.mutateAsync(change);
      if (!unsaved.current) setWaiting(false);
    } catch (error) {
      unsaved.current = { ...change, ...(unsaved.current as DraftChange | null) };
      throw error;
    }
  };
  /** One save at a time, so an older one can never land on a newer one. */
  const settle = () => {
    window.clearTimeout(timer.current);
    const next = line.current.catch(() => {}).then(send);
    line.current = next;
    return next;
  };
  const change = (next: DraftChange) => {
    setMine((all) => ({ ...all, ...next }));
    unsaved.current = { ...unsaved.current, ...next };
    setWaiting(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => settle().catch(() => {}), PAUSE_IN_TYPING);
  };

  const latest = useRef(settle);
  latest.current = settle;
  useEffect(() => () => void latest.current().catch(() => {}), []);

  const words = written ?? toWords(broadcast.source ?? NO_WORDS);
  return {
    name: mine.name ?? broadcast.name,
    subject: mine.subject ?? broadcast.subject,
    audienceId: mine.audience_id === undefined ? broadcast.audience_id : mine.audience_id,
    perDay: mine.per_day ?? broadcast.per_day,
    words,
    change,
    write: (next) => {
      const all = { ...words, ...next };
      setWritten(all);
      change({ source: toSource(all) });
    },
    settle,
    state: save.isPending ? "saving" : waiting ? "unsaved" : "saved",
    error: save.error,
  };
}
