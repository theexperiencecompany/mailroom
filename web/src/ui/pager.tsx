import { useFilters } from "../lib/filters.ts";
import { count } from "../lib/format.ts";
import { useKeys } from "../lib/keys.ts";
import { Button } from "./button.tsx";
import styles from "./pager.module.css";

/** Which rows are showing, and the way to the rest. [ and ] turn the page. */
export function Pager({
  page,
  pages,
  total,
  pageSize,
}: {
  page: number;
  pages: number;
  total: number;
  pageSize: number;
}) {
  const { change } = useFilters();
  const go = (to: number) => {
    if (to < 1 || to > pages) return;
    change({ page: to === 1 ? null : String(to) });
    window.scrollTo({ top: 0 });
  };
  useKeys({ "[": () => go(page - 1), "]": () => go(page + 1) });
  const first = (page - 1) * pageSize + 1;
  return (
    <footer className={styles.pager}>
      <span>
        {count(first)} to {count(Math.min(total, first + pageSize - 1))} of {count(total)}
      </span>
      {pages > 1 && (
        <span className={styles.buttons}>
          <Button disabled={page === 1} onClick={() => go(page - 1)}>
            Newer
          </Button>
          <Button disabled={page === pages} onClick={() => go(page + 1)}>
            Older
          </Button>
        </span>
      )}
    </footer>
  );
}
