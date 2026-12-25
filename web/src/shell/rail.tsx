import { Keyboard, Monitor, Moon, Search, Sun } from "lucide-react";
import { Link, NavLink } from "react-router";
import type { Workspace } from "../../../shared/api.ts";
import { useFilters } from "../lib/filters.ts";
import { setTheme, THEMES, useTheme } from "../lib/theme.ts";
import { Button } from "../ui/button.tsx";
import { Kbd } from "../ui/kbd.tsx";
import { ProviderMark } from "../ui/provider-mark.tsx";
import type { Tone } from "../ui/tile.tsx";
import { Tooltip } from "../ui/tooltip.tsx";
import { connectionHealth, type Health } from "./health.ts";
import { Logo } from "./logo.tsx";
import { pagesOf } from "./pages.ts";
import styles from "./rail.module.css";

const THEME_ICON = { system: Monitor, light: Sun, dark: Moon };
const HEALTH_TONE: Record<Health, Tone> = {
  ok: "green",
  syncing: "blue",
  partial: "amber",
  broken: "red",
  waiting: "slate",
};

export function Rail({
  workspace,
  openMenu,
  openShortcuts,
}: {
  workspace: Workspace | undefined;
  openMenu: () => void;
  openShortcuts: () => void;
}) {
  const { linkTo } = useFilters();
  const theme = useTheme();
  const nextTheme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length] ?? "system";
  const ThemeIcon = THEME_ICON[theme];

  return (
    <aside className={styles.rail}>
      <div className={styles.top}>
        <Logo />
      </div>
      <button type="button" className={styles.search} onClick={openMenu} aria-label="Search">
        <Search size={16} strokeWidth={1.75} aria-hidden />
        <span className={styles.label}>Search</span>
        <Kbd keys="⌘ K" />
      </button>

      <nav className={styles.nav} aria-label="Pages">
        {pagesOf(workspace).map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={linkTo(path)}
            end={path === "/"}
            className={styles.link}
            aria-label={label}
          >
            <Icon size={16} strokeWidth={1.75} aria-hidden />
            <span className={styles.label}>{label}</span>
          </NavLink>
        ))}
      </nav>

      {workspace && workspace.connections.length > 0 && (
        <section className={styles.connections} aria-label="Connected providers">
          {workspace.connections.map((connection) => {
            const { health, note } = connectionHealth(connection);
            return (
              <Tooltip key={connection.id} content={`${connection.label}: ${note}`} side="right">
                <Link
                  to={`/providers#${connection.id}`}
                  className={styles.connection}
                  data-health={health}
                >
                  <ProviderMark provider={connection.provider} />
                  <span className={styles.name}>{connection.label}</span>
                  <span className={styles.state} data-tone={HEALTH_TONE[health]} aria-hidden />
                </Link>
              </Tooltip>
            );
          })}
        </section>
      )}

      <div className={styles.foot}>
        <Tooltip content={`Theme: ${theme}. Switch to ${nextTheme}`}>
          <Button
            look="ghost"
            square
            aria-label={`Theme: ${theme}. Switch to ${nextTheme}`}
            onClick={() => setTheme(nextTheme)}
          >
            <ThemeIcon size={16} strokeWidth={1.75} aria-hidden />
          </Button>
        </Tooltip>
        <Tooltip content="Keyboard shortcuts">
          <Button look="ghost" square aria-label="Keyboard shortcuts" onClick={openShortcuts}>
            <Keyboard size={16} strokeWidth={1.75} aria-hidden />
          </Button>
        </Tooltip>
      </div>
    </aside>
  );
}
