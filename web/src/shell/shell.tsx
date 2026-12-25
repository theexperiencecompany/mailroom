import { useEffect, useState } from "react";
import { Outlet, ScrollRestoration, useNavigate } from "react-router";
import type { Workspace } from "../../../shared/api.ts";
import { useFreshData, useWorkspace } from "../lib/api.ts";
import { useFilters } from "../lib/filters.ts";
import { useKeys } from "../lib/keys.ts";
import { DEMO } from "../lib/mode.ts";
import { Failure } from "../ui/states.tsx";
import { CommandMenu } from "./command-menu.tsx";
import { Notices } from "./notices.tsx";
import { pagesOf } from "./pages.ts";
import { Rail } from "./rail.tsx";
import styles from "./shell.module.css";
import { Shortcuts } from "./shortcuts.tsx";

/** The frame around every page. Pages get the workspace from the outlet. */
export function Shell() {
  const navigate = useNavigate();
  const { linkTo } = useFilters();
  const { data: workspace, error, refetch } = useWorkspace();
  const [menu, setMenu] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  useFreshData(workspace);

  useKeys({
    "?": () => setShortcuts(true),
    ...Object.fromEntries(
      pagesOf(workspace).map(({ path, key }) => [`g ${key}`, () => navigate(linkTo(path))]),
    ),
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setShortcuts(false);
      setMenu((open) => !open);
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  return (
    <div className={styles.shell}>
      <Rail
        workspace={workspace}
        openMenu={() => setMenu(true)}
        openShortcuts={() => setShortcuts(true)}
      />
      <div className={styles.main}>
        {DEMO && (
          <p className={styles.demo}>
            <strong>Demo data.</strong> Every name, address and number here is invented.{" "}
            <a href="/">Leave the demo</a>
          </p>
        )}
        <main className={styles.page}>
          {workspace && <Notices workspace={workspace} offline={error !== null} />}
          {workspace && <Outlet context={workspace satisfies Workspace} />}
          {!workspace && error && <Failure error={error} retry={refetch} />}
        </main>
      </div>
      <CommandMenu open={menu} onOpenChange={setMenu} workspace={workspace} />
      <Shortcuts open={shortcuts} onOpenChange={setShortcuts} workspace={workspace} />
      <ScrollRestoration />
    </div>
  );
}
