/**
 * A unit's `SENTENCES.md`: its format and the branch rule on the ids a branch adds. An id is the
 * list's prefix and a word its author chooses (`ED-RETRY`); ids written before words are numbers
 * (`ED12`). A list's ids share one prefix and each stands once.
 */

// An id: its unit's prefix, then a word (`ED-RETRY`) or, written before words, a number (`ED12`).
// A word starts with a letter: `GA-67` would be a number again, one two branches can both write.
const idForm = String.raw`[A-Z]{2,4}(?:-[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*|0|[1-9]\d*)`;
const sentenceLine = new RegExp(`^- (${idForm}) — (\\S(?:.*\\S)?)$`, "u");
export const caseTitle = new RegExp(`^(${idForm}): ([\\s\\S]*)$`, "u");
const prefixOf = (id: string): string => /^[A-Z]+/u.exec(id)![0];
const worded = (id: string): boolean => id.includes("-");

export interface Problem {
  readonly file: string;
  readonly line: number;
  readonly what: string;
}

interface Sentence {
  readonly id: string;
  readonly sentence: string;
  readonly line: number;
}

export interface SentenceList {
  /** The prefix its ids carry; undefined for a list with no sentence. */
  readonly prefix: string | undefined;
  readonly sentences: ReadonlyArray<Sentence>;
}

/** Parses a list; `problems` receives every way the text departs from the format. */
export function parseList(text: string, file: string, problems: Problem[] = []): SentenceList {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  const sentences: Sentence[] = [];
  const seen = new Set<string>();
  let prefix: string | undefined;
  lines.forEach((text, index) => {
    const line = index + 1;
    const problem = (what: string) => problems.push({ file, line, what });
    const match = sentenceLine.exec(text);
    if (!match) return problem("not a `- <ID> — <sentence>` line");
    const [, id, sentence] = match;
    prefix ??= prefixOf(id!);
    if (prefixOf(id!) !== prefix) problem(`${id} does not use the list's prefix ${prefix}`);
    if (seen.has(id!)) problem(`${id} is listed twice`);
    seen.add(id!);
    sentences.push({ id: id!, sentence: sentence!, line });
  });
  return { prefix, sentences };
}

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

/** The branch rule: every id the list adds against its base list is a word, never a number. */
export function branchRule(
  base: SentenceList | undefined,
  now: SentenceList,
  listFile: string,
): Problem[] {
  const before = new Set((base?.sentences ?? []).map((entry) => entry.id));
  return now.sentences
    .filter((entry) => !worded(entry.id) && !before.has(entry.id))
    .map((entry) => ({
      file: listFile,
      line: entry.line,
      what: `${entry.id} is a number; an added id is a word its author chooses, as ${prefixOf(entry.id)}-<WORD>`,
    }));
}
