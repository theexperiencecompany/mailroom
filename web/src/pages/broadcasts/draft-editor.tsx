import { PenLine, Plus } from "lucide-react";
import { useNavigate } from "react-router";
import {
  type Audience,
  type BroadcastView,
  type DeskView,
  LONGEST_NAME,
  NAME_SLOT,
} from "../../../../shared/broadcasts.ts";
import { useApi, useSend } from "../../lib/api.ts";
import { plural, sentence } from "../../lib/format.ts";
import { Button } from "../../ui/button.tsx";
import { Card } from "../../ui/card.tsx";
import { Confirm } from "../../ui/confirm.tsx";
import { TextField } from "../../ui/field.tsx";
import { PageHero } from "../../ui/page-hero.tsx";
import { Select } from "../../ui/select.tsx";
import { Tile } from "../../ui/tile.tsx";
import { AudienceCount, useAudienceCount } from "./audience-count.tsx";
import { AudienceDialog } from "./audience-dialog.tsx";
import styles from "./draft-editor.module.css";
import { Letter } from "./letter.tsx";
import { SendDialog } from "./send-dialog.tsx";
import { type Draft, useDraft } from "./use-draft.ts";
import { daysFor, ruleWords } from "./words.ts";

const STATE = { saved: "Saved", saving: "Saving", unsaved: "Not saved yet" };

/** Where a broadcast is written, with the email itself next to it. */
export function DraftEditor({ broadcast }: { broadcast: BroadcastView }) {
  const navigate = useNavigate();
  const draft = useDraft(broadcast);
  const { data: audiences } = useApi<Audience[]>("/broadcasts/audiences");
  const { data: desk } = useApi<DeskView>("/broadcasts/desk");
  const remove = useSend("DELETE", `/broadcasts/${broadcast.id}`);
  const audience = audiences?.find(({ id }) => id === draft.audienceId);
  const unwritten = [
    ...(draft.subject.trim() ? [] : ["a subject"]),
    ...(draft.words.body.trim() ? [] : ["a message"]),
  ];
  const missing = [...unwritten, ...(audiences && !audience ? ["an audience"] : [])];

  return (
    <>
      <PageHero
        title={draft.name}
        tile={<Tile icon={PenLine} tone="slate" size="hero" />}
        back={{ to: "/broadcasts", label: "Broadcasts" }}
        badge={
          <span className={styles.state} data-wrong={draft.error ? "" : undefined} role="status">
            {draft.error ? sentence(draft.error.message) : STATE[draft.state]}
          </span>
        }
      >
        <Confirm
          trigger={<Button look="ghost">Delete</Button>}
          title={`Delete the draft ${draft.name}?`}
          action="Delete it"
          onConfirm={() => remove.mutate(undefined, { onSuccess: () => navigate("/broadcasts") })}
        >
          Nobody got it, and it cannot be brought back.
        </Confirm>
        <TestButton id={broadcast.id} draft={draft} ready={unwritten.length === 0} />
        {desk && audience && missing.length === 0 ? (
          <SendDialog broadcast={broadcast} draft={draft} audience={audience} desk={desk} />
        ) : (
          <Button look="solid" disabled>
            Send
          </Button>
        )}
      </PageHero>
      {missing.length > 0 && (
        <p className={styles.missing}>
          It needs {new Intl.ListFormat("en").format(missing)} before it can go.
        </p>
      )}
      <div className={styles.columns}>
        <div className={styles.form}>
          <Card title="Who gets it">
            <div className={styles.fields}>
              <div className={styles.audience}>
                <Select
                  label="Audience"
                  all="Choose an audience"
                  value={draft.audienceId}
                  options={(audiences ?? []).map(({ id, name }) => ({ value: id, label: name }))}
                  onChange={(audience_id) => draft.change({ audience_id })}
                />
                <AudienceDialog
                  trigger={
                    <Button look="ghost">
                      <Plus size={14} aria-hidden />
                      New
                    </Button>
                  }
                  onSaved={({ id }) => draft.change({ audience_id: id })}
                />
              </div>
              {audience && (
                <>
                  <p className={styles.who}>{ruleWords(audience.rule)}</p>
                  <AudienceCount rule={audience.rule} />
                  <Pace draft={draft} audience={audience} />
                </>
              )}
            </div>
          </Card>
          <Card title="What it says">
            <WordFields draft={draft} />
          </Card>
        </div>
        <Letter
          brand={desk?.brand}
          subject={draft.subject}
          preview={draft.words.preview}
          html={broadcast.html}
        />
      </div>
    </>
  );
}

function WordFields({ draft }: { draft: Draft }) {
  const { words, write, change } = draft;
  const halfButton = Boolean(words.buttonLabel.trim()) !== Boolean(words.buttonUrl.trim());
  return (
    <div className={styles.fields}>
      <TextField
        label="Name"
        value={draft.name}
        maxLength={LONGEST_NAME}
        hint="Only you see this."
        onChange={(name) => change({ name })}
      />
      <TextField
        label="Subject"
        value={draft.subject}
        maxLength={200}
        onChange={(subject) => change({ subject })}
      />
      <TextField
        label="Preview"
        value={words.preview}
        maxLength={200}
        hint="The line an inbox shows after the subject."
        onChange={(preview) => write({ preview })}
      />
      <TextField
        label="Heading"
        value={words.heading}
        maxLength={200}
        onChange={(heading) => write({ heading })}
      />
      <TextField
        label="Message"
        value={words.body}
        rows={12}
        hint={
          <>
            **bold**, [a link](https://), and lists with a dash. {NAME_SLOT} becomes their first
            name.
          </>
        }
        onChange={(body) => write({ body })}
      />
      <div className={styles.pair}>
        <TextField
          label="Button"
          value={words.buttonLabel}
          maxLength={60}
          onChange={(buttonLabel) => write({ buttonLabel })}
        />
        <TextField
          label="Button link"
          type="url"
          value={words.buttonUrl}
          placeholder="https://"
          onChange={(buttonUrl) => write({ buttonUrl })}
        />
      </div>
      {halfButton && <p className={styles.half}>The button shows once it has words and a link.</p>}
    </div>
  );
}

function Pace({ draft, audience }: { draft: Draft; audience: Audience }) {
  const { data } = useAudienceCount(audience.rule);
  return (
    <TextField
      label="Emails a day"
      type="number"
      value={`${draft.perDay}`}
      hint={
        data &&
        draft.perDay > 0 &&
        `Takes ${plural(daysFor(data.people, draft.perDay), "day")}. People seen most recently go first.`
      }
      onChange={(value) => draft.change({ per_day: Math.floor(Number(value)) })}
    />
  );
}

function TestButton({ id, draft, ready }: { id: string; draft: Draft; ready: boolean }) {
  const test = useSend<void, string[]>("POST", `/broadcasts/${id}/test`, `/broadcasts/${id}`);
  const run = async () => {
    await draft.settle();
    test.mutate();
  };
  return (
    <>
      {test.error && (
        <span className={styles.wrong} role="alert">
          {sentence(test.error.message)}
        </span>
      )}
      {test.data && !test.error && (
        <span className={styles.state} role="status">
          Test sent to {new Intl.ListFormat("en").format(test.data)}
        </span>
      )}
      <Button disabled={!ready} busy={test.isPending} onClick={() => run().catch(() => {})}>
        Send me a test
      </Button>
    </>
  );
}
