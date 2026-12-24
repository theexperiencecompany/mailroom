import { useOutletContext } from "react-router";
import type { Connection, Workspace } from "../../../shared/api.ts";

export function useConnections(): {
  workspace: Workspace;
  connection: (id: string) => Connection | undefined;
} {
  const workspace = useOutletContext<Workspace>();
  return {
    workspace,
    connection: (id) => workspace.connections.find((candidate) => candidate.id === id),
  };
}
