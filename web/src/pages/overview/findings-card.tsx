import { Flag, FlaskConical, Gauge, type LucideIcon, Undo2 } from "lucide-react";
import { useFilters } from "../../lib/filters.ts";
import { ButtonLink } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { Tile, type Tone } from "../../ui/tile.tsx";
import type { Finding } from "./findings.ts";
import styles from "./findings-card.module.css";

const LOOK: Record<Finding["about"], { icon: LucideIcon; tone: Tone }> = {
  test: { icon: FlaskConical, tone: "amber" },
  domain: { icon: Undo2, tone: "red" },
  spam: { icon: Flag, tone: "amber" },
  limit: { icon: Gauge, tone: "amber" },
};

/** What needs attention, each with the one thing to do about it. */
export function FindingsCard({ findings }: { findings: Finding[] }) {
  const { linkTo } = useFilters();
  if (findings.length === 0) return null;
  return (
    <Card>
      <ul className={styles.findings}>
        {findings.map(({ about, title, text, action }) => (
          <li key={title}>
            <Tile {...LOOK[about]} />
            <div>
              <h2>{title}</h2>
              <p>{text}</p>
            </div>
            {action && (
              <ButtonLink to={linkTo(action.path ?? "/", action.changes)}>
                {action.label}
              </ButtonLink>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
