/**
 * A write of one design file as a step of ops on element ids (SAVES-OPS.md §5): diffed once, by
 * likeness, against the text with its ids it was made on, where nobody named its ops. Pure.
 *
 * Pictures and fonts are no texts: their "text" here is the name git gives their contents.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import {
  applyOps,
  designOps,
  diffOps,
  fileNow,
  fileOps,
  type GonePlaces,
  type Id,
  type IdMap,
  idsOf,
  type IdText,
  type Op,
  type OpStep,
  type Gone,
} from "@t3tools/shared/design/ops";

import type { Mine, Theirs } from "./designRecord.ts";

/** A step's place in the order: its counter and its seat. */
export interface Stamp {
  readonly seat: string;
  readonly clock: number;
}

const isPage = (file: string) => ["screen", "part"].includes(designFileKind(file));

/**
 * The ids of `after`, the text a step's ops left of `before`: where a page's ops put back on it give
 * as many elements, theirs; else (an op found no place) every element is known by likeness once.
 */
export function idsAfter(
  file: string,
  before: IdText | null,
  ops: ReadonlyArray<Op>,
  after: string | null,
  stamp: Stamp,
): IdMap {
  if (after === null || !isPage(file)) return new Map();
  if (before === null) {
    // Made whole: its elements take the step's ids in document order.
    return new Map(
      [...idsOf(after, "made").keys()].map(
        (at) => [at, `s:${stamp.seat}:${String(stamp.clock)}:${String(at)}`] as const,
      ),
    );
  }
  const count = idsOf(after, "count").size;
  const put = applyOps(file, before.text, before.ids, ops);
  if (put.text === after || put.ids.size === count) return put.ids;
  // What the ops did not make as written is known by likeness, under ids of its own.
  const again = applyOps(
    file,
    put.text,
    put.ids,
    diffOps(put, after, { ...stamp, seat: `${stamp.seat}~` }),
  );
  return again.ids;
}

/** A save as one commit holds it. */
export interface SaveRead {
  readonly sha: string;
  /** The Mate that made it; none: from outside. */
  readonly mate?: string | undefined;
  /** By seat and file, the highest counter of that seat's steps it holds. */
  readonly holds?: Readonly<Record<string, Readonly<Record<string, number>>>> | undefined;
  /** The ids of the pages and parts it changed, as it says them. */
  readonly ids?: Readonly<Record<string, ReadonlyArray<Id>>> | undefined;
  /** The files it changed: what each holds then, null for taken away. */
  readonly changed: ReadonlyMap<string, string | null>;
}

/** An op with the ids it names put through `rename`. */
export const renamedOp = (op: Op, rename: (id: Id) => Id): Op => {
  switch (op.op) {
    case "style":
    case "class":
    case "attr":
    case "text":
    case "runs":
    case "token":
    case "entry":
      return { ...op, id: rename(op.id) };
    case "insert":
      return {
        ...op,
        id: rename(op.id),
        parent: rename(op.parent),
        after: op.after === null ? null : rename(op.after),
      };
    case "drop":
      return op.ids === undefined ? op : { ...op, ids: op.ids.map(rename) };
    case "delete":
    case "restore":
      return {
        ...op,
        id: rename(op.id),
        ids: op.ids.map(rename),
        parent: rename(op.parent),
        after: op.after === null ? null : rename(op.after),
      };
    case "move":
      return {
        ...op,
        id: rename(op.id),
        parent: rename(op.parent),
        after: op.after === null ? null : rename(op.after),
        from: {
          parent: rename(op.from.parent),
          after: op.from.after === null ? null : rename(op.from.after),
        },
      };
    default:
      return op;
  }
};

/**
 * The ids of a page a commit holds that names none (somebody's Git, an old Mate): those of what
 * it was found again by likeness, the new ones `c:<commit>:<n>`, `n` their place in document
 * order. Nothing else goes in, so every Mate names them alike.
 */
export const carriedIds = (
  file: string,
  before: IdText | null,
  after: string,
  commit: string,
): IdMap => {
  const named = (ids: IdMap, fresh: (id: Id) => boolean) =>
    new Map(
      [...ids].map(([at, id]) => [at, fresh(id) ? `c:${commit}:${String(at)}` : id] as const),
    );
  if (before === null) return named(idsOf(after, commit), () => true);
  const seat = `~${commit}`;
  const put = applyOps(file, before.text, before.ids, diffOps(before, after, { seat, clock: 0 }));
  return named(put.ids, (id) => id.startsWith(`s:${seat}:0:`));
};

/**
 * The project as a save left it, with its ids, and the steps known here it holds: those of its
 * Mate up to the counter it names per file (SAVES-OPS.md §1). The ids are those the save says,
 * else carried by likeness (`carriedIds`). What the held steps do not explain is diffed once for
 * the order of values, a step at the save's counter, its ids renamed to the save's.
 */
export function takeSave(input: {
  readonly project: ReadonlyMap<string, IdText>;
  readonly save: SaveRead;
  /** Steps known here no save held yet: this Mate's own and the others' heard live. */
  readonly steps: ReadonlyArray<OpStep>;
  /** The saved steps known here: an undo in the save may name one. */
  readonly log: ReadonlyArray<OpStep>;
  /** The counter a commit from outside is judged at. */
  readonly clock: number;
}): {
  readonly project: ReadonlyMap<string, IdText>;
  /** Of `steps`, those the save holds. */
  readonly held: ReadonlyArray<OpStep>;
  /** What the save is known to hold, as steps: `held` and what was diffed. */
  readonly logged: ReadonlyArray<OpStep>;
  /**
   * Names this Mate gave elements the save calls otherwise, by file: ops not saved yet that name
   * them are renamed so (another Mate first read the design at another commit).
   */
  readonly renamed: ReadonlyMap<string, ReadonlyMap<Id, Id>>;
} {
  const { save } = input;
  const holds = (step: OpStep) => (save.holds?.[step.seat]?.[step.file] ?? -Infinity) >= step.clock;
  const held = input.steps.filter(holds).toSorted((a, b) => a.clock - b.clock);
  const project = new Map(input.project);
  const logged: Array<OpStep> = [...held];
  const renamed = new Map<string, ReadonlyMap<Id, Id>>();
  for (const [file, after] of save.changed) {
    const own = held.filter((step) => step.file === file);
    const clocks = Object.values(save.holds ?? {}).flatMap((files) =>
      files[file] === undefined ? [] : [files[file]],
    );
    const clock = clocks.length === 0 ? undefined : Math.max(...clocks);
    // What it holds that was not heard here is judged at the highest counter it names.
    const stamp: Stamp =
      save.mate === undefined || clock === undefined
        ? { seat: `git-${save.sha.slice(0, 12)}`, clock: input.clock }
        : { seat: `${save.mate}~${save.sha.slice(0, 8)}`, clock };
    const before = project.get(file) ?? null;
    if (after === null) {
      project.delete(file);
      if (before !== null && own.length === 0)
        logged.push({ ...stamp, file, ops: [{ op: "drop", file, was: before.text }] });
      continue;
    }
    const said = save.ids?.[file];
    const count = isPage(file) ? idsOf(after, "count").size : 0;
    const ids: IdMap = !isPage(file)
      ? new Map()
      : said !== undefined && said.length === count
        ? new Map(said.map((id, at) => [at, id] as const))
        : carriedIds(file, before, after, save.sha);
    project.set(file, { text: after, ids });
    const put =
      own.length === 0
        ? before
        : fileNow(file, before, [...input.log.filter((step) => step.file === file), ...own]).file;
    const rest = fileOps(file, put, after, stamp);
    if (said !== undefined && before !== null && isPage(file)) {
      // What this Mate called each element, where it stands in the save: by the held steps where
      // they explain it, else by likeness.
      const mine =
        rest.length === 0 && put !== null ? put.ids : carriedIds(file, before, after, save.sha);
      const names = new Map<Id, Id>();
      for (const [at, id] of mine) {
        const name = ids.get(at);
        if (name !== undefined && name !== id) names.set(id, name);
      }
      if (names.size > 0) renamed.set(file, names);
    }
    if (rest.length === 0) continue;
    // What the diff made is called as the save calls it, place by place.
    const made = idsAfter(file, put, rest, after, stamp);
    const names = new Map<Id, Id>();
    for (const [at, id] of made) {
      const name = ids.get(at);
      if (name !== undefined && name !== id) names.set(id, name);
    }
    logged.push({
      ...stamp,
      file,
      ops: rest.map((op) => renamedOp(op, (id) => names.get(id) ?? id)),
    });
  }
  return { project, held, logged, renamed };
}

/** Ops of a page that take an element away, by file and id: where it stood, for its neighbours. */
const goneOf = (steps: ReadonlyArray<OpStep>): ReadonlyMap<string, GonePlaces> => {
  const gone = new Map<string, Map<Id, Gone>>();
  for (const { file, ops } of steps)
    for (const op of ops)
      if (op.op === "delete") {
        const places = gone.get(file) ?? new Map<Id, Gone>();
        places.set(op.id, { parent: op.parent, after: op.after, was: op.was, ids: op.ids });
        gone.set(file, places);
      }
  return gone;
};

/**
 * The design at this Mate (SAVES-OPS.md §3): `save`, the project with this Mate's own steps that
 * may go; `see`, that and every other Mate's live steps, as a person here sees it. Another
 * Mate's live steps in a file its own save has not followed within `within` are taken out
 * (`dropped`). Per file, a save holds this Mate's steps in their order up to the first that has
 * an op waiting for another's unsaved step; that one and the later wait whole, so its counter
 * per file says which steps it holds. `lost`: ops of this Mate's that found no place, told once
 * and gone from its steps.
 */
export function putTogether(input: {
  readonly seat: string;
  readonly project: ReadonlyMap<string, IdText>;
  readonly mine: ReadonlyArray<Mine>;
  readonly theirs: ReadonlyArray<Theirs>;
  readonly log: ReadonlyArray<OpStep>;
  readonly now: number;
  readonly within: number;
  /** The design's `theme.css`: which classes set what. */
  readonly theme: string | null;
  /** What earlier folds took away, by file: kept beside the project's ids. */
  readonly gone: ReadonlyMap<string, GonePlaces>;
}): {
  readonly save: ReadonlyMap<string, IdText>;
  readonly see: ReadonlyMap<string, IdText>;
  /** The steps the save holds. */
  readonly ready: ReadonlyArray<Mine>;
  /** What stays of this Mate's own: every step, its lost ops taken out. */
  readonly mine: ReadonlyArray<Mine>;
  readonly theirs: ReadonlyArray<Theirs>;
  readonly dropped: ReadonlyArray<Theirs>;
  readonly lost: ReadonlyArray<{ readonly mine: Mine; readonly op: Op }>;
  /** What the folds took away now, by file, with what was known of it before. */
  readonly gone: ReadonlyMap<string, GonePlaces>;
} {
  const key = (step: { readonly seat: string; readonly file: string }) =>
    `${step.seat}\n${step.file}`;
  const lastAt = new Map<string, number>();
  for (const { step, at } of input.theirs)
    lastAt.set(key(step), Math.max(lastAt.get(key(step)) ?? -Infinity, at));
  const late = (one: Theirs) => lastAt.get(key(one.step))! + input.within <= input.now;
  const dropped = input.theirs.filter(late);
  const theirs = input.theirs.filter((one) => !late(one));
  const put = designOps({
    project: input.project,
    holds: new Map(),
    known: input.log,
    seat: input.seat,
    mine: input.mine.map(({ step }) => step),
    theirs: theirs.map(({ step }) => step),
    dropped: dropped.map(({ step }) => step),
    theme: input.theme,
    gone: (() => {
      const derived = goneOf([
        ...input.log,
        ...input.mine.map(({ step }) => step),
        ...input.theirs.map(({ step }) => step),
      ]);
      const all = new Map<string, GonePlaces>();
      for (const file of new Set([...input.gone.keys(), ...derived.keys()]))
        all.set(file, new Map([...(input.gone.get(file) ?? []), ...(derived.get(file) ?? [])]));
      return all;
    })(),
  });
  const same = (a: OpStep) => (b: OpStep) => a.clock === b.clock && a.file === b.file;
  const ready: Array<Mine> = [];
  const mine: Array<Mine> = [];
  const lost: Array<{ mine: Mine; op: Op }> = [];
  for (const one of input.mine) {
    const missed = new Set(put.lost.filter(({ step }) => same(one.step)(step)).map(({ op }) => op));
    for (const op of missed) lost.push({ mine: one, op });
    const ops = one.step.ops.filter((op) => !missed.has(op));
    if (ops.length === 0) continue;
    const kept = missed.size === 0 ? one : { ...one, step: { ...one.step, ops } };
    mine.push(kept);
    if (put.ready.some(same(one.step)) && !put.waiting.some(same(one.step))) ready.push(kept);
  }
  const gone = new Map(input.gone);
  for (const [file, places] of put.gone)
    gone.set(file, new Map([...(input.gone.get(file) ?? []), ...places]));
  return { save: put.save, see: put.see, ready, mine, theirs, dropped, lost, gone };
}

/** The `c:` names ops give that a page as it stands here does not hold: by the commit they name. */
export const unknownNames = (
  page: IdText,
  steps: ReadonlyArray<OpStep>,
): ReadonlyMap<string, ReadonlySet<Id>> => {
  const held = new Set(page.ids.values());
  const found = new Map<string, Set<Id>>();
  for (const { ops } of steps)
    for (const op of ops)
      renamedOp(op, (id) => {
        const named = /^c:(.+):\d+$/u.exec(id);
        if (named !== null && !held.has(id)) {
          const ids = found.get(named[1]!) ?? new Set<Id>();
          ids.add(id);
          found.set(named[1]!, ids);
        }
        return id;
      });
  return found;
};

/**
 * What another Mate calls `c:<commit>:<n>` is the element n of that commit's text, whoever read
 * the design first where: carried by likeness to the page as it stands here, it is the element
 * this Mate knows under its own name (SAVES-OPS.md §1). `texts`: by commit, the file it held.
 */
export const resolvedNames = (
  file: string,
  page: IdText,
  texts: ReadonlyMap<string, string>,
): ReadonlyMap<Id, Id> => {
  const names = new Map<Id, Id>();
  for (const [commit, text] of texts) {
    const carried = carriedIds(file, { text, ids: idsOf(text, commit) }, page.text, `~${commit}`);
    for (const [at, id] of carried) {
      const own = page.ids.get(at);
      if (own !== undefined && id.startsWith(`c:${commit}:`) && own !== id) names.set(id, own);
    }
  }
  return names;
};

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
 * Files this Mate made under a name another's save took meanwhile. A page goes, with every step
 * on it, to a free name (`home-2.html`), so both pages stand; one this Mate took away first and
 * made again keeps its name. `design.json` and the theme are one per design: made here too, they
 * add what this Mate wrote of them, entry by entry and token by token, to the project's.
 * `taken`: every name the project and the folder hold.
 */
export function namedApart(
  project: ReadonlyMap<string, IdText>,
  mine: ReadonlyArray<Mine>,
  taken: ReadonlySet<string>,
): { readonly mine: ReadonlyArray<Mine>; readonly renamed: ReadonlyMap<string, string> } {
  const names = new Set(taken);
  const renamed = new Map<string, string>();
  const joined = new Set<string>();
  mine.forEach(({ step }, at) => {
    if (!project.has(step.file) || renamed.has(step.file)) return;
    if (!step.ops.some((op) => op.op === "make")) return;
    const dropped = mine
      .slice(0, at)
      .some((one) => one.step.file === step.file && one.step.ops.some((op) => op.op === "drop"));
    if (dropped) return;
    if (!isPage(step.file)) {
      joined.add(step.file);
      return;
    }
    const name = freeName(step.file, names);
    names.add(name);
    renamed.set(step.file, name);
  });
  if (renamed.size === 0 && joined.size === 0) return { mine, renamed };
  return {
    mine: mine.map((one) => {
      const { step } = one;
      if (joined.has(step.file)) {
        const kind = designFileKind(step.file);
        const empty = kind === "manifest" ? "{}" : "";
        return {
          ...one,
          step: {
            ...step,
            ops: step.ops.flatMap((op) =>
              op.op === "make" && (kind === "manifest" || kind === "theme")
                ? fileOps(step.file, { text: empty, ids: new Map() }, op.text, step)
                : [op],
            ),
          },
        };
      }
      const name = renamed.get(step.file);
      return name === undefined
        ? one
        : {
            ...one,
            step: {
              ...step,
              file: name,
              ops: step.ops.map((op) => (op.op === "make" ? { ...op, file: name } : op)),
            },
          };
    }),
    renamed,
  };
}

/**
 * What a save's steps say it holds and its text does not: an addition of a held step not among
 * the save's ids, a page made that it lacks, one taken away that it still has. Every Mate trusts
 * a save's line of steps (`Design-Ops`), so a save that says it holds what it lacks is never
 * written: its steps would be counted in and lost.
 */
export const missedInSave = (
  save: ReadonlyMap<string, IdText>,
  ready: ReadonlyArray<Mine>,
): ReadonlyArray<{ readonly step: OpStep; readonly op: Op }> => {
  const all = ready
    .map(({ step }) => step)
    .toSorted((a, b) => a.clock - b.clock || (a.seat < b.seat ? -1 : a.seat > b.seat ? 1 : 0));
  /** What the steps leave of each id and file, the latest op on it deciding. */
  const stands = new Map<
    string,
    { readonly step: OpStep; readonly op: Op; readonly there: boolean }
  >();
  for (const step of all)
    for (const op of step.ops) {
      if (op.op === "insert" || op.op === "restore")
        stands.set(`${step.file}\n${op.id}`, { step, op, there: true });
      if (op.op === "delete")
        for (const id of op.ids) stands.set(`${step.file}\n${id}`, { step, op, there: false });
      if (op.op === "make" || op.op === "drop")
        stands.set(`${op.file}\n`, { step, op, there: op.op === "make" });
    }
  return [...stands].flatMap(([key, { step, op, there }]) => {
    const [file, id] = key.split("\n") as [string, string];
    const page = save.get(file);
    const holds = id === "" ? page !== undefined : new Set(page?.ids.values() ?? []).has(id);
    // A deletion the save still holds may have been taken back by another's saved step.
    return there && !holds ? [{ step, op }] : [];
  });
};
