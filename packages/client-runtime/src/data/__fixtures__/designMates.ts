/**
 * Mates of one design that speak steps, for test pages: each keeps the steps it has heard, any
 * seat's, and shows the design as every Mate folds them (`fileNow`) over the project's files. A
 * canvas's write gives its Mate its steps, which it takes once (`took`) and passes to the other
 * Mates late, sometimes twice, in any order (SAVES-OPS.md §6b).
 */
import type { DesignFileEdit } from "@t3tools/contracts";
import { designFileKind, MANIFEST_FILE } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { holdsSaid } from "@t3tools/shared/design/holds";
import {
  applyOps,
  diffOps,
  fileNow,
  idsOf,
  type IdText,
  type OpStep,
  pageMade,
} from "@t3tools/shared/design/ops";

import type { MateDesignWriteAnswer } from "../operations/mateDesignWrite.ts";

export interface DesignMate {
  readonly seat: string;
  /** The design as this Mate shows it, the same object for a file that did not change. */
  readonly files: () => ReadonlyMap<string, DesignText>;
  /** The highest counter of a step it heard. */
  readonly clock: () => number;
  /** A canvas's write: its steps taken once each, answered with the files they touch and `took`. */
  readonly write: (edits: ReadonlyArray<DesignFileEdit>) => Promise<MateDesignWriteAnswer>;
  /** Called whenever what it shows changes. */
  readonly listen: (heard: () => void) => () => void;
}

const keyOf = (step: { readonly seat: string; readonly clock: number; readonly file: string }) =>
  `${step.seat}:${String(step.clock)}:${step.file}`;

/** Which make a page or component is as its steps leave it, told as every Mate tells it (`made`). */
const madeOf = (
  file: string,
  project: IdText | null,
  steps: ReadonlyArray<OpStep>,
): Pick<DesignText, "made"> => {
  if (designFileKind(file) !== "screen" && designFileKind(file) !== "part") return {};
  const made = pageMade(file, project, steps);
  return made === null
    ? {}
    : { made: made === "before" ? made : { seat: made.seat, clock: made.clock } };
};

/** Mates of one design, by their seats, over the project's `files`. */
export function designMates(
  files: Readonly<Record<string, string>>,
  seats: ReadonlyArray<string>,
  options: {
    /** Runs `then` after `ms`, on the caller's clock: a page's timer, a case's next turn. */
    readonly later: (then: () => void, ms: number) => void;
    readonly lateMs: () => number;
    readonly twice: () => boolean;
    /** How long a Mate takes to answer its canvas's write, each time asked: a moment where not said. */
    readonly answerMs?: number | (() => number);
    /** Mates that never answer their canvas's writes (gone), by seat. */
    readonly silent?: ReadonlySet<string>;
    /** Steps on their way to a Mate come to it together, as one fetch takes all that came. */
    readonly gathers?: boolean;
    /**
     * How long another Mate's live step stands at a Mate without that Mate's save: past it, it is
     * let go, and it comes again with the save (every Mate's 45 s). Absent: never let go.
     */
    readonly withinMs?: number;
    /** How long a Mate takes to save its own steps, each time: at once where not said. */
    readonly savesMs?: () => number;
    /** Mates that never save their own steps (stopped before a save), by seat. */
    readonly unsaved?: ReadonlySet<string>;
  },
): ReadonlyMap<string, DesignMate> {
  const project = new Map<string, IdText>(
    Object.entries(files).map(([file, text]) => [
      file,
      {
        text,
        ids:
          designFileKind(file) === "screen" || designFileKind(file) === "part"
            ? idsOf(text, "c0")
            : new Map(),
      },
    ]),
  );
  const heard = new Map<string, { steps: Array<OpStep>; keys: Set<string> }>();
  const ears = new Map<string, Set<() => void>>();
  const shown = new Map<string, Map<string, DesignText>>();
  let revision = 0;

  const tell = (seat: string) => {
    for (const ear of ears.get(seat) ?? []) ear();
  };
  const see = (seat: string): Map<string, DesignText> => {
    const steps = heard.get(seat)!.steps;
    const names = new Set([...project.keys(), ...steps.map(({ file }) => file)]);
    const before = shown.get(seat) ?? new Map<string, DesignText>();
    const next = new Map<string, DesignText>();
    const done = new Map(
      [...names].map((file) => {
        const own = steps.filter((step) => step.file === file);
        return [file, fileNow(file, project.get(file) ?? null, own).file] as const;
      }),
    );
    // Steps of a file with no text are named with design.json, as every Mate names them.
    const named = (file: string) => (step: OpStep) =>
      step.file === file || (file === MANIFEST_FILE && (done.get(step.file) ?? null) === null);
    for (const [file, text] of done) {
      if (text === null) continue;
      const was = before.get(file);
      // The steps the text folds, and those of the file it let go, said beside it as a Mate says them.
      const gone = [...(letGo.get(seat)?.values() ?? [])].filter(named(file));
      const holds = holdsSaid(steps.filter(named(file)), new Map(), [], gone);
      const made = madeOf(
        file,
        project.get(file) ?? null,
        steps.filter((step) => step.file === file),
      );
      next.set(
        file,
        was?.text === text.text &&
          JSON.stringify(was.holds) === JSON.stringify(holds) &&
          JSON.stringify(was.made) === JSON.stringify(made.made)
          ? was
          : {
              file,
              revision: `ops${String(++revision)}`,
              text: text.text,
              ids: [...text.ids.values()],
              holds,
              ...made,
            },
      );
    }
    shown.set(seat, next);
    return next;
  };
  /**
   * A Mate takes a step once, whoever's; true when it is new to it. The same step said again with no
   * ops is taken back: its maker let it go (what it stood on never came), as every Mate does.
   */
  const hear = (seat: string, step: OpStep) => {
    const one = heard.get(seat)!;
    const key = keyOf(step);
    if (one.keys.has(key)) {
      const at = one.steps.findIndex((was) => keyOf(was) === key);
      if (step.ops.length > 0 || at < 0 || one.steps[at]!.ops.length === 0) return false;
      one.steps[at] = step;
      return true;
    }
    one.keys.add(key);
    one.steps.push(step);
    return true;
  };
  /** What each Mate knows the project's saves hold (keys of steps), and what it let go. */
  const savedAt = new Map(seats.map((seat) => [seat, new Set<string>()] as const));
  const letGo = new Map(seats.map((seat) => [seat, new Map<string, OpStep>()] as const));
  const makerOf = (step: OpStep) => step.seat.split(".")[0]!;
  /** Another's step not saved within its while is let go here; its save brings it again. */
  const standOrGo = (seat: string, step: OpStep) => {
    if (options.withinMs === undefined || makerOf(step) === seat) return;
    options.later(() => {
      const key = keyOf(step);
      const one = heard.get(seat)!;
      if (savedAt.get(seat)!.has(key) || !one.keys.has(key)) return;
      const at = one.steps.findIndex((was) => keyOf(was) === key);
      if (at < 0) return;
      letGo.get(seat)!.set(key, one.steps[at]!);
      one.steps.splice(at, 1);
      see(seat);
      tell(seat);
    }, options.withinMs);
  };
  /** A Mate saves its own steps; the others hear of the save as late as of a step. */
  const save = (from: string, steps: ReadonlyArray<OpStep>) =>
    options.later(() => {
      for (const seat of seats)
        options.later(
          () => {
            const known = savedAt.get(seat)!;
            let back = false;
            for (const step of steps) {
              const key = keyOf(step);
              known.add(key);
              const gone = letGo.get(seat)!.get(key);
              if (gone === undefined) continue;
              letGo.get(seat)!.delete(key);
              heard.get(seat)!.steps.push(gone);
              back = true;
            }
            if (!back) return;
            see(seat);
            tell(seat);
          },
          seat === from ? 0 : options.lateMs(),
        );
    }, options.savesMs?.() ?? 0);
  /** Steps on their way to each Mate, where they come together (`gathers`). */
  const onTheWay = new Map<string, Array<OpStep>>();
  const pass = (from: string, steps: ReadonlyArray<OpStep>) => {
    for (const seat of seats) {
      if (seat === from) continue;
      const way = onTheWay.get(seat);
      if (way !== undefined) {
        way.push(...steps);
        continue;
      }
      if (options.gathers) onTheWay.set(seat, [...steps]);
      const times = options.twice() ? 2 : 1;
      for (let one = 0; one < times; one += 1)
        options.later(() => {
          const all = onTheWay.get(seat) ?? steps;
          onTheWay.delete(seat);
          for (const step of all) standOrGo(seat, step);
          if (!all.map((step) => hear(seat, step)).some(Boolean)) return;
          see(seat);
          tell(seat);
        }, options.lateMs());
    }
  };
  /** Each answer the fixture Mates give, numbered as a Mate numbers its states. */
  let answered = 0;
  const mates = new Map<string, DesignMate>();
  for (const seat of new Set(seats)) {
    heard.set(seat, { steps: [], keys: new Set() });
    see(seat);
    mates.set(seat, {
      seat,
      files: () => shown.get(seat)!,
      clock: () => Math.max(0, ...heard.get(seat)!.steps.map(({ clock }) => clock)),
      listen: (ear) => {
        const set = ears.get(seat) ?? new Set();
        set.add(ear);
        ears.set(seat, set);
        return () => set.delete(ear);
      },
      write: async (edits) => {
        // A Mate answers over the network: never in the same task; a gone one never.
        if (options.silent?.has(seat)) await new Promise<never>(() => {});
        const answerMs = options.answerMs ?? 40;
        await new Promise<void>((resolve) =>
          options.later(resolve, typeof answerMs === "number" ? answerMs : answerMs()),
        );
        const took: Array<{ seat: string; clock: number }> = [];
        const fresh: Array<OpStep> = [];
        for (const edit of edits)
          for (const step of edit.steps ?? []) {
            if (!step.seat.startsWith(`${seat}.`)) continue;
            const one = { ...step, file: edit.file };
            if (hear(seat, one)) fresh.push(one);
            took.push({ seat: step.seat, clock: step.clock });
          }
        const now = see(seat);
        pass(seat, fresh);
        if (fresh.length > 0 && options.unsaved?.has(seat) !== true) save(seat, fresh);
        tell(seat);
        return {
          kind: "written",
          files: edits.flatMap((edit) => now.get(edit.file) ?? []),
          took,
          version: ++answered,
        };
      },
    });
  }
  return mates;
}

/** A fixture file's ids, as from before ops (`c:<revision>:n`), for a page or a component. */
export const fixtureIds = (
  file: string,
  text: string,
  revision: string,
): ReadonlyArray<string> | undefined =>
  designFileKind(file) === "screen" || designFileKind(file) === "part"
    ? [...idsOf(text, revision).values()]
    : undefined;

/**
 * The one Mate of a test page that has no other, in memory: it takes a canvas's steps once each
 * and shows each file as every Mate folds them (`fileNow`), answering `took`. A file changed
 * under it (a scripted turn) is its new start, and the design list's whole texts are taken as
 * they come; a stale base of those answers `conflict`. `apply` hands the files to the host.
 */
export function memoryMate(
  current: () => ReadonlyMap<string, DesignText>,
  apply: (next: ReadonlyMap<string, DesignText>) => void,
  options: {
    readonly later: (then: () => void, ms: number) => void;
    /** How long it takes to answer a write, and to show what it took: a moment where not said. */
    readonly answerMs?: number;
  },
): (edits: ReadonlyArray<DesignFileEdit>) => Promise<MateDesignWriteAnswer> {
  /** Per file: the text it started from, its steps since, and what that made. */
  const held = new Map<string, { from: IdText | null; steps: OpStep[]; made: IdText | null }>();
  const keys = new Set<string>();
  let revision = 0;
  const idText = (file: DesignText): IdText => ({
    text: file.text,
    ids: new Map(
      (file.ids ?? fixtureIds(file.file, file.text, file.revision) ?? []).map(
        (id, at) => [at, id] as const,
      ),
    ),
  });
  return async (edits) => {
    // A Mate answers over the network: never in the same task.
    await new Promise<void>((resolve) => options.later(resolve, options.answerMs ?? 40));
    const files = current();
    const texts = edits.filter((edit) => edit.steps === undefined);
    const stale = texts.filter((edit) => (files.get(edit.file)?.revision ?? null) !== edit.base);
    if (stale.length > 0)
      return {
        kind: "conflict",
        files: stale.flatMap((edit) => files.get(edit.file) ?? []),
        removed: stale.filter((edit) => !files.has(edit.file)).map((edit) => edit.file),
        version: revision,
      };
    const next = new Map(files);
    const written: DesignText[] = [];
    const took: Array<{ seat: string; clock: number }> = [];
    for (const edit of edits) {
      const now = files.get(edit.file);
      if (edit.steps === undefined) {
        held.delete(edit.file);
        if (edit.text === null) next.delete(edit.file);
        else {
          const name = `m${String(++revision)}`;
          const ids = fixtureIds(edit.file, edit.text, name);
          const one = { file: edit.file, revision: name, text: edit.text, ...(ids ? { ids } : {}) };
          next.set(edit.file, one);
          written.push(one);
        }
        continue;
      }
      let one = held.get(edit.file);
      // A page its own steps took away keeps them, as a Mate's log does: the undo of its drop names
      // the drop. One that went or came from outside starts anew.
      if (one === undefined || (one.made === null) !== (now === undefined))
        one = { from: now === undefined ? null : idText(now), steps: [], made: null };
      else if (one.made !== null && now !== undefined && one.made.text !== now.text) {
        // Changed under it from outside since (an agent's write): logged as a step of its own
        // after the others, as a Mate logs it (SAVES-OPS.md §5), so an undo of a step before it
        // still finds that step and takes back exactly it.
        const outside = { seat: `outside~${now.revision}`, clock: 0 };
        one = {
          ...one,
          steps: [
            ...one.steps,
            { ...outside, file: edit.file, ops: diffOps(one.made, now.text, outside) },
          ],
        };
      }
      for (const step of edit.steps) {
        took.push({ seat: step.seat, clock: step.clock });
        const key = `${step.seat}:${String(step.clock)}:${edit.file}`;
        if (keys.has(key)) continue;
        keys.add(key);
        one.steps.push({ ...step, file: edit.file });
      }
      const done = fileNow(edit.file, one.from, one.steps).file;
      one.made = done;
      held.set(edit.file, one);
      const holds = holdsSaid(one.steps);
      if (done === null) next.delete(edit.file);
      else if (now?.text === done.text && JSON.stringify(now.holds) === JSON.stringify(holds))
        written.push(now);
      else {
        const shown = {
          file: edit.file,
          revision: `m${String(++revision)}`,
          text: done.text,
          ids: [...done.ids.values()],
          holds,
          ...madeOf(edit.file, one.from, one.steps),
        };
        next.set(edit.file, shown);
        written.push(shown);
      }
    }
    apply(next);
    return { kind: "written", files: written, took, version: revision };
  };
}

/**
 * A file a test's Mate tells after its text changed from outside (SAVES-OPS.md §5): what it finds
 * again of `before` keeps its id, by likeness, and what is new is named anew, as a Mate diffs a
 * page an agent or another person wrote whole.
 */
export function toldAfter(
  before: DesignText | undefined,
  file: string,
  text: string,
  revision: string,
): DesignText {
  if (designFileKind(file) !== "screen" && designFileKind(file) !== "part")
    return { file, revision, text, ids: [] };
  // A page told for the first time is a make of its own; told again, the same make.
  if (before === undefined || before.ids === undefined)
    return {
      file,
      revision,
      text,
      ids: [...idsOf(text, revision).values()],
      made: { seat: `made~${revision}`, clock: 0 },
    };
  const made = before.made === undefined ? {} : { made: before.made };
  if (before.text === text) return { file, revision, text, ids: before.ids, ...made };
  const held: IdText = {
    text: before.text,
    ids: new Map(before.ids.map((id, at) => [at, id] as const)),
  };
  const outside = { seat: `outside~${revision}`, clock: 0 };
  const ids = applyOps(file, held.text, held.ids, diffOps(held, text, outside)).ids;
  return { file, revision, text, ids: [...ids.values()], ...made };
}

/** `toldAfter` with each file's last told text kept: a case's Mate over a page it changes. */
export function mateNamedFiles(): (file: string, text: string, revision?: string) => DesignText {
  const last = new Map<string, DesignText>();
  let n = 0;
  return (file, text, revision = text) => {
    n += 1;
    const one = toldAfter(last.get(file), file, text, `${revision}~${String(n)}`);
    const told = { ...one, revision };
    last.set(file, told);
    return told;
  };
}

/**
 * An agent at `mate` writes `file` whole, as an agent's Write tool does: the Mate finds its change
 * against what it shows (`diffOps`) and takes it as a step of the agent's own seat, which it passes
 * on as it passes a canvas's.
 */
export function agentWritesWhole(
  mate: DesignMate,
  file: string,
  rewrite: (text: string) => string,
): Promise<unknown> | null {
  const now = mate.files().get(file);
  if (now === undefined || now.ids === undefined) return null;
  const text = rewrite(now.text);
  if (text === now.text) return null;
  const step = { seat: `${mate.seat}.agent`, clock: mate.clock() + 1 };
  const page: IdText = { text: now.text, ids: new Map(now.ids.map((id, at) => [at, id] as const)) };
  return mate.write([
    { file, base: null, text: null, steps: [{ ...step, ops: diffOps(page, text, step) }] },
  ]);
}

/**
 * A person at another seat changes `file` to `text`, as their canvas sends it: one step of theirs,
 * ops on the page's ids (`diffOps`), for a test's Mate to take as it takes any canvas's.
 */
export function personEdit(
  file: DesignText,
  text: string,
  step: { readonly seat: string; readonly clock: number },
): DesignFileEdit {
  const page: IdText = {
    text: file.text,
    ids: new Map((file.ids ?? []).map((id, at) => [at, id] as const)),
  };
  return {
    file: file.file,
    base: null,
    text: null,
    steps: [{ ...step, ops: diffOps(page, text, step) }],
  };
}
