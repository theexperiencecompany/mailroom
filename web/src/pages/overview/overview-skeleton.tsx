import { Card } from "../../ui/card.tsx";
import { Figure } from "../../ui/figure.tsx";
import { Skeleton } from "../../ui/states.tsx";
import styles from "./overview-page.module.css";
import rate from "./rate-card.module.css";
import volume from "./volume-card.module.css";

const Blank = ({ label }: { label: string }) => (
  <Figure label={label} value={<Skeleton width={112} height={26} />} />
);

/** The page's own shape, so nothing moves when the numbers land. */
export function OverviewSkeleton() {
  return (
    <div className={styles.cards} aria-busy="true">
      <span className="visually-hidden">Loading</span>
      <Card>
        <div className={volume.head}>
          <div className={volume.figures}>
            <Blank label="Emails sent" />
            <Blank label="Delivered" />
          </div>
        </div>
        <div style={{ height: 429 }} />
      </Card>
      <div className={styles.rates}>
        {["Bounce rate", "Spam rate"].map((label) => (
          <Card key={label}>
            <div className={rate.head}>
              <Blank label={label} />
            </div>
            <div style={{ height: 296 }} />
          </Card>
        ))}
      </div>
    </div>
  );
}
