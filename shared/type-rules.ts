/** What a rule looks at. A tag is written as "name: value". */
export const RULE_FIELDS = ["subject", "sender", "tag"] as const;
export type RuleField = (typeof RULE_FIELDS)[number];

/** One way to recognise a type of email. In a pattern, * stands for anything. */
export interface TypeRule {
  field: RuleField;
  pattern: string;
}

const DATES =
  /\b(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:,?\s+\d{4})?\b/g;
const WITH_DIGITS = /[^\s:]*\d[^\s:]*/g;
const REPEATED = /\*(?:\s*\*)+/g;

/**
 * A subject with its changing parts replaced by *, so two of the same kind of email look alike.
 * Nothing else changes: the result is a pattern that finds the subject it came from.
 */
export const shapeOf = (subject: string): string =>
  subject.replace(DATES, "*").replace(WITH_DIGITS, "*").replace(REPEATED, "*");

/** The part before the first colon, with anything after it. Null when there is no such part. */
export function headOf(shape: string): string | null {
  const colon = shape.indexOf(": ");
  return colon > 0 ? `${shape.slice(0, colon)}: *` : null;
}

/** Long enough to say what an email is, short enough for a table. */
export const LONGEST_NAME = 60;

/** A first name for the emails a pattern finds: its fixed words, up to a colon that ends them. */
export function nameFor(pattern: string): string {
  const words = pattern
    .replace(/: .*\*.*$/, "")
    .replaceAll("*", " ")
    .replace(/\s+/g, " ");
  const name = words.replace(/^[\s,.:;[\]-]+|[\s,.:;[\]-]+$/g, "");
  return (name.charAt(0).toUpperCase() + name.slice(1)).slice(0, LONGEST_NAME).trim();
}
