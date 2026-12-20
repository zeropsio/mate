import { oneOrMany, countWords } from "@t3tools/shared/listWords";
import type { HqChange } from "@t3tools/shared/hqChanges";

type ChangeRelations = {
  readonly [Field in "base" | "holds" | "heldBy" | "without"]?: HqChange[Field] | undefined;
} & {
  /** Each repository's HQ restack, where HQ moved it onto main (`corePush`). */
  readonly repos?:
    | ReadonlyArray<{
        readonly repo: string;
        readonly corePush?: { readonly landed: number } | undefined;
      }>
    | undefined;
};

export interface BaseNote {
  readonly kind: "built-on" | "moved-on" | "base-newer" | "without" | "includes" | "part-of";
  readonly numbers: ReadonlyArray<number>;
}

export function blockingHolds(holds: HqChange["holds"]): ReadonlyArray<number> {
  return holds?.filter(({ admitted }) => admitted === "none").map(({ number }) => number) ?? [];
}

/** Only HQ's admitted combined changes are named as included work. */
export function baseNote({
  base,
  holds,
  heldBy,
  without,
  repos,
}: ChangeRelations): ReadonlyArray<BaseNote> {
  const notes: BaseNote[] = [];
  if (base !== undefined) notes.push({ kind: "built-on", numbers: [base.number] });
  // Built on a change that merged, HQ moved it onto main (its restack, `corePush`): said once, in
  // the place "Built on" stood, by the change that merged.
  const landed = repos?.find(({ corePush }) => corePush !== undefined)?.corePush?.landed;
  if (base === undefined && landed !== undefined)
    notes.push({ kind: "moved-on", numbers: [landed] });
  if (base?.behind === true) notes.push({ kind: "base-newer", numbers: [base.number] });
  if (without !== undefined && without.length > 0)
    notes.push({ kind: "without", numbers: without });
  const combined = holds
    ?.filter(({ admitted }) => admitted === "combined")
    .map(({ number }) => number);
  if (combined !== undefined && combined.length > 0)
    notes.push({ kind: "includes", numbers: combined });
  if (heldBy !== undefined) notes.push({ kind: "part-of", numbers: [heldBy] });
  return notes;
}

/**
 * The relations a change's sheet says under its merge: what it is built on, carries or is part
 * of. The accepted changes it leaves out stay out of it: merging this one moves none of them, and
 * each has its own merge; the Preview says them, where they explain what it runs.
 */
export function mergeNotes(notes: ReadonlyArray<BaseNote>): ReadonlyArray<BaseNote> {
  return notes.filter(({ kind }) => kind !== "without");
}

type TitleOf = (number: number) => string | undefined;

export function changeReference(number: number, titleOf: TitleOf): string {
  const title = titleOf(number);
  return title === undefined ? `#${number}` : `"${title}"`;
}

/**
 * A relation's words around the changes it names: a surface draws each of those changes as its
 * `#N`, as every surface names a change, never by its title.
 */
export const BASE_NOTE_WORDS: Readonly<
  Record<BaseNote["kind"], { readonly before?: string; readonly after?: string }>
> = {
  "built-on": { before: "Built on" },
  "moved-on": { before: "Moved onto the merged code after", after: "merged" },
  "base-newer": { after: "has a newer accepted version" },
  without: { before: "Without", after: "(accepted, not merged)" },
  includes: { before: "Includes" },
  "part-of": { before: "Part of" },
};

/**
 * The same relations in one short line, for a head that says them quietly and opens to their
 * names (`BASE_NOTE_WORDS`): "Built on #12 · Leaves out 3 accepted changes".
 */
export function baseNoteSummary(notes: ReadonlyArray<BaseNote>): string {
  return notes
    .map(({ kind, numbers }) => {
      const [first] = numbers;
      const one = first === undefined ? "" : `#${String(first)}`;
      switch (kind) {
        case "built-on":
          return `Built on ${one}`;
        case "moved-on":
          return `Moved onto the merged code after ${one} merged`;
        case "base-newer":
          return `${one} has a newer accepted version`;
        case "without":
          return `Leaves out ${String(numbers.length)} accepted ${oneOrMany(numbers.length, "change", "changes")}`;
        case "includes":
          return `Includes ${countWords(numbers.length, "change")}`;
        case "part-of":
          return `Part of ${one}`;
      }
    })
    .join(" · ");
}
