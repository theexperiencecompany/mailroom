import { createContext, useContext, useMemo } from "react";
import { useSearchParams } from "react-router";
import { type Filters, parseFilters } from "../../../shared/filters.ts";

type Changes = Record<string, string | null>;

/** The same address with some parameters changed. Changing a filter goes back to page one. */
function withParams(current: URLSearchParams, changes: Changes): URLSearchParams {
  const next = new URLSearchParams(current);
  if (!("page" in changes)) next.delete("page");
  for (const [name, value] of Object.entries(changes)) {
    if (value === null || value === "") next.delete(name);
    else next.set(name, value);
  }
  return next;
}

/** Filters a page about one thing always has, on top of the address bar. */
export const PinnedFilters = createContext<Record<string, string>>({});

/** The filters in the address bar, and the only way to change them. */
export function useFilters(): {
  filters: Filters;
  /** The query string, ready for a link or an API call. */
  search: string;
  change: (changes: Changes, options?: { replace?: boolean }) => void;
  /** A link to another page that keeps the period and provider being looked at. */
  linkTo: (path: string, changes?: Changes) => string;
} {
  const [address, setParams] = useSearchParams();
  const pinned = useContext(PinnedFilters);
  return useMemo(() => {
    const params = new URLSearchParams(address);
    for (const [name, value] of Object.entries(pinned)) params.set(name, value);
    const search = params.size > 0 ? `?${params}` : "";
    return {
      filters: parseFilters(params),
      search,
      change: (changes, options) =>
        setParams((current) => withParams(current, changes), { replace: options?.replace }),
      linkTo: (path, changes = {}) => {
        const kept = new URLSearchParams();
        for (const name of ["range", "from", "to", "connection", "sender", "type", "test"]) {
          const value = params.get(name);
          if (value) kept.set(name, value);
        }
        const next = withParams(kept, changes);
        return next.size > 0 ? `${path}?${next}` : path;
      },
    };
  }, [address, pinned, setParams]);
}
