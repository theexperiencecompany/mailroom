import { Link, useLocation } from "react-router";
import type { Workspace } from "../../../shared/api.ts";
import { day, time } from "../lib/format.ts";
import { connectionHealth } from "./health.ts";
import styles from "./notices.module.css";

/** Things that make the numbers below out of date. They stay until they are dealt with. */
export function Notices({ workspace, offline }: { workspace: Workspace; offline: boolean }) {
  const { pathname } = useLocation();
  const refused = pathname.startsWith("/providers")
    ? []
    : workspace.connections.filter(
        (connection) => connectionHealth(connection).health === "broken",
      );
  if (!offline && refused.length === 0) return null;
  return (
    <div className={styles.notices} role="status">
      {offline && (
        <p>
          <strong>Mailroom's server stopped.</strong> This page shows what was already loaded. Start
          it again to carry on.
        </p>
      )}
      {refused.map(({ id, label, lastSync }) => (
        <p key={id}>
          <strong>{label} refused its key.</strong>{" "}
          {lastSync === null
            ? "Nothing has been read from it yet."
            : `Nothing new since ${day(lastSync)}, ${time(lastSync)}.`}{" "}
          <Link to={`/providers/${id}/key`}>Replace the key</Link>
        </p>
      ))}
    </div>
  );
}
