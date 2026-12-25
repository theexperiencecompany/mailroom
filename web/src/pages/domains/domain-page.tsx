import { Globe } from "lucide-react";
import { useNavigate, useParams } from "react-router";
import type { DomainPlacement, SendingDomain } from "../../../../shared/api.ts";
import { LIMITS } from "../../../../shared/limits.ts";
import { useApi } from "../../lib/api.ts";
import { useFilters } from "../../lib/filters.ts";
import { capital, day, percent, plural } from "../../lib/format.ts";
import { useKeys } from "../../lib/keys.ts";
import { useConnections } from "../../shell/use-connected.ts";
import { ButtonLink } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { CopyButton } from "../../ui/copy.tsx";
import { PageHero } from "../../ui/page-hero.tsx";
import { ProviderMark } from "../../ui/provider-mark.tsx";
import { RangePicker } from "../../ui/range-picker.tsx";
import { Empty, Failure, Skeleton } from "../../ui/states.tsx";
import { Badge } from "../../ui/status.tsx";
import table from "../../ui/table.module.css";
import { Tile, type Tone } from "../../ui/tile.tsx";
import { Time, Tooltip, Truncated } from "../../ui/tooltip.tsx";
import styles from "./domain-page.module.css";
import { domainHealth, ENOUGH, VERDICT } from "./health.ts";
import { RateScale } from "./rate-scale.tsx";

export function DomainPage() {
  const { name = "" } = useParams();
  const navigate = useNavigate();
  const { filters, change, search, linkTo } = useFilters();
  const { data, error, refetch } = useApi<SendingDomain[]>(`/domains${search}`);
  useKeys({ Escape: () => navigate(linkTo("/domains")) });
  const domain = data?.find((candidate) => candidate.name === name);
  const verdict = domain && VERDICT[domainHealth(domain)];
  return (
    <>
      <PageHero
        title={name}
        tile={<Tile icon={Globe} tone={verdict?.tone ?? "slate"} size="hero" />}
        back={{ to: linkTo("/domains"), label: "Domains" }}
        badge={verdict && <Badge tone={verdict.tone}>{verdict.label}</Badge>}
      >
        {domain && domain.counts.sent > 0 && (
          <ButtonLink to={linkTo("/emails", { sender: name })}>
            See {plural(domain.counts.sent, "email")}
          </ButtonLink>
        )}
        <RangePicker range={filters.range} onChange={change} />
      </PageHero>
      {error && !data && <Failure error={error} retry={refetch} />}
      {!data && !error && (
        <div aria-busy="true">
          <Skeleton width="100%" height={280} radius={22} />
        </div>
      )}
      {data && !domain && (
        <Empty title="This domain is not here" icon={Globe}>
          No connected provider lists {name}, and nothing was sent from it in this period.
        </Empty>
      )}
      {domain && <DomainBody domain={domain} />}
    </>
  );
}

/** Where a rate stands now, when the chosen period says more about the past. */
const lately = ({ counts, recent }: SendingDomain, part: number, whole: number) =>
  recent.sent >= ENOUGH &&
  recent.sent < counts.sent &&
  `The last 7 days are at ${percent(part, whole)}.`;

function DomainBody({ domain }: { domain: SendingDomain }) {
  const { counts, recent, placements } = domain;
  const realSent = counts.sent - counts.testSent;
  const realBounced = counts.bounced - counts.testBounced;
  return (
    <div className={styles.cards}>
      <div className={styles.scales}>
        <RateScale
          label="Bounced"
          part={counts.bounced}
          whole={counts.sent}
          limits={LIMITS.bounced}
          note={[
            lately(domain, recent.bounced, recent.sent),
            counts.testBounced > 0 &&
              `Without test mail, this period is at ${percent(realBounced, realSent)}.`,
          ]
            .filter(Boolean)
            .join(" ")}
        />
        <RateScale
          label="Marked as spam"
          part={counts.complained}
          whole={counts.delivered}
          limits={LIMITS.complained}
          note={[
            lately(domain, recent.complained, recent.delivered),
            "Gmail does not report these, so the real rate can be higher.",
          ]
            .filter(Boolean)
            .join(" ")}
        />
      </div>
      {placements.length === 0 && (
        <p className={styles.note}>
          Mail was sent from this domain, but no connected provider lists its setup.
        </p>
      )}
      {placements.map((placement) => (
        <Placement key={placement.connectionId} placement={placement} domain={domain.name} />
      ))}
    </div>
  );
}

const SETUP_TONE: Record<DomainPlacement["status"], Tone> = {
  verified: "green",
  pending: "amber",
  failed: "red",
};
const TRACKING = { true: "On", false: "Off", null: "Not reported" } as const;

function Placement({ placement, domain }: { placement: DomainPlacement; domain: string }) {
  const { connection } = useConnections();
  const at = connection(placement.connectionId);
  if (!at) return null;
  const { capabilities } = at.provider;
  const facts = [
    placement.region && ["Region", placement.region],
    capabilities.opens === true && ["Open tracking", TRACKING[`${placement.tracksOpens}`]],
    capabilities.clicks === true && ["Click tracking", TRACKING[`${placement.tracksClicks}`]],
  ].filter((fact): fact is [string, string] => Boolean(fact));
  return (
    <Card className={styles.placement}>
      <header>
        <ProviderMark provider={at.provider} size={32} />
        <h2>{at.label}</h2>
        <Badge tone={SETUP_TONE[placement.status]}>{capital(placement.statusDetail)}</Badge>
        {placement.createdAt && (
          <span className={styles.added}>
            Added{" "}
            <Time at={placement.createdAt}>
              {day(placement.createdAt)}, {new Date(placement.createdAt).getFullYear()}
            </Time>
          </span>
        )}
      </header>
      {facts.length > 0 && (
        <dl className={styles.facts}>
          {facts.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {placement.records.length > 0 && (
        <Records records={placement.records} label={at.label} domain={domain} />
      )}
    </Card>
  );
}

const RECORD_STATUS: Record<string, { label: string; tone: Tone }> = {
  verified: { label: "Found", tone: "green" },
  pending: { label: "Waiting", tone: "amber" },
  failed: { label: "Not found", tone: "red" },
};

function Records({
  records,
  label,
  domain,
}: {
  records: DomainPlacement["records"];
  label: string;
  domain: string;
}) {
  return (
    <div className={table.scroll}>
      <table className={`${table.table} ${styles.records}`}>
        <caption className="visually-hidden">
          DNS records for {domain} at {label}
        </caption>
        <thead>
          <tr>
            <th scope="col">For</th>
            <th scope="col">Type</th>
            <th scope="col">Name</th>
            <th scope="col">Value</th>
            <th scope="col">DNS</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => {
            const found = RECORD_STATUS[record.status];
            return (
              <tr key={`${record.type} ${record.name} ${record.value}`}>
                <td>{record.purpose}</td>
                <td className={styles.type}>{record.type}</td>
                <td>
                  <Code text={record.name} label="Copy the name" />
                </td>
                <td>
                  <Code text={record.value} label="Copy the value" />
                </td>
                <td>
                  {found ? (
                    <Badge tone={found.tone}>{found.label}</Badge>
                  ) : (
                    <Tooltip content={`${label} does not say whether this record was found`}>
                      <span className={table.quiet}>Not reported</span>
                    </Tooltip>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Code({ text, label }: { text: string; label: string }) {
  return (
    <span className={styles.code}>
      <Truncated text={text} />
      <CopyButton text={text} label={label} />
    </span>
  );
}
