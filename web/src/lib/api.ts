import {
  keepPreviousData,
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";
import type { Workspace } from "../../../shared/api.ts";
import { BASE } from "./mode.ts";

export class ApiError extends Error {
  readonly kind: string;

  constructor(kind: string, message: string) {
    super(message);
    this.kind = kind;
  }
}

/** Ask the server something. Pages use the hooks below; steps that follow each other use this. */
export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}/api${path}`, {
      method,
      headers: method === "GET" ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("offline", "Mailroom's server is not running. Start it, then try again.");
  }
  if (response.status === 204 || response.status === 202) return undefined as T;
  const reply = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(reply?.kind ?? "failed", reply?.message ?? "Something went wrong.");
  }
  return reply as T;
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, retry: false, refetchOnWindowFocus: false } },
});

/** Read from the API. When the question changes, the old answer stays until the new one arrives. */
export function useApi<T>(
  path: string,
  options: {
    enabled?: boolean;
    /** Read again whenever the page opens, and this often while it is open (milliseconds). */
    every?: number;
  } = {},
) {
  return useQuery({
    queryKey: [path],
    queryFn: () => request<T>("GET", path),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
    ...(options.every && { staleTime: 0, refetchInterval: options.every }),
  });
}

/** The connected providers, read often while one of them is syncing. */
export function useWorkspace() {
  return useQuery({
    queryKey: ["/workspace"],
    queryFn: () => request<Workspace>("GET", "/workspace"),
    refetchInterval: ({ state }) =>
      state.data?.connections.some(({ syncing }) => syncing) ? 1500 : 15_000,
  });
}

/** Bring every page up to date when a sync brings in something new, without dimming it. */
export function useFreshData(workspace: Workspace | undefined) {
  const client = useQueryClient();
  const version = workspace?.connections
    .map(({ id, lastSync, messageCount }) => `${id}:${lastSync}:${messageCount}`)
    .join();
  useEffect(() => {
    if (version === undefined) return;
    client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "/workspace" });
  }, [client, version]);
}

/** Change something on the server, then read again whatever is on screen, or only one path. */
export function useSend<Body = void, Reply = void>(
  method: "POST" | "PUT" | "DELETE",
  path: string | ((body: Body) => string),
  only?: string,
) {
  const client = useQueryClient();
  return useMutation<Reply, ApiError, Body>({
    mutationFn: (body) =>
      request<Reply>(method, typeof path === "string" ? path : path(body), body ?? undefined),
    onSuccess: () => client.invalidateQueries(only ? { queryKey: [only] } : undefined),
  });
}
