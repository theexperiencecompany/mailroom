import { Dialog } from "@base-ui/react/dialog";
import { Copy, type LucideIcon, Mail, Moon, Plug, RefreshCw, Search, Sun } from "lucide-react";
import { type KeyboardEvent, useDeferredValue, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { MessagePage, Workspace } from "../../../shared/api.ts";
import { STATUS_FILTERS } from "../../../shared/filters.ts";
import { queryClient, useApi, useSend } from "../lib/api.ts";
import { useFilters } from "../lib/filters.ts";
import { day } from "../lib/format.ts";
import { DEMO } from "../lib/mode.ts";
import { setTheme } from "../lib/theme.ts";
import { Kbd } from "../ui/kbd.tsx";
import overlay from "../ui/overlay.module.css";
import { STATUS, STATUS_FILTER } from "../ui/status.tsx";
import type { Tone } from "../ui/tile.tsx";
import styles from "./command-menu.module.css";
import { pagesOf } from "./pages.ts";

interface Command {
  id: string;
  label: string;
  /** Quieter words after the label. */
  detail?: string;
  note?: string;
  icon: LucideIcon;
  tone?: Tone;
  keys?: string;
  run: () => void;
}

export function CommandMenu({
  open,
  onOpenChange,
  workspace,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspace: Workspace | undefined;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={overlay.backdrop} />
        <Dialog.Popup
          className={`${overlay.dialog} ${styles.menu}`}
          aria-label="Command menu"
          data-overlay
        >
          <Commands workspace={workspace} close={() => onOpenChange(false)} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Commands({ workspace, close }: { workspace: Workspace | undefined; close: () => void }) {
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const groups = useCommands(text.trim(), workspace);
  const commands = groups.flatMap((group) => group.commands);
  const index = Math.min(active, commands.length - 1);

  useEffect(() => {
    list.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    close();
    command.run();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      setActive((index + move + commands.length) % commands.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(commands[index]);
    }
  };

  return (
    <>
      <div className={styles.field}>
        <Search size={16} aria-hidden />
        <input
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Find an email, a page or an action"
          aria-label="Find an email, a page or an action"
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={commands[index] && `${id}-${index}`}
          spellCheck={false}
          autoComplete="off"
        />
        <Kbd keys="Esc" />
      </div>
      <div className={styles.list} id={id} role="listbox" aria-label="Results" ref={list}>
        {commands.length === 0 && <p className={styles.none}>Nothing matches “{text}”.</p>}
        {groups.map(
          (group) =>
            group.commands.length > 0 && (
              // biome-ignore lint/a11y/useSemanticElements: a listbox groups its options with role=group
              <div key={group.name} role="group" aria-label={group.name}>
                <div className={styles.heading}>{group.name}</div>
                {group.commands.map((command) => {
                  const position = commands.indexOf(command);
                  const Icon = command.icon;
                  return (
                    // biome-ignore lint/a11y/useKeyWithClickEvents: the input handles every key
                    <div
                      key={command.id}
                      id={`${id}-${position}`}
                      role="option"
                      aria-selected={position === index}
                      tabIndex={-1}
                      data-index={position}
                      className={overlay.item}
                      data-highlighted={position === index ? "" : undefined}
                      onPointerMove={() => setActive(position)}
                      onClick={() => run(command)}
                    >
                      <Icon
                        size={16}
                        strokeWidth={1.75}
                        className={styles.icon}
                        data-tone={command.tone}
                        aria-hidden
                      />
                      <span className={overlay.itemText}>
                        {command.label}
                        {command.detail && <span className={styles.detail}>{command.detail}</span>}
                      </span>
                      {command.note && <span className={overlay.itemNote}>{command.note}</span>}
                      {command.keys && <Kbd keys={command.keys} />}
                    </div>
                  );
                })}
              </div>
            ),
        )}
      </div>
    </>
  );
}

const SHOWN_EMAILS = 6;

function useCommands(
  text: string,
  workspace: Workspace | undefined,
): { name: string; commands: Command[] }[] {
  const navigate = useNavigate();
  const { linkTo } = useFilters();
  const sync = useSend<string>("POST", (id) => `/connections/${id}/sync`);
  const query = useDeferredValue(text);
  const search = new URLSearchParams({ q: query, range: "365d" });
  const emails = useApi<MessagePage>(`/messages?${search}`, { enabled: query.length > 1 });
  const found = query.length > 1 && !emails.isPlaceholderData ? emails.data : undefined;

  const matches = ({ label }: Command) => label.toLowerCase().includes(text.toLowerCase());
  const pages: Command[] = pagesOf(workspace).map(({ path, label, icon, key }) => ({
    id: path,
    label,
    icon,
    keys: `G ${key.toUpperCase()}`,
    run: () => navigate(linkTo(path)),
  }));
  const lists: Command[] = STATUS_FILTERS.map((status) => ({
    id: `status-${status}`,
    label: `Emails: ${STATUS_FILTER[status].label.toLowerCase()}`,
    icon: Mail,
    tone: STATUS_FILTER[status].tone,
    run: () => navigate(linkTo("/emails", { status })),
  }));
  const actions: Command[] = [
    ...(workspace?.connections ?? []).map((connection) => ({
      id: `sync-${connection.id}`,
      label: `Sync ${connection.label} now`,
      icon: RefreshCw,
      run: () => sync.mutate(connection.id),
    })),
    {
      id: "copy",
      label: "Copy a link to this view",
      icon: Copy,
      run: () => navigator.clipboard.writeText(window.location.href),
    },
    { id: "light", label: "Use the light theme", icon: Sun, run: () => setTheme("light") },
    { id: "dark", label: "Use the dark theme", icon: Moon, run: () => setTheme("dark") },
    {
      id: "connect",
      label: "Connect a provider",
      icon: Plug,
      run: () => navigate("/providers"),
    },
    {
      id: "demo",
      label: DEMO ? "Leave the demo" : "Open the demo",
      icon: Mail,
      run: () => {
        queryClient.clear();
        window.location.assign(DEMO ? "/" : "/demo/");
      },
    },
  ];
  return [
    {
      name: "Emails",
      commands: (found?.rows ?? []).slice(0, SHOWN_EMAILS).map((row) => ({
        id: `email-${row.id}`,
        label: row.recipient,
        detail: row.subject,
        note: day(row.sentAt),
        icon: STATUS[row.status].icon,
        tone: STATUS[row.status].tone,
        run: () => navigate(`/emails/${row.id}`),
      })),
    },
    { name: "Go to", commands: pages.filter(matches) },
    { name: "Lists", commands: text ? lists.filter(matches) : [] },
    { name: "Actions", commands: actions.filter(matches) },
  ];
}
