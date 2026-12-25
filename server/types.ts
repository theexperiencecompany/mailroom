import type { RulesPreview } from "../shared/api.ts";
import type { RuleField, TypeRule } from "../shared/type-rules.ts";
import { type Db, transaction } from "./db/open.ts";

/** Whether an email fits a rule r. LIKE ignores the case of plain letters, as people do. */
const FITS = `CASE r.field
  WHEN 'subject' THEN messages.subject LIKE r.match ESCAPE '\\'
  WHEN 'sender' THEN messages.sender LIKE r.match ESCAPE '\\'
  ELSE EXISTS (
    SELECT 1 FROM json_each(messages.tags)
    WHERE (value ->> 'name') || ': ' || (value ->> 'value') LIKE r.match ESCAPE '\\'
  )
END`;

/** The most exact rule wins: a tag, then a subject, then a sender, and the longer one of two. */
const TYPE_OF = `(
  SELECT r.type_id FROM type_rules r WHERE ${FITS}
  ORDER BY r.field = 'tag' DESC, r.field = 'subject' DESC,
    LENGTH(REPLACE(r.pattern, '*', '')) DESC, r.type_id
  LIMIT 1
)`;

/** A sender rule is an address or a name, so it fits anywhere in the From line. */
function toMatch({ field, pattern }: TypeRule): string {
  const like = pattern.replace(/[\\%_]/g, "\\$&").replaceAll("*", "%");
  return field === "sender" ? `%${like}%` : like;
}

/** Give emails their type: these ones, or every email there is. */
export function sortIntoTypes(db: Db, messageIds?: number[]): void {
  if (messageIds) {
    db.prepare(
      `UPDATE messages SET type_id = ${TYPE_OF} WHERE id IN (SELECT value FROM json_each(?))`,
    ).run(JSON.stringify(messageIds));
  } else {
    db.exec(`UPDATE messages SET type_id = ${TYPE_OF}`);
  }
}

export const listTypes = (db: Db) =>
  db.prepare("SELECT id, name FROM types ORDER BY name").all() as { id: number; name: string }[];

export function rulesOf(db: Db, typeId: number): TypeRule[] {
  const rows = db
    .prepare("SELECT field, pattern FROM type_rules WHERE type_id = ? ORDER BY field, pattern")
    .all(typeId) as { field: RuleField; pattern: string }[];
  return rows.map(({ field, pattern }) => ({ field, pattern }));
}

function addRules(db: Db, typeId: number, rules: TypeRule[]): void {
  const insert = db.prepare("INSERT OR IGNORE INTO type_rules VALUES (?, ?, ?, ?)");
  for (const rule of rules) insert.run(typeId, rule.field, rule.pattern, toMatch(rule));
}

/** Add rules to the type with this name, making it if there is none. Returns its id. */
export function addToType(db: Db, name: string, rules: TypeRule[]): number {
  return transaction(db, () => {
    db.prepare("INSERT OR IGNORE INTO types (name) VALUES (?)").run(name);
    const { id } = db.prepare("SELECT id FROM types WHERE name = ?").get(name) as { id: number };
    addRules(db, id, rules);
    sortIntoTypes(db);
    return id;
  });
}

/** Rename a type and replace its rules. False when another type has that name. */
export function changeType(db: Db, id: number, name: string, rules: TypeRule[]): boolean {
  if (db.prepare("SELECT 1 FROM types WHERE name = ? AND id <> ?").get(name, id)) return false;
  transaction(db, () => {
    db.prepare("UPDATE types SET name = ? WHERE id = ?").run(name, id);
    db.prepare("DELETE FROM type_rules WHERE type_id = ?").run(id);
    addRules(db, id, rules);
    sortIntoTypes(db);
  });
  return true;
}

/** Forget a type. Its emails stay, and go to whichever other rule fits them. */
export function deleteType(db: Db, id: number): void {
  transaction(db, () => {
    db.prepare("DELETE FROM types WHERE id = ?").run(id);
    sortIntoTypes(db);
  });
}

/** What rules would find in all the history, before they are saved. */
export function previewRules(db: Db, rules: TypeRule[]): RulesPreview {
  const matches = rules.map((rule) => ({ field: rule.field, match: toMatch(rule) }));
  const rows = db
    .prepare(`
      WITH r AS (SELECT value ->> 'field' AS field, value ->> 'match' AS match FROM json_each(?))
      SELECT subject, COUNT(*) AS count FROM messages
      WHERE EXISTS (SELECT 1 FROM r WHERE ${FITS})
      GROUP BY subject ORDER BY count DESC, subject
    `)
    .all(JSON.stringify(matches)) as { subject: string; count: number }[];
  return {
    count: rows.reduce((sum, { count }) => sum + count, 0),
    subjects: rows.slice(0, 3).map(({ subject }) => subject),
  };
}
