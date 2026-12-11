/**
 * A unit's sentence list: no file holds it, its cases' titles `"<ID>: <sentence>"` are it, and
 * `check-sentences.ts list` prints it. Here are the title's form, the list read from a unit's
 * titles, its delta against the base and the branch rule on the ids a branch adds. An id is the
 * unit's prefix and a word its author chooses (`ED-RETRY`); ids written before words are numbers
 * (`ED12`). A unit's ids share one prefix and each stands once.
 */

// An id: its unit's prefix, then a word (`ED-RETRY`) or, written before words, a number (`ED12`).
// A word starts with a letter: `GA-67` would be a number again, one two branches can both write.
const idForm = String.raw`[A-Z]{2,4}(?:-[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*|0|[1-9]\d*)`;
const caseTitle = new RegExp(`^(${idForm}): (\\S(?:.*\\S)?)$`, "u");
const prefixOf = (id: string): string => /^[A-Z]+/u.exec(id)![0];
const worded = (id: string): boolean => id.includes("-");

export interface Problem {
  readonly file: string;
  readonly line: number;
  readonly what: string;
}

/** A case by its title and where it stands. */
export interface Titled {
  readonly title: string;
  readonly file: string;
  readonly line: number;
}

interface Sentence {
  readonly id: string;
  readonly sentence: string;
  readonly file: string;
  readonly line: number;
}

export interface SentenceList {
  /** The prefix its ids carry; undefined for a unit with no case. */
  readonly prefix: string | undefined;
  readonly sentences: ReadonlyArray<Sentence>;
}

/** A unit's list from its cases' titles; `problems` receives every title off the form. */
export function listOf(cases: ReadonlyArray<Titled>, problems: Problem[] = []): SentenceList {
  const sentences: Sentence[] = [];
  const seen = new Map<string, Sentence>();
  let prefix: string | undefined;
  for (const { title, file, line } of cases) {
    const problem = (what: string) => problems.push({ file, line, what });
    const match = caseTitle.exec(title);
    if (!match) {
      problem(`title is not "<ID>: <sentence>" on one line: ${title}`);
      continue;
    }
    const [, id, sentence] = match;
    prefix ??= prefixOf(id!);
    if (prefixOf(id!) !== prefix) problem(`${id} does not use the unit's prefix ${prefix}`);
    const other = seen.get(id!);
    if (other) {
      problem(`${id} is also the id of ${other.file}:${other.line}`);
      continue;
    }
    const entry = { id: id!, sentence: sentence!, file, line };
    seen.set(id!, entry);
    sentences.push(entry);
  }
  return { prefix, sentences };
}

/** The list as `- <ID> — <sentence>` lines. */
export const printList = (list: SentenceList): string[] =>
  list.sentences.map((entry) => `- ${entry.id} — ${entry.sentence}`);

/** The list's differences against the base list. */
export function delta(base: SentenceList | undefined, now: SentenceList) {
  const lines: string[] = [];
  const before = new Map((base?.sentences ?? []).map((entry) => [entry.id, entry]));
  const after = new Map(now.sentences.map((entry) => [entry.id, entry]));
  for (const [id, entry] of before)
    if (!after.has(id)) lines.push(`retired ${id} — ${entry.sentence}`);
  for (const [id, entry] of after) {
    const old = before.get(id);
    if (old?.sentence === entry.sentence) continue;
    lines.push(
      old
        ? `changed ${id} — ${old.sentence} → ${entry.sentence}`
        : `added ${id} — ${entry.sentence}`,
    );
  }
  return lines;
}

/** The branch rule: every id the unit adds against its base list is a word, never a number. */
export function branchRule(base: SentenceList | undefined, now: SentenceList): Problem[] {
  const before = new Set((base?.sentences ?? []).map((entry) => entry.id));
  return now.sentences
    .filter((entry) => !worded(entry.id) && !before.has(entry.id))
    .map((entry) => ({
      file: entry.file,
      line: entry.line,
      what: `${entry.id} is a number; an added id is a word its author chooses, as ${prefixOf(entry.id)}-<WORD>`,
    }));
}
