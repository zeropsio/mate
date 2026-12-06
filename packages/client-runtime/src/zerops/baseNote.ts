import type { HqChange } from "@t3tools/shared/hqChanges";

type ChangeRelations = {
  readonly [Field in "base" | "holds" | "heldBy" | "without"]?: HqChange[Field] | undefined;
};

interface BaseNote {
  readonly kind: "built-on" | "base-newer" | "without" | "includes" | "part-of";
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
}: ChangeRelations): ReadonlyArray<BaseNote> {
  const notes: BaseNote[] = [];
  if (base !== undefined) notes.push({ kind: "built-on", numbers: [base.number] });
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

/** The same relation words on the sheet, strip and Preview. */
export function baseNoteWords(notes: ReadonlyArray<BaseNote>, titleOf: TitleOf): string {
  return baseNoteLines(notes, titleOf).join(" · ");
}

export function baseNoteLines(
  notes: ReadonlyArray<BaseNote>,
  titleOf: TitleOf,
  combination?: string,
): ReadonlyArray<string> {
  return notes.flatMap(({ kind, numbers }) => {
    const references = numbers.map((number) => changeReference(number, titleOf));
    const names = references.join(", ");
    switch (kind) {
      case "built-on":
        return `Built on ${names}`;
      case "base-newer":
        return `${names} has a newer accepted version`;
      case "without":
        return `Without ${names} (accepted, not merged)`;
      case "includes":
        return combination === undefined
          ? `Includes ${names}`
          : references.map((child) => `${child} · part of "${combination}"`);
      case "part-of":
        return `Part of ${names}`;
    }
  });
}

/**
 * The same relations in one short line, for a head that says them quietly and opens to their
 * names (`baseNoteLines`): "Built on #12 · Leaves out 3 accepted changes".
 */
export function baseNoteSummary(notes: ReadonlyArray<BaseNote>): string {
  const counted = (count: number) => `${String(count)} ${count === 1 ? "change" : "changes"}`;
  return notes
    .map(({ kind, numbers }) => {
      const [first] = numbers;
      const one = first === undefined ? "" : `#${String(first)}`;
      switch (kind) {
        case "built-on":
          return `Built on ${one}`;
        case "base-newer":
          return `${one} has a newer accepted version`;
        case "without":
          return `Leaves out ${String(numbers.length)} accepted ${numbers.length === 1 ? "change" : "changes"}`;
        case "includes":
          return `Includes ${counted(numbers.length)}`;
        case "part-of":
          return `Part of ${one}`;
      }
    })
    .join(" · ");
}
