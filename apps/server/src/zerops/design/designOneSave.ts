/**
 * One save of a design, the same on every side: what it says it changed, and what any Mate's record
 * holds once it is taken in. The Mate that made it, a colleague's that heard its steps live and
 * one that opens the design later all put the same commit on their record here, so its elements,
 * its authors and its undo never differ by who did the taking.
 */
import type { DesignBy } from "@t3tools/contracts";
import { fileNow, type Id, type IdText, type OpStep } from "@t3tools/shared/design/ops";

import { type DesignRecord, idsToSay, laidOf, type Logged, withLogged } from "./designRecord.ts";
import { type DesignSaveRecord, readSave, unpackSteps } from "./designSave.ts";
import { stepFileKey, takeSave } from "./designSteps.ts";

/**
 * What a save of `saved` changes of the project: the files whose bytes differ (`touched`) and the
 * ids to say. A thing taken out and put back as it was is another thing, though no byte says so.
 */
export const changedBy = (input: {
  readonly saved: ReadonlyMap<string, IdText>;
  /** The files' names in git, as the save would hold them and as the project does. */
  readonly files: ReadonlyMap<string, string>;
  readonly projectFiles: ReadonlyMap<string, string>;
  readonly project: Readonly<Record<string, { readonly ids: ReadonlyArray<Id> }>>;
}): {
  readonly touched: ReadonlyArray<string>;
  readonly ids: Readonly<Record<string, ReadonlyArray<Id>>>;
} => {
  const { files, projectFiles } = input;
  const touched = [...new Set([...files.keys(), ...projectFiles.keys()])]
    .filter((file) => files.get(file) !== projectFiles.get(file))
    .toSorted();
  const ids = idsToSay(input.saved, touched, input.project);
  return { touched, ids };
};

/** What of a design's record a save changes, the project's files with their texts. */
export interface Standing extends Pick<DesignRecord, "mine" | "theirs" | "log" | "clock"> {
  readonly project: ReadonlyMap<string, IdText>;
}

/** A commit as read from git: its words, and what each file it changed holds then. */
export interface SaveCommit {
  readonly sha: string;
  readonly message: string;
  readonly changed: ReadonlyMap<string, string | null>;
}

/** Whose hand a carried step was: a person's as it says, an agent's its Mate among the save's. */
const handIn = (
  said: DesignSaveRecord,
  carried: { readonly step: OpStep; readonly by?: DesignBy | undefined },
): DesignBy | undefined =>
  carried.by ?? said.by.find(({ kind, id }) => kind === "mate" && id === carried.step.seat);

/** The blanks between tags aside, which a fold may lay otherwise: they are nobody's change. */
const samePage = (a: IdText | null, b: IdText | null): boolean => {
  const bare = (page: IdText) =>
    page.text.replaceAll(/\s+/gu, " ").replaceAll(/ ?(<[^>]*>) ?/gu, "$1");
  if (a === null || b === null) return a === b;
  return bare(a) === bare(b) && [...a.ids].every(([at, id]) => b.ids.get(at) === id);
};

/**
 * A record with one save taken in (`takeSave`): the project is the save's, the steps it holds leave
 * this Mate's own and the others' for the day's log, and every step made since stays as it was. The
 * hand is the save's own word; only this Mate knows which of its agents wrote, so that is kept.
 */
export const withSave = (
  standing: Standing,
  save: SaveCommit,
  /** When it is taken in; `pastAt` for the steps of it never heard here. */
  at: { readonly now: number; readonly pastAt: number },
): Standing & {
  /** Files whose steps do not give the save's page, with those steps: the page stands. */
  readonly unlike: ReadonlyArray<{ readonly file: string; readonly steps: ReadonlyArray<OpStep> }>;
} => {
  const { mine, theirs, log, clock } = standing;
  const said = readSave(save.message);
  const carried = said.steps === undefined ? null : unpackSteps(said.steps);
  const took = takeSave({
    project: standing.project,
    save: {
      sha: save.sha,
      mate: said.mate,
      holds: said.holds,
      ids: said.ids,
      changed: save.changed,
      steps: carried?.map(({ step }) => step),
    },
    steps: [...mine, ...theirs].map(({ step }) => step),
    log: laidOf(log),
    clock,
  });
  const own = new Map(mine.map((one) => [stepFileKey(one.step), one]));
  const heard = new Map(theirs.map((one) => [stepFileKey(one.step), one]));
  const inSave = new Map((carried ?? []).map((one) => [stepFileKey(one.step), one]));
  const held = new Set(took.held);
  // A step heard under the name its page had before its Mate named it apart: heard as the same
  // take, by its stamp.
  const heardAs = new Map(
    theirs
      .filter((one) => held.has(one.step))
      .map((one) => [`${one.step.seat}\n${String(one.step.clock)}`, one] as const),
  );
  const logged = took.logged.map((step): Logged => {
    const key = stepFileKey(step);
    const here =
      own.get(key) ?? heard.get(key) ?? heardAs.get(`${step.seat}\n${String(step.clock)}`);
    const one = inSave.get(key);
    const by = one === undefined ? here?.by : handIn(said, one);
    const conversation = own.get(key)?.conversation;
    return {
      step,
      // When it was taken here, where that is known; else when its save is.
      at: here === undefined ? at.pastAt : (here.at ?? at.now),
      ...(by === undefined ? {} : { by }),
      ...(conversation === undefined ? {} : { conversation }),
    };
  });
  // The save's page stands, also under the next edit, which puts the logged steps on it again
  // (`putTogether`): where they would change it (a save by a Mate that never heard some of them),
  // the save's own steps alone are laid there from now on, else none. Those set aside stay known,
  // so one heard late is not taken anew, and can no longer be undone.
  const unlike = new Set(took.unlike);
  const kept = withLogged(log, logged);
  const stands = (file: string, steps: ReadonlyArray<OpStep>) => {
    const page = took.project.get(file) ?? null;
    const again = fileNow(file, page, steps, { holds: () => true }).file;
    return samePage(page, again);
  };
  const stepsOn = (file: string, own: boolean) =>
    laidOf(kept).flatMap((step) =>
      step.file === file && (!own || inSave.has(stepFileKey(step))) ? [step] : [],
    );
  const lays = new Map(
    [...unlike].map((file) => {
      const tried = [false, true].map((own) => stepsOn(file, own));
      return [file, new Set(tried.find((steps) => stands(file, steps)))] as const;
    }),
  );
  return {
    project: took.project,
    mine: mine.filter((one) => !held.has(one.step)),
    theirs: theirs.filter((one) => !held.has(one.step)),
    log: kept.map((one) =>
      (lays.get(one.step.file)?.has(one.step) ?? true) ? one : { ...one, aside: true as const },
    ),
    clock: took.clock,
    unlike: (took.unlike ?? []).map((file) => ({
      file,
      steps: (carried ?? []).flatMap(({ step }) => (step.file === file ? [step] : [])),
    })),
  };
};
