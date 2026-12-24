import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { useRef } from "react";
import { Button } from "../ui/button.tsx";
import { Kbd } from "../ui/kbd.tsx";
import overlay from "../ui/overlay.module.css";
import { PAGES } from "./pages.ts";
import styles from "./shortcuts.module.css";

const GROUPS: { name: string; keys: [string, string][] }[] = [
  {
    name: "Anywhere",
    keys: [
      ["Search or run an action", "⌘ K"],
      ["Show these shortcuts", "?"],
      ...PAGES.map(({ label, key }): [string, string] => [label, `G ${key.toUpperCase()}`]),
    ],
  },
  {
    name: "In a list",
    keys: [
      ["Search the list", "/"],
      ["Next and previous row", "J K"],
      ["Open the row", "↵"],
      ["Older and newer page", "] ["],
    ],
  },
  {
    name: "Reading an email",
    keys: [
      ["Older and newer email", "J K"],
      ["Back to the list", "Esc"],
    ],
  },
  {
    name: "On the chart",
    keys: [
      ["Move along the days", "← →"],
      ["Open that day's emails", "↵"],
    ],
  },
];

export function Shortcuts({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={overlay.backdrop} />
        <Dialog.Popup
          ref={sheet}
          initialFocus={sheet}
          className={`${overlay.dialog} ${styles.sheet}`}
          data-overlay
        >
          <header className={styles.header}>
            <Dialog.Title>Keyboard shortcuts</Dialog.Title>
            <Dialog.Close
              render={
                <Button look="ghost" square aria-label="Close">
                  <X size={16} aria-hidden />
                </Button>
              }
            />
          </header>
          <div className={styles.groups}>
            {GROUPS.map(({ name, keys }) => (
              <section key={name}>
                <h3 className={styles.name}>{name}</h3>
                <dl>
                  {keys.map(([what, key]) => (
                    <div key={what} className={styles.row}>
                      <dt>{what}</dt>
                      <dd>
                        <Kbd keys={key} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
