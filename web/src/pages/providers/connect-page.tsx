import { ArrowUpRight, Eye, EyeOff, Lock } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { useNavigate, useParams } from "react-router";
import type { CredentialField, ProviderInfo } from "../../../../shared/api.ts";
import { useSend } from "../../lib/api.ts";
import { sentence } from "../../lib/format.ts";
import { useConnections } from "../../shell/use-connected.ts";
import button from "../../ui/button.module.css";
import { Button, ButtonLink } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { CopyButton } from "../../ui/copy.tsx";
import { PageHero } from "../../ui/page-hero.tsx";
import { ProviderMark } from "../../ui/provider-mark.tsx";
import { Empty } from "../../ui/states.tsx";
import { Tooltip } from "../../ui/tooltip.tsx";
import styles from "./connect-page.module.css";

/** Connect a new provider. */
export function ConnectPage() {
  const { provider: id } = useParams();
  const { workspace } = useConnections();
  const provider = workspace.providers.find((candidate) => candidate.id === id);
  if (!provider) return <Unknown />;
  return <CredentialsForm key={provider.id} provider={provider} connectionId={null} />;
}

/** Give an existing connection a new key. */
export function ReplaceKeyPage() {
  const { connection: id = "" } = useParams();
  const { connection } = useConnections();
  const found = connection(id);
  if (!found) return <Unknown />;
  return <CredentialsForm key={id} provider={found.provider} connectionId={id} />;
}

function Unknown() {
  return (
    <Empty title="No such provider" action={<ButtonLink to="/providers">See providers</ButtonLink>}>
      The link points to a provider Mailroom does not have.
    </Empty>
  );
}

function CredentialsForm({
  provider,
  connectionId,
}: {
  provider: ProviderInfo;
  connectionId: string | null;
}) {
  const navigate = useNavigate();
  const [values, setValues] = useState<Record<string, string>>({});
  const create = useSend<object, { id: string }>("POST", "/connections");
  const replace = useSend<object, { id: string }>(
    "PUT",
    `/connections/${connectionId}/credentials`,
  );
  const send = connectionId ? replace : create;
  const { connect, name } = provider;
  const missing = connect.fields.some((field) => !values[field.name]?.trim());

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = connectionId ? values : { provider: provider.id, credentials: values };
    send.mutate(body, {
      onSuccess: () => {
        setValues({});
        navigate("/providers");
      },
    });
  };

  return (
    <div className={styles.page}>
      <PageHero
        title={connectionId ? `Replace the ${name} key` : `Connect ${name}`}
        tile={<ProviderMark provider={provider} size={80} />}
        back={{ to: "/providers", label: "Providers" }}
      />

      <div className={styles.columns}>
        <form onSubmit={submit}>
          {connect.fields.map((field, index) => (
            <Field
              key={field.name}
              field={field}
              autoFocus={index === 0}
              value={values[field.name] ?? ""}
              onChange={(value) => {
                send.reset();
                setValues((current) => ({ ...current, [field.name]: value }));
              }}
            />
          ))}
          {send.error && (
            <p className={styles.error} role="alert">
              <strong>
                {send.error.kind === "unauthorized"
                  ? `${name} refused this.`
                  : "This did not work."}
              </strong>{" "}
              {sentence(send.error.message)}{" "}
              {send.error.kind === "unauthorized" && "Check that you copied all of it."}
            </p>
          )}
          <Button type="submit" look="solid" disabled={missing} busy={send.isPending}>
            {send.isPending ? `Checking with ${name}` : connectionId ? "Replace key" : "Connect"}
          </Button>
          <p className={styles.promise}>
            <Lock size={14} aria-hidden />
            <span>
              {connect.promise} The key is encrypted on this computer and is never shown again.
            </span>
          </p>
        </form>

        <Card className={styles.guide}>
          <h2>Where to find it</h2>
          <ol className={styles.steps}>
            {connect.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <a
            href={connect.keysUrl}
            target="_blank"
            rel="noreferrer"
            className={`${button.button} ${button.soft}`}
          >
            Open {name}
            <ArrowUpRight size={14} aria-hidden />
          </a>
          {connect.snippet && (
            <div className={styles.snippet}>
              <div>
                {connect.snippet.label}
                <CopyButton text={connect.snippet.code} label="Copy" />
              </div>
              <pre>{connect.snippet.code}</pre>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function Field({
  field,
  value,
  autoFocus,
  onChange,
}: {
  field: CredentialField;
  value: string;
  autoFocus: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [shown, setShown] = useState(!field.secret);
  const [left, setLeft] = useState(false);
  const wrong =
    left && value.trim() !== "" && field.pattern && !new RegExp(field.pattern).test(value.trim());
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{field.label}</label>
      <span className={styles.input} data-wrong={wrong || undefined}>
        <input
          id={id}
          name={field.name}
          type={shown ? "text" : "password"}
          value={value}
          placeholder={field.placeholder}
          // biome-ignore lint/a11y/noAutofocus: the page exists to fill in this one field
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          data-1p-ignore
          data-bwignore
          aria-invalid={Boolean(wrong)}
          aria-describedby={wrong ? `${id}-hint` : undefined}
          onBlur={() => setLeft(true)}
          onChange={(event) => onChange(event.target.value)}
        />
        {field.secret && (
          <Tooltip content={shown ? "Hide" : "Show"}>
            <button
              type="button"
              aria-label={shown ? "Hide" : "Show"}
              onClick={() => setShown((current) => !current)}
            >
              {shown ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
            </button>
          </Tooltip>
        )}
      </span>
      {wrong && (
        <p id={`${id}-hint`} className={styles.hint}>
          {field.patternHint}.
        </p>
      )}
    </div>
  );
}
