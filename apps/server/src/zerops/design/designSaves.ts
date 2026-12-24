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
 * Which of two steps is the later is one order every Mate computes alike from the steps
 * themselves: each carries a counter its Mate raised past the highest it had seen when it was
 * made, and its seat (the Mate it was made through); the higher counter is the later, the higher
 * seat between equal ones. Never when a step came, never a machine's clock. A step made after
 * seeing another is always the later; two made without seeing each other have the same winner
 * everywhere.
 *
 * What the project holds is known by the same order: each save names, per file, the highest
 * counter of its Mate's steps in it (`holds`). A step at or under that is in the project. Where a
 * step and the project's file changed one value each their own way, the later stands; the
 * project's file is as late as the latest step any save put in it. That is per file, not per
 * value: a step older than the newest step in the project's file loses each value both changed,
 * also one the project took from an older step, in silence (law 2 allows exactly the newer
 * change of the very same value standing).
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
  /** Raised past the highest counter its Mate had seen when it was made. */
  readonly clock: number;
  /** The Mate it was made through. */
  readonly seat: string;
}

/** A step's place in the order every Mate computes alike. */
export interface Stamp {
  readonly clock: number;
  readonly seat: string;
}

/** Whether `a` comes after `b`. */
export const later = (a: Stamp, b: Stamp): boolean =>
  a.clock > b.clock || (a.clock === b.clock && a.seat > b.seat);

export type DesignTexts = ReadonlyMap<string, string>;
export type FileSteps<S extends Step = Step> = ReadonlyMap<string, ReadonlyArray<S>>;
/** By seat, by file: the highest counter of that seat's steps the project's saves hold. */
export type DesignHolds = ReadonlyMap<string, ReadonlyMap<string, number>>;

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
 * One step carried onto a file as it stands. Where both changed one value, the later stands:
 * the step's unless `newer` says the file's is. A deletion stands against any change, whichever
 * came first: where somebody took away what the step changed, that stays away and the step's
 * thing is `lost`; what the step took away goes, whatever was changed on it. `made`: the step
 * made a file where somebody else made one by that name meanwhile.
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
  if (after === null) return { text: null, lost: [] };
  if (now === null) return { text: null, lost: [gone(file)] };
  if (!joined(file)) return { text: newer === "step" ? after : now, lost: [] };
  // The later text second, its value standing; what the second took away goes all the same.
  const put =
    newer === "step"
      ? joinFile(file, before, now, after, "stand")
      : joinFile(file, before, after, now, "stand");
  if (put === null) return { text: now, lost: [gone(file)] };
  const removed = put.met.filter(({ removal }) => removal);
  if (removed.length === 0) return { text: put.text, lost: [] };
  // The first took away what the second changed. Their deletion stays, and the step's thing is
  // lost; the step's own deletion goes on.
  if (newer === "step") {
    const kept = joinFile(file, before, after, now, "stand");
    return { text: kept?.text ?? now, lost: removed };
  }
  return { text: joinFile(file, before, now, after, "stand")?.text ?? now, lost: [] };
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
 * The design at this Mate: `see`, the project's files with every step the project does not hold
 * yet on them, this Mate's own and the others' live ones, in their order, as a person here sees
 * it; `save`, the project's files with this Mate's own steps alone. A step of its own made on
 * something of another's that the project does not hold yet waits, with the steps after it in
 * that file, until it does: `waiting` says from which step a file's wait. `mine` and `theirs`
 * keep only the steps the project does not hold. `renamed`: pages made here under a name
 * somebody else's took meanwhile, and what they are called now. `lost`: what of this Mate's
 * steps found no place, because somebody took it away.
 */
export function designNow<S extends Step>(input: {
  readonly project: DesignTexts;
  readonly holds: DesignHolds;
  readonly mine: FileSteps<S>;
  readonly theirs: FileSteps<S>;
}): {
  readonly save: DesignTexts;
  readonly see: DesignTexts;
  readonly mine: FileSteps<S>;
  readonly theirs: FileSteps<S>;
  readonly renamed: ReadonlyMap<string, string>;
  readonly waiting: ReadonlyMap<string, number>;
  readonly lost: ReadonlyArray<StepLost>;
} {
  const held = (file: string, step: Step) =>
    (input.holds.get(step.seat)?.get(file) ?? -Infinity) >= step.clock;
  const left = (steps: FileSteps<S>) =>
    new Map(
      [...steps].flatMap(([file, all]) => {
        const kept = all.filter((step) => !held(file, step));
        return kept.length === 0 ? [] : [[file, kept] as const];
      }),
    );
  const [mine, theirs] = [left(input.mine), left(input.theirs)];
  /** The latest step the project's file holds. */
  const stampOf = (file: string): Stamp => {
    let stamp: Stamp = { clock: -Infinity, seat: "" };
    for (const [seat, files] of input.holds) {
      const clock = files.get(file);
      if (clock !== undefined && later({ clock, seat }, stamp)) stamp = { clock, seat };
    }
    return stamp;
  };
  const save = new Map(input.project);
  const see = new Map(input.project);
  const taken = new Set([...save.keys(), ...mine.keys(), ...theirs.keys()]);
  const renamed = new Map<string, string>();
  const waiting = new Map<string, number>();
  const lost: Array<StepLost> = [];
  for (const file of new Set([...mine.keys(), ...theirs.keys()])) {
    const stamp = stampOf(file);
    const newer = (step: Step) => (later(step, stamp) ? "step" : "file");
    const ours = mine.get(file) ?? [];
    const all = [
      ...ours.map((step, at) => ({ step, at, mine: true })),
      ...(theirs.get(file) ?? []).map((step, at) => ({ step, at, mine: false })),
    ].toSorted((a, b) => (later(a.step, b.step) ? 1 : later(b.step, a.step) ? -1 : 0));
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
  return { save, see, mine, theirs, renamed, waiting, lost };
}
