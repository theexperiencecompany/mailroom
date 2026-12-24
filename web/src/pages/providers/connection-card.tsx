import { Check, RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router";
import type { Connection, StreamName, StreamState } from "../../../../shared/api.ts";
import { useSend } from "../../lib/api.ts";
import { ago, day, plural, sentence } from "../../lib/format.ts";
import { connectionHealth } from "../../shell/health.ts";
import { Button, ButtonLink } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { Confirm } from "../../ui/confirm.tsx";
import { ProviderMark } from "../../ui/provider-mark.tsx";
import { QuotaMeter } from "../../ui/quota-meter.tsx";
import { NotReported, Time } from "../../ui/tooltip.tsx";
import styles from "./connection-card.module.css";

/** What is read from a provider, how fresh it is, and what stands in the way. */
export function ConnectionCard({ connection }: { connection: Connection }) {
  const { id, label, provider, syncing, lastSync, messageCount, oldestMessage, quotas } =
    connection;
  const sync = useSend("POST", `/connections/${id}/sync`);
  const disconnect = useSend("DELETE", `/connections/${id}`);
  const refused = connectionHealth(connection).health === "broken";
  const { hash } = useLocation();
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hash === `#${id}`) card.current?.scrollIntoView({ block: "center" });
  }, [hash, id]);

  return (
    <div ref={card} id={id}>
      <Card>
        <header className={styles.header}>
          <ProviderMark provider={provider} size={40} />
          <div>
            <h2>{label}</h2>
            <p className={styles.fresh}>
              {syncing ? (
                <span aria-live="polite">Syncing, {plural(messageCount, "email")} so far</span>
              ) : lastSync ? (
                <Time at={lastSync}>Synced {ago(lastSync)}</Time>
              ) : (
                "Not synced yet"
              )}
            </p>
          </div>
          <div className={styles.actions}>
            <Button busy={syncing || sync.isPending} onClick={() => sync.mutate()}>
              <RefreshCw size={14} className={syncing ? styles.spin : undefined} aria-hidden />
              Sync now
            </Button>
            <ButtonLink to={`/providers/${id}/key`} look={refused ? "solid" : "soft"}>
              Replace key
            </ButtonLink>
            <Confirm
              trigger={<Button look="ghost">Disconnect</Button>}
              title={`Disconnect ${label}?`}
              action="Disconnect and delete"
              onConfirm={() => disconnect.mutate()}
            >
              This deletes its key and the {plural(messageCount, "email")} kept on this computer.{" "}
              {provider.name} only keeps {provider.capabilities.historyDays} days, so older mail
              cannot be read again.
            </Confirm>
          </div>
        </header>

        <div className={styles.columns}>
          <ul className={styles.streams}>
            {connection.streams.map((stream) => (
              <Stream key={stream.name} stream={stream} />
            ))}
          </ul>
          <dl className={styles.facts}>
            <div>
              <dt>Kept here</dt>
              <dd>
                <Link to={`/emails?connection=${id}&range=365d`}>
                  {plural(messageCount, "email")}
                </Link>
              </dd>
            </div>
            {oldestMessage !== null && (
              <div>
                <dt>Going back to</dt>
                <dd>
                  <Time at={oldestMessage}>{day(oldestMessage)}</Time>
                </dd>
              </div>
            )}
            {quotas.map((quota) => (
              <div key={quota.period}>
                <dt>{quota.period === "day" ? "Used today" : "Used this month"}</dt>
                <dd>
                  <QuotaMeter quota={quota} />
                </dd>
              </div>
            ))}
            {provider.capabilities.quota !== true && (
              <div>
                <dt>Sending limit</dt>
                <dd>
                  <NotReported reason={provider.capabilities.quota} />
                </dd>
              </div>
            )}
            {(["opens", "clicks"] as const).map((name) => {
              const support = provider.capabilities[name];
              return (
                support !== true && (
                  <div key={name}>
                    <dt>{name === "opens" ? "Opens" : "Clicks"}</dt>
                    <dd>
                      <NotReported reason={support} />
                    </dd>
                  </div>
                )
              );
            })}
            <div>
              <dt>Added</dt>
              <dd>
                <Time at={connection.createdAt}>{day(connection.createdAt)}</Time>
              </dd>
            </div>
          </dl>
        </div>
      </Card>
    </div>
  );
}

const STREAMS: Record<StreamName, string> = {
  messages: "Emails and what happened to them",
  bounces: "Why emails bounced",
  domains: "Domains and DNS records",
  suppressions: "Suppressed addresses",
  quota: "Sending limit",
  complaints: "Spam reports by day",
};

function Stream({ stream }: { stream: StreamState }) {
  const { name, error, lastOk, unfinished, warnings } = stream;
  return (
    <li className={styles.stream} data-failed={error ? "" : undefined}>
      <span className={styles.mark}>
        {error ? (
          <TriangleAlert size={14} aria-label="Failed" />
        ) : (
          <Check size={14} strokeWidth={2.25} aria-label="Read" />
        )}
      </span>
      <div>
        {STREAMS[name]}
        {error && (
          <p className={styles.problem}>
            {sentence(error.message)}
            {error.kind === "unauthorized" && " Syncing is paused until you replace the key."}
            {lastOk !== null && ` What was read ${ago(lastOk)} is still shown.`}
          </p>
        )}
        {!error && unfinished && <p className={styles.note}>Still reading older emails.</p>}
        {warnings.map((warning) => (
          <p key={warning} className={styles.problem}>
            {sentence(warning)}
          </p>
        ))}
      </div>
      <span className={styles.age}>
        {!error && lastOk !== null && <Time at={lastOk}>{ago(lastOk)}</Time>}
        {!error && lastOk === null && "Waiting"}
      </span>
    </li>
  );
}
