/**
 * What a design is at one Mate, decided: the project's files, this Mate's own steps not saved yet
 * and the other Mates' live steps no save of theirs holds yet, put together into what this Mate
 * saves and what a person here sees. Pure: no clock, no file, no network.
 *
 * A step is one write as it was made, from the text it was made on to the text it left. It is
 * carried onto a file as it stands by the page merge (`joinFile`): what it changed changes there,
 * whatever else stands stays. So a save holds the project's files and this Mate's own work on
 * them, never another's, and a step the project holds already changes nothing.
 *
 * Texts are a file's contents; for a picture or a font, which nothing puts together, the name git
 * gives its contents.
 */
import { designFileKind, MANIFEST_FILE } from "@t3tools/shared/design/format";
import { joinFile, type DesignMet } from "@t3tools/shared/design/join";

import { calledAnew } from "./designMerge.ts";

/** One write as it was made: the text it was made on and the text it left; null: none. */
export interface Step {
  readonly before: string | null;
  readonly after: string | null;
  /** When it was made here, or came here from another Mate: what a person sees is in that order. */
  readonly at?: number;
}

export type DesignTexts = ReadonlyMap<string, string>;
export type FileSteps = ReadonlyMap<string, ReadonlyArray<Step>>;

/** What of a step found no place: the things it changed that somebody took away. */
export type StepLost = DesignMet & { readonly step: Step };

/** Whether the page merge reads this kind of file; any other is taken whole. */
const joined = (file: string) => {
  const kind = designFileKind(file);
  return kind === "screen" || kind === "part" || kind === "manifest" || kind === "theme";
};

/** The whole file gone from under a step. */
const gone = (file: string): DesignMet => ({ file, of: "all", label: "", removal: true });

/**
 * One step carried onto a file as it stands. Where both changed one value, the newer stands:
 * the step's unless `newer` says the file's is. Where somebody took away what the step changed,
 * that stands and the step's thing is `lost`. `made`: the step made a file where somebody else
 * made one by that name meanwhile.
 */
export function carry(
  file: string,
  step: Step,
  now: string | null,
  newer: "step" | "file" = "step",
): {
  readonly text: string | null;
  readonly lost: ReadonlyArray<DesignMet>;
  readonly made?: true;
} {
  const { before, after } = step;
  if (now === after) return { text: now, lost: [] };
  if (now === before) return { text: after, lost: [] };
  if (before === null) return { text: now, lost: [], made: true };
  // Taken away here, changed since by somebody: their work stands.
  if (after === null) return { text: now, lost: [] };
  if (now === null) return { text: null, lost: [gone(file)] };
  if (!joined(file)) return { text: after, lost: [] };
  const put =
    newer === "step" ? joinFile(file, before, now, after) : joinFile(file, before, after, now);
  if (put === null) return { text: now, lost: [gone(file)] };
  const removed = put.met.filter(({ removal }) => removal);
  if (removed.length === 0) return { text: put.text, lost: [] };
  // What somebody took away stays away; the rest of the step goes on.
  const kept = joinFile(file, before, after, now, "stand");
  return { text: kept?.text ?? now, lost: removed };
}

/** One step taken back out of a file as it stands, as undo does: what came since stays. */
export function takeBack(file: string, step: Step, now: string | null): string | null {
  const { before, after } = step;
  if (now === after) return before;
  if (now === null || before === null || after === null || !joined(file)) return now;
  return joinFile(file, after, before, now)?.text ?? now;
}

/** A free name for a page made here where another took its name: `home-2.html`. */
const freeName = (file: string, taken: ReadonlySet<string>): string => {
  const at = file.lastIndexOf(".");
  const [stem, end] = at === -1 ? [file, ""] : [file.slice(0, at), file.slice(at)];
  const [, word = stem, n = "1"] = /^(.*)-(\d+)$/u.exec(stem) ?? [];
  for (let next = Number(n) + 1; ; next++) {
    const name = `${word}-${String(next)}${end}`;
    if (!taken.has(name)) return name;
  }
};

/**
 * The design at this Mate: `see`, the project's files with every step not saved yet on them, this
 * Mate's own and the others' live ones, in the order they came, as a person here sees it; `save`,
 * the project's files with this Mate's own steps alone. A step of its own made on something of
 * another's that the project does not hold yet waits, with the steps after it in that file, until
 * it does: `waiting` says from which step a file's wait. `theirs` keeps only the live steps the
 * project does not hold yet. `renamed`: pages made here under a name somebody else's took
 * meanwhile, and what they are called now. `lost`: what of this Mate's steps found no place,
 * because somebody took it away.
 */
export function designNow(input: {
  readonly project: DesignTexts;
  readonly mine: FileSteps;
  readonly theirs: FileSteps;
  /**
   * When the project last took a save: where a step and the project changed one value each their
   * own way, a step made before that is the older, and the project's stands.
   */
  readonly savedAt?: number;
}): {
  readonly save: DesignTexts;
  readonly see: DesignTexts;
  readonly theirs: FileSteps;
  readonly renamed: ReadonlyMap<string, string>;
  readonly waiting: ReadonlyMap<string, number>;
  readonly lost: ReadonlyArray<StepLost>;
} {
  // Their steps go together: a later one may take back an earlier, so the project holds them once
  // it holds what all of them leave.
  const theirs = new Map<string, ReadonlyArray<Step>>();
  for (const [file, steps] of input.theirs) {
    const there = input.project.get(file) ?? null;
    let now = there;
    for (const step of steps) {
      const put = carry(file, step, now);
      if (!put.made) now = put.text;
    }
    if (now !== there) theirs.set(file, steps);
  }
  const newer = (step: Step) =>
    (step.at ?? Infinity) < (input.savedAt ?? -Infinity) ? ("file" as const) : ("step" as const);
  const save = new Map(input.project);
  const see = new Map(input.project);
  const taken = new Set([...save.keys(), ...input.mine.keys(), ...theirs.keys()]);
  const renamed = new Map<string, string>();
  const waiting = new Map<string, number>();
  const lost: Array<StepLost> = [];
  for (const file of new Set([...input.mine.keys(), ...theirs.keys()])) {
    const mine = input.mine.get(file) ?? [];
    const all = [
      ...mine.map((step, at) => ({ step, at, mine: true })),
      ...(theirs.get(file) ?? []).map((step, at) => ({ step, at, mine: false })),
    ].toSorted((a, b) => (a.step.at ?? 0) - (b.step.at ?? 0));
    let name = file;
    let saved = save.get(name) ?? null;
    let seen = see.get(name) ?? null;
    let from = -1;
    for (const one of all) {
      const { step } = one;
      const shown = carry(name, step, seen, newer(step));
      if (!one.mine) {
        // Their page made under a name taken meanwhile waits for their save to be named.
        if (!shown.made) seen = shown.text;
        continue;
      }
      if (shown.made) {
        name = freeName(file, taken);
        taken.add(name);
        renamed.set(file, name);
        seen = step.after;
        if (from === -1) saved = step.after;
        continue;
      }
      seen = shown.text;
      for (const gone of shown.lost) lost.push({ ...gone, file: name, step });
      if (from !== -1) continue;
      const kept = carry(name, step, saved, newer(step));
      // Made on another's that the project does not hold yet: it goes with the save after theirs.
      if (kept.made || (kept.lost.length > 0 && shown.lost.length === 0)) from = one.at;
      else saved = kept.text;
    }
    if (from !== -1) waiting.set(file, from);
    for (const [files, text] of [
      [save, saved],
      [see, seen],
    ] as const)
      if (text === null) files.delete(name);
      else files.set(name, text);
  }
  // Links, presses and places that name a page called otherwise now follow it.
  if (renamed.size > 0)
    for (const files of [save, see])
      for (const [file, text] of files)
        if (["screen", "part"].includes(designFileKind(file)) || file === MANIFEST_FILE)
          files.set(file, calledAnew(file, text, renamed));
  return { save, see, theirs, renamed, waiting, lost };
}
