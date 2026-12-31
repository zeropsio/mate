/**
 * A write of one design file as a step of ops on element ids (SAVES-OPS.md §5): diffed once, by
 * likeness, against the text with its ids it was made on, where nobody named its ops. Pure.
 *
 * Pictures and fonts are no texts: their "text" here is the name git gives their contents.
 */
import {
  type DesignBy,
  type DesignClash,
  type Principal,
  SessionSubject,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import type { NodeId, WordRun } from "@t3tools/shared/design/model";
import { kindOfTag } from "@t3tools/shared/design/thingKind";
import { type HoldsSaid, holdsSaid, holdsStep } from "@t3tools/shared/design/holds";
import { readDeclarations } from "@t3tools/shared/design/edit";
import { elementOrder, readScreen, writerKeyOf } from "@t3tools/shared/design/tree";
import { designFileKind, freeName, MANIFEST_FILE } from "@t3tools/shared/design/format";
import {
  applyOps,
  commitSeatOf,
  designOps,
  diffIds,
  diffOps,
  fileNow,
  fileOps,
  keysChanged,
  keyValueOf,
  withKey,
  pageMade,
  placedOf,
  saveText,
  type Id,
  type IdMap,
  idsOf,
  insertedIds,
  later,
  type IdText,
  type LostOp,
  madeIds,
  madeOn,
  meaningOf,
  namedIn,
  type Op,
  type OpStep,
  namedBy,
  parentsIn,
  savedSeatOf,
  seatKind,
  stampOf,
  standingOf,
  stepKey,
  undoOf,
  valueKeyOf,
  worksOn,
} from "@t3tools/shared/design/ops";
import { wordsIn } from "@t3tools/shared/design/words";

import type { DesignCopy, DesignRecord, Mine, Theirs } from "./designRecord.ts";
import { contentId, isDesignTextFile } from "./designFiles.ts";
import { saysAnew } from "./designWholeWrite.ts";
import { type DesignSaveRecord, saveHolds } from "./designSave.ts";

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
  const put = applyOps(file, before.text, before.ids, ops, stamp);
  if (put.text === after || put.ids.size === count) return put.ids;
  // Ops that do not give the page as written (their fold lost some of them): its elements are
  // called as the step's diff calls them, by ids it or an earlier step makes, never by ids of
  // their own that no step makes, on which a later step would wait for good.
  return diffIds(before, after, stamp);
}

/**
 * A version an agent read, with the steps it made since laid on: none where those took the page
 * away, so its next write of the page makes it again rather than changing what is gone.
 */
export const versionWithOwn = (
  file: string,
  version: IdText,
  later: ReadonlyArray<OpStep>,
): IdText | null => (later.length === 0 ? version : fileNow(file, version, later).file);

/** What stands of a page now, as a write is taken: whether it is there, and its things. */
export interface PageNow {
  readonly page: boolean;
  readonly has: (id: Id) => boolean;
  /** Its text with its ids, where known: what of the version read was changed since. */
  readonly text?: IdText | null;
}

/**
 * The write said on `on` keeping, of several things alike there whole, those changed since it was
 * read (`now`): where it takes one away and leaves an alike one nobody changed, it is that one that
 * goes. Alike whole, either is what the write says; only the changed one would lose somebody's work.
 */
const keptChanged = (
  file: string,
  { on, ops }: { readonly on: IdText; readonly ops: ReadonlyArray<Op> },
  now: IdText,
  after: string | null,
  stamp: Stamp,
): { readonly on: IdText; readonly ops: ReadonlyArray<Op> } => {
  const elements = (page: IdText) => {
    const tree = readScreen(page.text);
    return [...tree.nodes.values()]
      .filter((node) => node.id !== tree.body)
      .toSorted((a, b) => a.range[0] - b.range[0])
      .map((node, at) => ({
        id: page.ids.get(at)!,
        whole: page.text.slice(node.range[0], node.range[1]),
        end: node.range[1],
      }));
  };
  const read = elements(on);
  const there = new Map(elements(now).map((one) => [one.id, one.whole]));
  const gone = new Set(ops.flatMap((op) => (op.op === "delete" ? [op.id, ...op.ids] : [])));
  const changed = (at: number) =>
    there.has(read[at]!.id) && there.get(read[at]!.id) !== read[at]!.whole;
  /** An element and all it holds, by their places in `read`. */
  const inside = (at: number) => {
    const places = [at];
    while (read[places.at(-1)! + 1] !== undefined && read[places.at(-1)! + 1]!.end <= read[at]!.end)
      places.push(places.at(-1)! + 1);
    return places;
  };
  const ids = new Map(on.ids);
  const swapped = new Set<number>();
  for (const [at, one] of read.entries()) {
    if (!gone.has(one.id) || !changed(at) || swapped.has(at)) continue;
    const twin = read.findIndex(
      (other, place) =>
        place !== at &&
        !swapped.has(place) &&
        other.whole === one.whole &&
        !gone.has(other.id) &&
        there.has(other.id) &&
        !changed(place),
    );
    if (twin < 0) continue;
    const [mine, its] = [inside(at), inside(twin)];
    for (const [n, place] of mine.entries()) {
      ids.set(place, read[its[n]!]!.id);
      ids.set(its[n]!, read[place]!.id);
      swapped.add(place).add(its[n]!);
    }
  }
  if (swapped.size === 0) return { on, ops };
  const kept = { text: on.text, ids };
  return { on: kept, ops: fileOps(file, kept, after, stamp) };
};

/**
 * Of the texts a write may have been made on (oldest first), the one that explains it with the
 * fewest changes, with those changes: an agent that wrote a page whole from what it read takes away
 * nothing drawn since, brings back nothing deleted since, and where its own new thing looks like one
 * drawn since, both stand rather than one turned into the other. Of equals, a later one whose
 * changes all fall on what the earlier held (a move of a thing it saw, never a twin put in), then
 * the one that changes fewer things not its own (a deletion of what a reader saw is no change of it), then the one that
 * puts fewer in (what stands is not put in again), then the earliest. Where `seen` says what its
 * readers saw, a base whose changes would take away anything else is taken only where no other is:
 * nothing a reader never saw goes with a whole-page write.
 */
/**
 * Whether `it` is a base a write of `file` can be said on: a page's every element has its id. One
 * short of ids (a page made empty and filled by ops that did not fold, read so, in a record from
 * before) is none: a diff on it says changes on things it cannot name, ops with no id.
 */
const namesAll = (file: string, it: IdText): boolean =>
  !isPage(file) || idsOf(it.text, "count").size === it.ids.size;

/**
 * The pages a write of `file` may be said on: each that names all its elements, and in place of one
 * that does not, the page as the design holds it now (`standing`), with the design's ids, which a
 * copy is given at its next put-in anyway.
 */
export const basesNamed = (
  file: string,
  bases: ReadonlyArray<IdText | null>,
  standing: IdText | null,
): ReadonlyArray<IdText | null> =>
  bases.map((one) => (one === null || namesAll(file, one) ? one : standing));

/** The page an agent last read, where it names all its elements: else none to judge by. */
export const readNamed = (file: string, it: IdText | null): IdText | null =>
  it !== null && namesAll(file, it) ? it : null;

export function fewestChanges(
  file: string,
  texts: ReadonlyArray<IdText | null>,
  after: string | null,
  stamp: Stamp,
  /** What its readers saw: a base whose changes take away anything else is no base where another is. */
  seen?: { readonly has: (id: Id) => boolean },
  /** The writer's own things: by default, what the stamp's seat made. */
  own: (id: Id) => boolean = (id) => id.startsWith(`s:${stamp.seat}:`),
  /**
   * What stands of the page now: a base none of whose changes would land on it (a version from
   * before the page was taken away, or brought back under other ids) is no base where another
   * is. Some changes that do not land (a thing deleted since) leave a base as good as before.
   */
  now?: PageNow,
): { readonly on: IdText | null; readonly ops: ReadonlyArray<Op> } {
  type Base = { readonly on: IdText | null; readonly ops: ReadonlyArray<Op> };
  const count = (ops: ReadonlyArray<Op>, which: (op: Op) => boolean) => ops.filter(which).length;
  const others = (op: Op) =>
    op.op !== "insert" &&
    op.op !== "delete" &&
    op.op !== "drop" &&
    "id" in op &&
    !own(String(op.id));
  const inserts = (op: Op) => op.op === "insert";
  // An element's look changed is one change, however many classes it puts in and takes out: a box
  // moved (its old place's class out, the new one's in) costs no more than a box put in.
  const changes = (ops: ReadonlyArray<Op>) =>
    new Set(ops.map((op, at) => (op.op === "class" ? `class\n${op.id}` : at))).size;
  // Of equal changes, a later page whose changes all fall on things the earlier one held is the
  // base: the write saw those, so it moved one of them, never put in a twin beside it.
  const knownMove = (ops: ReadonlyArray<Op>, { on }: Base) => {
    if (on === null || ops.length === 0) return false;
    const held = new Set(on.ids.values());
    return ops.every((op) => op.op !== "insert" && "id" in op && held.has(String(op.id)));
  };
  const better = ({ ops }: Base, than: Base | null) =>
    than === null ||
    changes(ops) < changes(than.ops) ||
    (changes(ops) === changes(than.ops) &&
      (knownMove(ops, than) ||
        count(ops, others) < count(than.ops, others) ||
        (count(ops, others) === count(than.ops, others) &&
          count(ops, inserts) < count(than.ops, inserts))));
  const made = `s:${stamp.seat}:${String(stamp.clock)}:`;
  const lands = (op: Op) => {
    if (now === undefined) return true;
    if (op.op === "make") return !now.page;
    if (!now.page) return false;
    const named = [
      ...("id" in op && op.op !== "insert" && op.op !== "restore" ? [op.id] : []),
      ...("parent" in op ? [op.parent] : []),
    ];
    return named.every(
      (id) => typeof id !== "string" || id === "body" || id.startsWith(made) || now.has(id),
    );
  };
  // A version the write keeps nothing of (an empty page, or one it takes away whole) proves nothing
  // of what its writer read: no base where one it keeps something of is, however few its changes.
  const keeps = (on: IdText, ops: ReadonlyArray<Op>) => {
    const gone = new Set(ops.flatMap((op) => (op.op === "delete" ? [op.id, ...op.ids] : [])));
    return [...on.ids.values()].some((id) => !gone.has(id));
  };
  const every = texts.map((on) => ({ on, ops: fileOps(file, on, after, stamp) }));
  const kept = every.filter(({ on, ops }) => on === null || keeps(on, ops));
  const all = kept.length > 0 ? kept : every;
  const landing = all.filter(({ ops }) => ops.length === 0 || ops.some(lands));
  let best: Base | null = null;
  let safe: Base | null = null;
  for (const base of landing.length > 0 ? landing : all) {
    if (better(base, best)) best = base;
    if (seen === undefined) continue;
    const unseen = base.ops.some(
      (op) =>
        (op.op === "delete" || op.op === "drop") && (op.ids ?? []).some((id) => !seen.has(id)),
    );
    if (!unseen && better(base, safe)) safe = base;
  }
  const chosen = safe ?? best;
  if (chosen === null) return { on: null, ops: fileOps(file, null, after, stamp) };
  return chosen.on === null || now?.text == null
    ? chosen
    : keptChanged(file, { on: chosen.on, ops: chosen.ops }, now.text, after, stamp);
}

/**
 * What the last take of a writer kept of what it left out, which its write names again: things the
 * writer was given (made at or before `given`, its copy's last put-in; for a write in the design's
 * folder, the newest thing its base holds), that its write left out, that stand on the page by tag
 * and its writer's name once, while the write names them again once. `until`: what it was given up
 * to, to fold the page as it was given it (`writtenAgain`). Null where there is none.
 */
export function keptLeftOut(
  file: string,
  base: IdText | null,
  standing: IdText | null,
  after: string | null,
  given?: number,
): { readonly until: number; readonly ids: ReadonlyArray<Id> } | null {
  if (base === null || standing === null || after === null || !isPage(file)) return null;
  const clockOf = (id: Id) => {
    const made = /^s:.+:(\d+):\d+$/u.exec(id);
    return made === null ? (id.startsWith("c:") ? 0 : null) : Number(made[1]);
  };
  const baseIds = new Set(base.ids.values());
  const until =
    given ??
    Math.max(0, ...[...baseIds].flatMap((id) => (clockOf(id) === null ? [] : [clockOf(id)!])));
  const keysOf = (text: string) => {
    const tree = readScreen(text);
    return elementOrder(tree).map((node) => writerKeyOf(tree.nodes.get(node)!));
  };
  const [was, now, then] = [keysOf(base.text), keysOf(standing.text), keysOf(after)];
  const times = (keys: ReadonlyArray<string | null>, key: string) =>
    keys.filter((one) => one === key).length;
  const ids = now.flatMap((key, at) => {
    const id = standing.ids.get(at);
    if (key === null || id === undefined || baseIds.has(id)) return [];
    const made = clockOf(id);
    return made !== null &&
      made <= until &&
      times(now, key) === 1 &&
      times(was, key) === 0 &&
      times(then, key) === 1
      ? [id]
      : [];
  });
  return ids.length === 0 ? null : { until, ids };
}

/**
 * A write said again on what the last take of its writer kept (`keptLeftOut`): on its base with those
 * things in it as the writer was given them (`given`, the page folded up to `until`), so the same
 * diff and pin as a page pair them with the write's: each moves where the write puts it and takes
 * what the write changed of it, never put in a second time beside it; what a person did in it since
 * is no change of the write's and stands untouched. `seen`: those things and all they held as
 * given, looked at for taking away by the write that gives their insides anew. Null where the
 * given page does not hold one of them (a log that no longer reaches back): the write as it is.
 */
export function writtenAgain(
  file: string,
  base: IdText,
  given: IdText | null,
  kept: ReadonlyArray<Id>,
  after: string,
  stamp: Stamp,
): { readonly on: IdText; readonly ops: ReadonlyArray<Op>; readonly seen: ReadonlySet<Id> } | null {
  if (given === null) return null;
  const tree = readScreen(given.text);
  const order = elementOrder(tree);
  const baseIds = new Set(base.ids.values());
  const idOf = (node: NodeId | null) => {
    if (node === null || node === tree.body) return "body";
    const id = given.ids.get(order.indexOf(node));
    return id !== undefined && baseIds.has(id) ? id : undefined;
  };
  const seen = new Set<Id>();
  const restores: Array<Op> = [];
  for (const id of kept) {
    const at = [...given.ids].find(([, one]) => one === id)?.[0];
    if (at === undefined) return null;
    const node = order[at]!;
    const element = tree.nodes.get(node)!;
    const inside = order.filter(
      (one) =>
        tree.nodes.get(one)!.range[0] >= element.range[0] &&
        tree.nodes.get(one)!.range[1] <= element.range[1],
    );
    const ids = inside.map((one) => given.ids.get(order.indexOf(one))!);
    for (const one of ids) seen.add(one);
    const holder = idOf(element.parent);
    const siblings = element.parent === null ? [] : tree.nodes.get(element.parent)!.children;
    const before = siblings
      .slice(0, siblings.indexOf(node))
      .map((one) => idOf(one))
      .findLast((one) => one !== undefined && one !== "body");
    restores.push({
      op: "restore",
      id,
      was: given.text.slice(element.range[0], element.range[1]),
      ids,
      parent: holder ?? "body",
      after: holder === undefined ? null : (before ?? null),
    });
  }
  const on = fileNow(file, base, [{ ...stamp, file, ops: restores }]).file;
  if (on === null || kept.some((id) => ![...on.ids.values()].includes(id))) return null;
  return { on, ops: fileOps(file, on, after, stamp), seen };
}

/** A save as one commit holds it. */
export interface SaveRead {
  readonly sha: string;
  /** The Mate that made it; none: from outside. */
  readonly mate?: string | undefined;
  /** By seat and file, the highest counter of that seat's steps it holds. */
  readonly holds?: DesignSaveRecord["holds"];
  /** The ids of the pages and parts it changed, and of those it made again as they were. */
  readonly ids?: Readonly<Record<string, ReadonlyArray<Id>>> | undefined;
  /** The files it changed: what each holds then, null for taken away. */
  readonly changed: ReadonlyMap<string, string | null>;
  /** The steps it carries whole (a save of a Mate's): each known by its own stamp. */
  readonly steps?: ReadonlyArray<OpStep> | undefined;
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
          ...op.from,
          parent: rename(op.from.parent),
          after: op.from.after === null ? null : rename(op.from.after),
        },
      };
    // A part inside the root stands in an element, after one; one outside it names other parts.
    case "outer":
      return op.parent === undefined
        ? op
        : {
            ...op,
            parent: rename(op.parent),
            ...(typeof op.after === "string" ? { after: rename(op.after) } : {}),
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
 * Of steps heard live, which a save carries under the name their page has now (`saved`): a page
 * its Mate named apart before it saved comes with its make by the same stamp and text under the new
 * name, and each step of that Mate heard on the old name that is carried by its stamp on the new one
 * is that step. One not carried waits for its own save as any.
 */
export const carriedUnder = (
  heard: ReadonlyArray<OpStep>,
  saved: ReadonlyArray<OpStep>,
): ((step: OpStep) => boolean) => {
  const makeText = (step: OpStep) => step.ops.find((op) => op.op === "make")?.text;
  const keys = new Set(saved.map(stepFileKey));
  const movedTo = new Map<string, string>();
  for (const step of heard) {
    const text = makeText(step);
    if (text === undefined) continue;
    const there = saved.find(
      (one) =>
        one.seat === step.seat &&
        one.clock === step.clock &&
        one.file !== step.file &&
        makeText(one) === text,
    );
    if (there !== undefined) movedTo.set(`${step.seat}\n${step.file}`, there.file);
  }
  return (step) => {
    const to = movedTo.get(`${step.seat}\n${step.file}`);
    return to !== undefined && keys.has(stepFileKey({ ...step, file: to }));
  };
};

/**
 * A save that carries its steps (SAVES-OPS.md §6c): the project is its text with the ids it names,
 * and it holds its steps by their own stamps, those heard here live and those never heard alike;
 * nothing is worked out from the text. Where the carried steps on what stood before do not give
 * its text with its ids, those stand and the file is said (`unlike`); no step is made up for it.
 */
const carriedSave = (
  input: {
    readonly project: ReadonlyMap<string, IdText>;
    readonly save: SaveRead;
    readonly steps: ReadonlyArray<OpStep>;
    readonly log: ReadonlyArray<OpStep>;
  },
  carried: ReadonlyArray<OpStep>,
  holds: (step: OpStep) => boolean,
): {
  readonly project: ReadonlyMap<string, IdText>;
  readonly held: ReadonlyArray<OpStep>;
  readonly logged: ReadonlyArray<OpStep>;
  readonly unlike: ReadonlyArray<string>;
} => {
  const { save } = input;
  const carriedKeys = new Set(carried.map(stepFileKey));
  const carriedMoved = carriedUnder(input.steps, carried);
  const held = input.steps
    .filter((step) => carriedKeys.has(stepFileKey(step)) || carriedMoved(step) || holds(step))
    .toSorted((a, b) => a.clock - b.clock);
  const logKeys = new Set(input.log.map(stepFileKey));
  // What it holds is logged, carried or not: a step known here its book claims and an earlier save
  // carried, unread here, is saved all the same, never dropped from the record. One heard under the
  // name its page had before is logged as carried, under the new one.
  const logged = [
    ...carried,
    ...held.filter((step) => !carriedKeys.has(stepFileKey(step)) && !carriedMoved(step)),
  ].filter((step) => !logKeys.has(stepFileKey(step)));
  const project = new Map(input.project);
  const unlike: Array<string> = [];
  for (const [file, after] of save.changed) {
    const before = project.get(file) ?? null;
    if (after === null) {
      project.delete(file);
      continue;
    }
    const said = save.ids?.[file];
    const ids: IdMap = !isPage(file)
      ? new Map()
      : said !== undefined && said.length === idsOf(after, "count").size
        ? new Map(said.map((id, at) => [at, id] as const))
        : carriedIds(file, before, after, save.sha);
    project.set(file, { text: after, ids });
    const own = carried.filter((step) => step.file === file);
    if (own.length === 0) continue;
    // Folded as its saver folded it: with what the saves before it hold (`putTogether`).
    const savedBefore = input.log.filter(
      (step) => step.file === file && !carriedKeys.has(stepFileKey(step)),
    );
    const heldBefore = new Set(savedBefore.map(stepFileKey));
    const folded = saveText(file, before, savedBefore, own, (step) =>
      heldBefore.has(stepFileKey(step)),
    );
    const same = folded?.text === after && [...ids].every(([at, id]) => folded.ids.get(at) === id);
    if (!same) unlike.push(file);
  }
  // A page taken away and made again as it was: no text of the save's changed, its elements did.
  for (const [file, said] of Object.entries(save.ids ?? {})) {
    const stands = save.changed.has(file) ? undefined : project.get(file);
    if (stands !== undefined && said.length === idsOf(stands.text, "count").size)
      project.set(file, {
        text: stands.text,
        ids: new Map(said.map((id, at) => [at, id] as const)),
      });
  }
  return { project, held, logged, unlike };
};

/**
 * The project as a save left it, with its ids, and the steps known here it holds: those of its
 * Mate up to the counter it names per file (SAVES-OPS.md §1). The ids are those the save says,
 * else carried by likeness (`carriedIds`). What the held steps do not explain is diffed once for
 * the order of values, a step at the save's counter, its ids renamed to the save's. A commit from
 * outside names no counter: it comes right after the saved steps, which every Mate holds alike,
 * never at a counter of this Mate's own, and the design's counter (`clock`) goes past it.
 */
export function takeSave(input: {
  readonly project: ReadonlyMap<string, IdText>;
  readonly save: SaveRead;
  /** Steps known here no save held yet: this Mate's own and the others' heard live. */
  readonly steps: ReadonlyArray<OpStep>;
  /** The saved steps known here: an undo in the save may name one. */
  readonly log: ReadonlyArray<OpStep>;
  /** The highest step counter seen in the design. */
  readonly clock: number;
}): {
  readonly project: ReadonlyMap<string, IdText>;
  /** Of `steps`, those the save holds. */
  readonly held: ReadonlyArray<OpStep>;
  /** What the save is known to hold, as steps: `held` and what was diffed. */
  readonly logged: ReadonlyArray<OpStep>;
  /** Files whose carried steps, put on what stood before, do not give the save's page: it stands. */
  readonly unlike?: ReadonlyArray<string>;
  /** The highest step counter seen once it is taken in: a step drawn next stands after it. */
  readonly clock: number;
} {
  const { save } = input;
  const holds = (step: OpStep) => saveHolds(save, step);
  const heldClock = Math.max(
    input.clock,
    ...Object.values(save.holds ?? {}).flatMap((files) => Object.values(files)),
  );
  if (save.steps !== undefined)
    return { ...carriedSave(input, save.steps, holds), clock: heldClock };
  const outside = Math.max(0, ...input.log.map(({ clock }) => clock)) + 1;
  const held = input.steps.filter(holds).toSorted((a, b) => a.clock - b.clock);
  const project = new Map(input.project);
  const logged: Array<OpStep> = [...held];
  for (const [file, after] of save.changed) {
    const own = held.filter((step) => step.file === file);
    const clocks = Object.values(save.holds ?? {}).flatMap((files) =>
      files[file] === undefined ? [] : [files[file]],
    );
    const clock = clocks.length === 0 ? undefined : Math.max(...clocks);
    // What it holds that was not heard here is judged at the highest counter it names.
    const stamp: Stamp =
      save.mate === undefined || clock === undefined
        ? { seat: commitSeatOf(save.sha), clock: outside }
        : { seat: savedSeatOf(save.mate, save.sha), clock };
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
    const inLog = new Set(input.log.map(stepFileKey));
    const put =
      own.length === 0
        ? before
        : saveText(file, before, input.log, own, (step) => inLog.has(stepFileKey(step)));
    const rest = fileOps(file, put, after, stamp);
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
  // Past it by one more each time: a log cut to its day may place it lower here than elsewhere.
  const byHand = logged.some(({ seat }) => seat.startsWith(commitSeatOf(save.sha)));
  return { project, held, logged, clock: byHand ? Math.max(heldClock, outside) + 1 : heldClock };
}

/** An op of this Mate's own that found no place; `by`: the step that took its thing away, if any. */
export interface LostHere {
  readonly mine: Mine;
  readonly op: Op;
  readonly by?: { readonly seat: string; readonly clock: number };
  /** An undo whose thing `by` keeps standing, as the fold has it (`LostOp.kept`). */
  readonly kept?: "saved" | "unsaved";
  /** Told because `by` changed (`both`) or deleted (`gone`) it after her, saved or not. */
  readonly after?: "both" | "gone";
  /** An undo not taken back because its thing is not there now, `by` having deleted it. */
  readonly gone?: true;
  /** An undo not taken back because `by` changed the words of this line around its thing. */
  readonly line?: Id;
  /** Her typing's words gave way to `by`'s on the same line (`LostOp.over`): changed, not deleted. */
  readonly over?: true;
  /** Its thing was made by another Mate's step let go here unsaved (`unsaved`), by `madeBy`'s hand. */
  readonly unsaved?: { readonly madeBy?: DesignBy };
  /**
   * The thing told of where it is not the op's own: what a deletion took (its piece's first
   * element), or a thing her insert, page or restore brought in beside its own.
   */
  readonly id?: Id;
}

/** How long a person's step on a thing stays hers to be told of: as long as a canvas held its work. */
export const AFTER_MS = 10 * 60_000;
/**
 * How long after its last step on a file was logged here a seat's saved steps are still said in
 * what a text holds: far past the longest a canvas keeps a step apart (its own until answered,
 * seconds; another's until let go, 45 s), so every seat a canvas may still fold is named, and a
 * design worked on for weeks names only its seats of late.
 */
export const HOLDS_SAID_MS = 10 * 60_000;

/**
 * What the project's saves hold, by seat and file: a counter every step of that seat on that file
 * up to which is in the project's text, the latest of their steps known here (the log) below the
 * first of them known unsaved (`unsaved`: a step that waits, while a later one was saved). The
 * log's steps above it (`above`) are held by their own stamp.
 */
export const logBook = (
  log: ReadonlyArray<OpStep>,
  unsaved: ReadonlyArray<OpStep> = [],
): {
  readonly book: ReadonlyMap<string, ReadonlyMap<string, number>>;
  readonly above: ReadonlyArray<OpStep>;
} => {
  const key = (step: OpStep) => `${step.seat}\n${step.file}`;
  const first = new Map<string, number>();
  for (const step of unsaved)
    first.set(key(step), Math.min(first.get(key(step)) ?? Infinity, step.clock));
  const book = new Map<string, Map<string, number>>();
  const above: Array<OpStep> = [];
  for (const step of log) {
    if (step.clock > (first.get(key(step)) ?? Infinity)) {
      above.push(step);
      continue;
    }
    const files = book.get(step.seat) ?? new Map<string, number>();
    files.set(step.file, Math.max(files.get(step.file) ?? -Infinity, step.clock));
    book.set(step.seat, files);
  }
  return { book, above };
};

/** Of `file`, per seat `said` names, the counter up to which the saves hold its steps. */
export const savedUpTo = (
  book: ReadonlyMap<string, ReadonlyMap<string, number>>,
  file: string,
  said: (seat: string) => boolean,
): ReadonlyMap<string, number> =>
  new Map(
    [...book].flatMap(([seat, files]) => {
      const to = files.get(file);
      return to === undefined || !said(seat) ? [] : [[seat, to] as const];
    }),
  );

/** A step as it comes to a Mate: whose hand, and when it was taken here. */
export interface CameStep {
  readonly step: OpStep;
  readonly by?: DesignBy;
  readonly at: number;
}

/** The files where a come step names what a step one of `own`'s undos names put in. */
export const filesKeptByCome = (
  came: ReadonlyArray<OpStep>,
  own: ReadonlyArray<Mine>,
): ReadonlySet<string> => {
  const files = new Set<string>();
  if (came.length === 0) return files;
  const undone = new Set<string>();
  for (const { step } of own)
    for (const op of step.ops) if (op.op === "undo") undone.add(`${step.file}\n${stepKey(op.of)}`);
  if (undone.size === 0) return files;
  // The lines an undone typing of this Mate's own wrote: another's typing come on one of them may
  // keep her undo from taking hold (D9's 71242: Ben typed over Ana's words, her undo was saved
  // first, and she was never told it did not come back).
  const typedOn = new Set(
    own.flatMap(({ step }) =>
      undone.has(`${step.file}\n${stepKey(step)}`)
        ? step.ops.flatMap((op) =>
            op.op === "runs" || op.op === "text" ? [`${step.file}\n${op.id}`] : [],
          )
        : [],
    ),
  );
  // What it works on, and what its words of a line name (`namedIn`), by the step that made it.
  for (const step of came) {
    for (const id of [...worksOn(step), ...step.ops.flatMap(namedIn)])
      if (undone.has(`${step.file}\n${stepKey(stampOf(id))}`)) files.add(step.file);
    for (const op of step.ops)
      if ((op.op === "runs" || op.op === "text") && typedOn.has(`${step.file}\n${op.id}`))
        files.add(step.file);
  }
  return files;
};

/**
 * Undos of this Mate's own seats that a step come in a save keeps from taking hold since, made
 * before the undo and heard after it (`heldOf`): told by that step, as an undo is at its own take
 * where the step came first. A step heard live tells nothing until a save holds it: its Mate may
 * still let it go. Only undos whose step put in what a come step names are looked at; only then is
 * their page folded (`fold`), once per file. An undo held by an earlier step was told by that one.
 */
export const keptByCome = (
  came: ReadonlyArray<OpStep>,
  /** This Mate's own steps, saved or not. */
  own: ReadonlyArray<Mine>,
  fold: (file: string) => ReadonlyArray<LostOp>,
): ReadonlyArray<LostHere> => {
  const files = filesKeptByCome(came, own);
  if (files.size === 0) return [];
  const cameKeys = new Set(came.map(stepFileKey));
  const ownBy = new Map(own.map((one) => [stepFileKey(one.step), one] as const));
  return [...files].flatMap((file) =>
    fold(file).flatMap((lost): ReadonlyArray<LostHere> => {
      const mine = ownBy.get(stepFileKey(lost.step));
      if (
        lost.op.op !== "undo" ||
        lost.kept === undefined ||
        lost.by === undefined ||
        mine === undefined ||
        !cameKeys.has(stepFileKey({ ...lost.by, file }))
      )
        return [];
      return [
        { mine, op: lost.op, by: lost.by, ...(lost.line === undefined ? {} : { line: lost.line }) },
      ];
    }),
  );
};

/** A design's steps as this Mate heard them, by file: what `changedAfter` keeps between two looks. */
export type LastSteps = Map<string, FileHeard>;

/** One op of a step on one thing, at its place in the order. */
interface Heard {
  readonly came: CameStep;
  readonly mine: Mine;
  readonly op: Op;
  /** Its place among its step's ops. */
  readonly place: number;
  /**
   * What it does to the thing: what of it it sets (`aspectOf`), `made` it makes it or brings it
   * back (an insert, a page's make or a restore, for every element it brings in), `gone` it
   * deletes it, `drop` its page goes.
   */
  readonly does: string;
  /** Her words, standing again by this later op that set them back exactly (`carriedBack`). */
  readonly carried?: Heard;
}

/** A thing's ops in the order, and what stood on it after the last of them. */
interface Thing {
  readonly id: Id;
  readonly heard: Array<Heard>;
  /** The last op standing on each aspect since it was made or came back. */
  readonly last: Map<string, Heard>;
  /** The deletion that took it, while nothing brought it back. */
  gone: Heard | null;
  /**
   * By person, the newest of what she is to be told of it, and what makes it one loss: her op
   * (`lossKey`), and the step that changed or deleted it, to her. Either told is told.
   */
  readonly notes: Map<
    string,
    {
      readonly lost: LostHere;
      readonly once: readonly [string, string];
      /** The step that changed or deleted it. */
      readonly doer: Heard;
    }
  >;
  /** The latest arrival among its ops. */
  newest: number;
  /** The latest person's op played on each aspect: whose words a later op may set back. */
  readonly hers: Map<string, Heard>;
}

/** A file's steps as heard: by thing, the drops of the page, and what each undo names. */
interface FileHeard {
  readonly things: Map<string, Thing>;
  /** The page's drops, in the order. */
  readonly drops: Array<Heard>;
  /** By step (`seat:clock`): the step, when it came, the things its ops touch, the steps its undos name. */
  readonly steps: Map<
    string,
    {
      readonly step: OpStep;
      readonly at: number;
      readonly things: Set<string>;
      readonly names: Set<string>;
      drops: boolean;
    }
  >;
  /** By step (`seat:clock`): the undo ops naming it, and the places of its ops each keeps. */
  readonly undos: Map<
    string,
    Array<{ readonly by: string; readonly place: number; readonly keep: ReadonlySet<number> }>
  >;
  /** The arrival at which the old was last let go. */
  swept: number;
  /** The fold's answer for the steps heard, until another is heard. */
  standing: ((step: OpStep, place: number) => boolean) | null;
  /** The same of its steps with an undo alone: enough for an op that brings nothing (`brings`). */
  undone: ((step: OpStep, place: number) => boolean) | null;
  /** The steps an undo names that bring something (`brings`): another's work may keep them. */
  readonly watched: Set<string>;
  /** By op (`seat:clock`, place) of those: whether it stood when last asked. */
  readonly held: Map<string, boolean>;
}

/**
 * An op another's later work can keep standing though an undo names it: a make or an insert
 * (`heldOf`), or a page's drop a later make took over.
 */
const brings = (op: Op) => op.op === "make" || op.op === "insert" || op.op === "drop";

/**
 * What of an element an op sets, by the fold's own key of a value: a property at its width, its
 * words, its place, its making; null for none.
 */
const aspectOf = (op: Op): string | null => {
  switch (op.op) {
    // An agent's inline declaration is the look the canvas sets by a style op.
    case "attr":
      return op.name.startsWith("style:")
        ? valueKeyOf({
            op: "style",
            id: "",
            prop: op.name.slice("style:".length),
            from: op.from,
            to: op.to,
            add: [op.name],
            drop: [],
          })
        : valueKeyOf({ ...op, id: "" });
    case "style":
    case "class":
    case "text":
    case "runs":
      return valueKeyOf({ ...op, id: "" });
    case "move":
      return "place";
    case "insert":
    case "restore":
      return "made";
    default:
      return null;
  }
};

/**
 * Of a fold's losses, those that may be told now: one whose step was taken in here within its while
 * (`AFTER_MS`), or an undo whose holder a save took within it (`kept` "saved"): its while counts
 * from the later of the two, so a holder saved long after the undo is still told when it comes.
 * A holder's time in the log is its save's where it first came with a save, and where it was heard
 * live its save follows within `OTHERS_SAVE_WITHIN_MS` or it is let go and comes with a later save.
 * Older ones tell nobody any more, so a told loss, kept as told for that while, is told once.
 */
export const lossesToTellNow = (
  lost: ReadonlyArray<LostHere>,
  /** When each logged step was taken in here, by `stepFileKey`; a step not logged is now. */
  takenAt: ReadonlyMap<string, number>,
  now: number,
): ReadonlyArray<LostHere> =>
  lost.filter(({ mine, by, kept }) => {
    const undoAt = takenAt.get(stepFileKey(mine.step)) ?? now;
    const holderAt =
      kept === "saved" && by !== undefined
        ? (takenAt.get(stepFileKey({ ...by, file: mine.step.file })) ?? now)
        : undoAt;
    return Math.max(undoAt, holderAt) + AFTER_MS > now;
  });

/**
 * A loss of one op as it is told once: its step (`stepFileKey`), its place in it, and whether it is
 * a change of it after hers (`both`); a deletion of it, or no place for it, is the same loss.
 */
export const lossKey = (
  step: { readonly seat: string; readonly clock: number; readonly file: string },
  place: number,
  both: boolean,
): string => `${stepFileKey(step)}\n${String(place)}${both ? "\nboth" : ""}`;

/**
 * A person at the Mate a step of hers was made at (its seat's Mate part): what she is told is
 * told there, so her work at two Mates is two losses, one at each.
 */
const seatOf = (person: string, step: { readonly seat: string }) =>
  `${person}\n${step.seat.split(".")[0]!}`;

/**
 * A loss of a thing as it is told once to a person at one Mate (`seatOf`): the thing, her, the step that changed or
 * deleted it, and how. However many of her ops on it went, and by whichever path it is found.
 */
export const thingLossKey = (
  file: string,
  thing: Id,
  person: string,
  by: { readonly seat: string; readonly clock: number },
  after: "both" | "gone",
): string => [file, thing, person, stepKey(by), after].join("\n");

/**
 * Of this Mate's own ops that found no place, those not told yet, each then told: one loss each,
 * and one a thing, a person and the step that took it away, also when two of her ops on it went
 * or `changedAfter` told it already. One that found no place because it names what a step not
 * heard here made (`heard`, by stamp: a Mate started anew hears the others' unsaved steps again
 * a moment later; a canvas saw it over the room before its maker's Mate told it here), the thing
 * it goes into or beside alike, is no loss yet: it is told once that step is heard and it still
 * finds none.
 */
export const untoldLost = (
  lost: ReadonlyArray<LostHere>,
  told: Set<string>,
  heard: (stamp: { readonly seat: string; readonly clock: number }) => boolean,
): Array<LostHere> =>
  lost.filter(({ mine, op, by, over }) => {
    if (
      by === undefined &&
      namedBy(op).some((id) => {
        const made = stampOf(id);
        return Number.isFinite(made.clock) && !heard(made);
      })
    )
      return false;
    const keys = [lossKey(mine.step, mine.step.ops.indexOf(op), false)];
    if (by !== undefined && mine.by?.kind === "person" && "id" in op)
      keys.push(
        thingLossKey(
          mine.step.file,
          op.id,
          seatOf(mine.by.id, mine.step),
          by,
          over === true ? "both" : "gone",
        ),
      );
    if (keys.some((key) => told.has(key))) return false;
    for (const key of keys) told.add(key);
    return true;
  });

/** Two steps in the order, the fold's (`later`): by clock, then seat. */
const stepOrder = (
  one: { readonly seat: string; readonly clock: number },
  other: { readonly seat: string; readonly clock: number },
) => (later(one, other) ? 1 : later(other, one) ? -1 : 0);

/** Two ops in the order: by their steps, then their places in a step. */
const inOrder = (one: Heard, other: Heard) =>
  stepOrder(one.mine.step, other.mine.step) || one.place - other.place;

/**
 * Whether the op at `place` of `step` is taken back, as the fold has it (`standingOf`): an op no
 * undo names stands; else the fold answers, worked out once for the steps heard: of them all for
 * an op another's work may keep (`brings`), of those with an undo for any other.
 */
const takenBack = (file: FileHeard, step: OpStep, place: number): boolean => {
  if (!file.undos.has(stepKey(step))) return false;
  const all = () => [...file.steps.values()].map((one) => one.step);
  if (brings(step.ops[place]!)) {
    file.standing ??= standingOf(all());
    return !file.standing(step, place);
  }
  file.undone ??= standingOf(all().filter((one) => one.ops.some((op) => op.op === "undo")));
  return !file.undone(step, place);
};

/** Puts `one` in the order of `into`, from the end, where what comes late mostly belongs. */
const putInOrder = (into: Array<Heard>, one: Heard) => {
  let at = into.length;
  while (at > 0 && inOrder(into[at - 1]!, one) > 0) at -= 1;
  into.splice(at, 0, one);
};

/**
 * Her op `was` on a thing, and `doer`, another's op that changed it later in the order
 * (`both`) or the deletion that took it, before or after hers (`gone`): whether she is told.
 * Later in the order is the replay's own (`inOrder`), the fold's: a step of the same counter as
 * hers saw nothing of hers either, and where it comes after hers its value stands over hers.
 */
const tells = (
  doer: Heard,
  was: Heard,
  after: "both" | "gone",
  { mate, now }: Hearing,
): boolean => {
  const { by: who, at } = doer.came;
  const { step } = doer.mine;
  const hers = was.mine.by;
  // Another Mate's agent (a step of its own seat) is nobody she talks to: never her own, unless
  // at the Mate she did it at.
  const agent =
    who === undefined
      ? seatKind(step.seat) === "person"
        ? null
        : step.seat
      : who.kind === "mate"
        ? who.id
        : null;
  return !(
    // Taken in here longer than its while ago: put in order only, also after a start.
    now - at > AFTER_MS ||
    hers?.kind !== "person" ||
    // An agent's write of a page its conversation never read is told as such (`anewHeard`).
    (agent !== null && step.unread !== undefined) ||
    // Her own other tab is her own seat; her deletion at another Mate takes what that seat holds
    // and is told there (her change there is not).
    (who?.kind === "person"
      ? who.id === hers.id && (after === "both" || who.mate === hers.mate)
      : agent === null || agent === mate || agent === hers.mate) ||
    at - was.came.at > AFTER_MS
  );
};

/** Who hears the steps and when: this Mate's id (its own agent is silent) and its time now. */
interface Hearing {
  readonly mate: string;
  readonly now: number;
}

/** One op played on what stood on its thing: what it sets stands, and whom it tells. */
const play = (thing: Thing, one: Heard, hearing: Hearing) => {
  const note = (doer: Heard, was: Heard, after: "both" | "gone") => {
    const hers = was.mine.by;
    if (!tells(doer, was, after, hearing) || hers?.kind !== "person") return;
    // Told of this thing; of what one deletion took, of each of hers outermost (`changedAfter`).
    const told = thing.id;
    const own = "id" in was.op && was.op.id === told;
    const seat = seatOf(hers.id, was.mine.step);
    // Her words set back by a later op are a change of hers again: told anew, once.
    const set = was.carried ?? was;
    thing.notes.set(seat, {
      lost: {
        mine: was.mine,
        op: was.op,
        by: { seat: doer.mine.step.seat, clock: doer.mine.step.clock },
        after,
        ...(own ? {} : { id: told }),
      },
      once: [
        `${lossKey(set.mine.step, set.place, after === "both")}${own ? "" : `\n${told}`}`,
        thingLossKey(was.mine.step.file, thing.id, seat, doer.mine.step, after),
      ],
      doer,
    });
  };
  switch (one.does) {
    case "drop":
      thing.last.clear();
      thing.hers.clear();
      thing.gone = null;
      return;
    case "gone":
      if (thing.gone !== null) return;
      for (const was of thing.last.values()) note(one, was, "gone");
      thing.last.clear();
      thing.hers.clear();
      thing.gone = one;
      return;
    case "made":
      thing.gone = null;
      thing.last.set(one.does, one);
      return;
  }
  // A deletion stands against any change, whichever came first: what comes after it is gone too.
  if (thing.gone !== null) {
    note(thing.gone, one, "gone");
    return;
  }
  const was = thing.last.get(one.does);
  if (was !== undefined) note(one, was, "both");
  // A page written whole says a look class by class: her token taken off is her look changed.
  const { op } = one;
  if (op.op === "class" && !op.to)
    for (const look of thing.last.values())
      if (look.op.op === "style" && look.op.add.includes(op.name)) note(one, look, "both");
  // Words a write sets back exactly as a person's latest on it (a whole write from an older copy)
  // are hers again, so the next change of them tells her; words she replaced since are not.
  const hers = thing.hers.get(one.does);
  const back = one.mine.by?.kind !== "person" && hers !== undefined && carriedBack(hers.op, op);
  thing.last.set(one.does, back ? { ...hers, carried: one } : one);
  if (one.mine.by?.kind === "person") thing.hers.set(one.does, one);
};

/**
 * Whether `later` sets back exactly the words `hers` set: a heading's or a line's, read plain, of
 * two words and eight letters at least. Shorter words ("OK", "0") are anybody's: a line naming
 * her for them would more likely be false than true, so they tell nobody, as before.
 */
const carriedBack = (hers: Op, later: Op): boolean => {
  const plain = (op: Op) =>
    op.op === "text"
      ? (op.to ?? "").replace(/\s+/gu, " ").trim()
      : op.op === "runs"
        ? wordsOf(op.to)
        : null;
  const words = plain(hers);
  return (
    words !== null &&
    words === plain(later) &&
    words.split(" ").length >= 2 &&
    words.replaceAll(" ", "").length >= 8
  );
};

/**
 * Of what the deletion `doer` took, the things it tells `person` of (a note of hers by it), each
 * not inside another of them: by the deleted piece's own shape.
 */
const outermostOf = (file: FileHeard, doer: Heard, person: string): ReadonlySet<Id> => {
  const { op } = doer;
  if (op.op !== "delete") return new Set();
  const ids = op.ids.length > 0 ? op.ids : [op.id];
  const hers = new Set(
    [op.id, ...ids].filter((id) => {
      // The same op of the same step: one object, wherever it is heard.
      return file.things.get(id)?.notes.get(person)?.doer.op === op;
    }),
  );
  const parents = parentsIn(op.was, op);
  return new Set(
    [...hers].filter((id) => {
      const at = ids.indexOf(id);
      let up = at < 0 ? -1 : (parents[at] ?? -1);
      while (up >= 0 && !hers.has(ids[up]!)) up = parents[up] ?? -1;
      return up < 0;
    }),
  );
};

/** A thing played again from its first op heard: what is taken back plays no part. */
const replay = (file: FileHeard, thing: Thing, hearing: Hearing) => {
  thing.last.clear();
  thing.hers.clear();
  thing.gone = null;
  thing.notes.clear();
  const all =
    file.drops.length === 0 ? thing.heard : [...thing.heard, ...file.drops].toSorted(inOrder);
  for (const one of all) if (!takenBack(file, one.mine.step, one.place)) play(thing, one, hearing);
};

/**
 * What of a person's somebody else changed or deleted after her (law 2), of the steps new here;
 * `last` keeps what was heard. What she is told is the steps' as a set, whatever order they come
 * in: each thing's ops are played in the order, without what an undo took back (wherever that
 * undo stands, as the fold has it), against what stood before: another person's step, or
 * another Mate's agent's, that sets what was hers otherwise, or deletes it before or after her
 * step on it, tells her once, the newest of it. Only the things the new steps touch are played:
 * one that comes later than all on its thing is played on what stood, one that comes earlier or
 * takes something back plays its things again from the start. Never her own steps from another
 * tab, nor her own change at another Mate (her deletion there is told), never this Mate's own agent's (who asked it is not known here), never what she only
 * copied from (no step of hers is on it), never what her own undo took back (her redo gives it
 * back), never what is older than its while (`AFTER_MS`): a step taken in here longer than that
 * before `now` is put in order only, so a start says nothing of what came long before it, and
 * what was said since is in `told`; a page taken away whole is the canvas's to tell.
 */
export const changedAfter = (
  last: LastSteps,
  came: ReadonlyArray<CameStep>,
  /** This Mate's id: its own agent's steps are silent, the person who asked is not known here. */
  mate: string,
  /** What of the design was told already (`lossKey` and the like): what is told now joins it. */
  told: Set<string>,
  /** This Mate's time now: a step taken in longer than its while before it tells nothing. */
  now: number,
): ReadonlyArray<LostHere> => {
  const hearing: Hearing = { mate, now };
  /** By file, the things to play again and the things whose notes may be new. */
  const again = new Map<FileHeard, Set<string> | "all">();
  const seen = new Map<FileHeard, Set<string>>();
  const playAgain = (file: FileHeard, id: string | "all") => {
    const was = again.get(file);
    if (was === "all") return;
    if (id === "all") again.set(file, "all");
    else if (was === undefined) again.set(file, new Set([id]));
    else was.add(id);
  };
  /** The things the steps `key` names touch, through undos of undos. */
  const touchedBy = (file: FileHeard, key: string, into: Set<string>) => {
    const step = file.steps.get(key);
    if (step === undefined) return;
    if (step.drops) playAgain(file, "all");
    for (const id of step.things) into.add(id);
    for (const named of step.names) touchedBy(file, named, into);
  };
  for (const one of came.toSorted((a, b) => stepOrder(a.step, b.step))) {
    const { step } = one;
    const file: FileHeard = last.get(step.file) ?? {
      things: new Map(),
      drops: [],
      steps: new Map(),
      undos: new Map(),
      swept: one.at,
      standing: null,
      undone: null,
      watched: new Set(),
      held: new Map(),
    };
    last.set(step.file, file);
    const key = stepKey(step);
    if (file.steps.has(key)) continue;
    const ofStep = {
      step,
      at: one.at,
      things: new Set<string>(),
      names: new Set<string>(),
      drops: false,
    };
    file.steps.set(key, ofStep);
    file.standing = null;
    if (step.ops.some((op) => op.op === "undo")) file.undone = null;
    if (file.undos.has(key) && step.ops.some(brings)) file.watched.add(key);
    const mine: Mine = { step, ...(one.by === undefined ? {} : { by: one.by }) };
    const touched = seen.get(file) ?? new Set<string>();
    seen.set(file, touched);
    step.ops.forEach((op, place) => {
      if (op.op === "undo") {
        const named = stepKey(op.of);
        ofStep.names.add(named);
        const undos = file.undos.get(named) ?? [];
        file.undos.set(named, undos);
        undos.push({ by: key, place, keep: new Set(op.keep ?? []) });
        if (file.steps.get(named)?.step.ops.some(brings)) file.watched.add(named);
        const things = new Set<string>();
        touchedBy(file, named, things);
        for (const id of things) {
          playAgain(file, id);
          touched.add(id);
        }
        return;
      }
      if (op.op === "drop") {
        ofStep.drops = true;
        putInOrder(file.drops, { came: one, mine, op, place, does: "drop" });
        playAgain(file, "all");
        return;
      }
      const aspect = aspectOf(op);
      // What an insert, a page's make or a restore brings in is all made by it, not only its first.
      const made: ReadonlyArray<Id> | null =
        op.op === "insert"
          ? insertedIds(op)
          : op.op === "restore"
            ? [op.id, ...op.ids]
            : op.op === "make" && isPage(step.file)
              ? [...madeIds(op.text, step).values()]
              : null;
      const ons: ReadonlyArray<readonly [string, string]> =
        op.op === "delete"
          ? [...new Set([op.id, ...op.ids])].map((id) => [id, "gone"] as const)
          : made !== null
            ? [...new Set(made)].map((id) => [id, "made"] as const)
            : aspect !== null && "id" in op
              ? [[op.id, aspect] as const]
              : [];
      for (const [id, does] of ons) {
        ofStep.things.add(id);
        touched.add(id);
        const thing: Thing = file.things.get(id) ?? {
          id,
          heard: [],
          last: new Map(),
          gone: null,
          notes: new Map(),
          newest: one.at,
          hers: new Map(),
        };
        file.things.set(id, thing);
        thing.newest = Math.max(thing.newest, one.at);
        const heard: Heard = { came: one, mine, op, place, does };
        const end = thing.heard.at(-1);
        const dropped = file.drops.at(-1);
        // Later than all on it: played on what stood. Else it is played again from the start.
        if (
          (end === undefined || inOrder(end, heard) < 0) &&
          (dropped === undefined || inOrder(dropped, heard) < 0) &&
          again.get(file) !== "all" &&
          !(again.get(file) as Set<string> | undefined)?.has(id)
        ) {
          thing.heard.push(heard);
          if (!takenBack(file, step, place)) play(thing, heard, hearing);
        } else {
          putInOrder(thing.heard, heard);
          playAgain(file, id);
        }
      }
    });
  }
  // An op an undo names that brought something in or took the page, whose standing the new steps
  // changed (another's work now holds it, or no longer): all it touches is played again.
  for (const [file, touched] of seen)
    for (const key of file.watched) {
      const named = file.steps.get(key);
      if (named === undefined) continue;
      named.step.ops.forEach((op, place) => {
        if (!brings(op)) return;
        const stands = !takenBack(file, named.step, place);
        const at = `${key}\n${String(place)}`;
        const stood = file.held.get(at);
        file.held.set(at, stands);
        if (stood === undefined || stood === stands) return;
        const things = new Set<string>();
        touchedBy(file, key, things);
        for (const id of things) {
          playAgain(file, id);
          touched.add(id);
        }
      });
    }
  for (const [file, ids] of again) {
    const things = ids === "all" ? [...file.things.keys()] : ids;
    for (const id of things) {
      const thing = file.things.get(id);
      if (thing === undefined) continue;
      replay(file, thing, hearing);
      seen.get(file)?.add(id);
    }
  }
  const fresh: Array<LostHere> = [];
  for (const [file, ids] of seen)
    for (const id of ids) {
      const thing = file.things.get(id);
      if (thing === undefined) continue;
      for (const [person, { lost, once, doer }] of thing.notes) {
        if (once.some((key) => told.has(key))) continue;
        for (const key of once) told.add(key);
        // One deletion is one note to her, naming each thing of hers it took, never one inside
        // another named: what it took of hers is what its other things tell her by it.
        if (doer.op.op === "delete" && !outermostOf(file, doer, person).has(id)) continue;
        fresh.push(lost);
      }
    }
  // What is older than its while tells nobody any more: its thing is let go, a minute at a time.
  for (const file of last.values()) {
    if (now - file.swept < AFTER_MS / 10) continue;
    file.swept = now;
    for (const [id, thing] of file.things)
      if (now - thing.newest > AFTER_MS) file.things.delete(id);
    for (const [key, step] of file.steps) if (now - step.at > AFTER_MS) file.steps.delete(key);
    file.standing = null;
    file.undone = null;
    for (const key of file.watched) if (!file.steps.has(key)) file.watched.delete(key);
    for (const at of file.held.keys())
      if (!file.steps.has(at.slice(0, at.indexOf("\n")))) file.held.delete(at);
    for (const [key, undos] of file.undos)
      if (!file.steps.has(key) && undos.every(({ by }) => !file.steps.has(by)))
        file.undos.delete(key);
    while (file.drops.length > 0 && now - file.drops[0]!.came.at > AFTER_MS) file.drops.shift();
  }
  return fresh;
};

/** What a person changed that an agent's write would put away, as the refusal names it. */
export interface StaleChange {
  /** The person, as her hand says. */
  readonly by: string;
  /** The thing, as Layers says it; null where it is not named. */
  readonly thing: ThingName | null;
  /** Her words on it, where what she changed was its words. */
  readonly words?: string;
}

/** The page without the undos a write never read, by the page and those undos: one fold a write. */
const FREED = new WeakMap<IdText, Map<string, IdText | null>>();

/** What of a person's change a write puts away: her step, the op of it, and whether its thing goes. */
export interface Overwritten {
  readonly mine: Mine;
  readonly op: Op & { readonly id: Id };
  readonly gone: boolean;
}

/** An agent's write of a page, as it is held against what people changed. */
interface AgentWrite {
  readonly file: string;
  /** The page as it stands before the write. */
  readonly page: IdText;
  readonly steps: ReadonlyArray<Mine>;
  /** The page as the agent wrote it. */
  readonly after: string;
  /** The write as its take said it, once taken: what it takes away or sets is that step's alone. */
  readonly said?: ReadonlyArray<Op>;
}

/**
 * What an agent's write of a page, made from the page as it read or wrote it (`seen`), puts away of
 * what a person changed since. Judged by the pages: what a person's step (or her undo) of `steps`
 * set, which `seen` lacks and the page as it stands holds, and the page the write leaves does not.
 */
const putAway = (
  input: AgentWrite,
  seen: IdText,
  /**
   * A thing she made or changed is hers while it stands on the page, whatever was set on it since
   * (another's value on it, her own words set anew): the write's taking it away is met. Not by what
   * she took back herself.
   */
  touched = false,
): ReadonlyMap<string, Overwritten> => {
  const { file, page, after } = input;
  const known = input.steps
    .filter(({ step }) => step.file === file)
    .toSorted((a, b) => (later(a.step, b.step) ? 1 : -1));
  const lost = new Map<string, Overwritten>();
  if (!known.some(({ by }) => by?.kind === "person")) return lost;
  const write = { seat: "write", clock: Math.max(...known.map(({ step }) => step.clock)) + 1 };
  const ops = input.said ?? fileOps(file, seen, after, write);
  if (ops.length === 0) return lost;
  const left = fileNow(file, page, [{ ...write, file, ops }]).file;
  if (left === null) return lost;
  // What an undo of hers set back is hers while the page holds it as her undo leaves it, judged by
  // the page as it would read without her undos its writer never read (a colleague's later change
  // on the same value merged in, whatever its words), never by the undo's own ops: the write put it
  // away where the page after it no longer holds it. One fold a write, kept for the law's asks.
  const stands = standingOf(known.map(({ step }) => step));
  // Whether its writer read the page with an undo: where the write's last look is known (`saw`),
  // by the undo's counter; else by what `seen` holds of the value.
  const unread = (undo: OpStep) =>
    "saw" in input && typeof input.saw === "number" ? undo.clock > input.saw : true;
  const undos = known.filter(
    ({ step, by }) =>
      by?.kind === "person" &&
      unread(step) &&
      step.ops.some((op, at) => op.op === "undo" && stands(step, at)),
  );
  const freeKey = undos.map(({ step }) => stepKey(step)).join(",");
  const freedOf = FREED.get(page) ?? new Map<string, IdText | null>();
  FREED.set(page, freedOf);
  const free = () => {
    if (!freedOf.has(freeKey))
      freedOf.set(
        freeKey,
        fileNow(file, page, [
          ...known.map(({ step }) => step),
          {
            ...write,
            file,
            ops: undos.map(({ step }) => ({
              op: "undo" as const,
              of: { seat: step.seat, clock: step.clock },
            })),
          },
        ]).file,
      );
    return freedOf.get(freeKey)!;
  };
  // The values an undo speaks of: those of the ops it takes back, through a redo to the step it
  // brings back.
  const undoneOf = (
    op: Extract<Op, { op: "undo" }>,
    met: ReadonlySet<string> = new Set(),
  ): ReadonlyArray<Op> => {
    const key = stepKey(op.of);
    if (met.has(key)) return [];
    return (known.find((one) => stepKey(one.step) === key)?.step.ops ?? []).flatMap((one, at) =>
      op.keep?.includes(at) === true
        ? []
        : one.op === "undo"
          ? undoneOf(one, new Set([...met, key]))
          : [one],
    );
  };
  const setBack = (undo: OpStep, one: Op) => {
    if (!undos.some(({ step }) => step === undo)) return false;
    const now = valueIn(file, page, one);
    return (
      now !== valueIn(file, free(), one) &&
      ("saw" in input || valueIn(file, seen, one) !== now) &&
      valueIn(file, left, one) !== now
    );
  };

  // A theme or design.json: her token or entry, set by a step of hers that stands, which `seen`
  // lacks and the file as it stands holds, and the write sets otherwise.
  if (isKeyed(file)) {
    const wrote = new Set(ops.flatMap((op) => keysOf(file, op)));
    const said = (text: string, id: Id) => JSON.stringify(keyValueOf(file, text, id) ?? null);
    for (const mine of known)
      mine.step.ops.forEach((op, place) => {
        if (mine.by?.kind === "person" && op.op === "undo" && stands(mine.step, place))
          for (const one of undoneOf(op)) {
            const id = keysOf(file, one)[0];
            if (id !== undefined && wrote.has(id) && setBack(mine.step, one))
              lost.set(id, { mine, op: one as Op & { id: Id }, gone: false });
          }
        if (mine.by?.kind !== "person" || (op.op !== "token" && op.op !== "entry")) return;
        if (!stands(mine.step, place) || !wrote.has(op.id)) return;
        const hers = JSON.stringify(op.to ?? null);
        if (said(seen.text, op.id) === hers || said(page.text, op.id) !== hers) return;
        if (said(left.text, op.id) === hers) return;
        lost.set(op.id, { mine, op, gone: keyValueOf(file, left.text, op.id) === null });
      });
    return lost;
  }
  const shown = (one: IdText): Shown => ({ page: one, ids: new Set(one.ids.values()) });
  const [before, now, then] = [shown(seen), shown(page), shown(left)];
  const written = new Set(ops.flatMap(thingsOf));
  // What the write puts in anew, as the page after reads it: a thing of hers it takes away whose
  // very element, as it stands with her change, is one of those goes with nothing of hers put away.
  let anew: ReadonlySet<string> | undefined;
  const carried = (id: Id) => {
    const hers = elementSource(page, id);
    if (hers === null) return false;
    anew ??= new Set(
      ops
        .flatMap((op) => (op.op === "insert" ? insertedIds(op) : []))
        .flatMap((one) => {
          const source = elementSource(left, one);
          return source === null ? [] : [meaningOf(source)];
        }),
    );
    return anew.has(meaningOf(hers));
  };
  for (const mine of known) {
    const { step } = mine;
    if (mine.by?.kind !== "person") continue;
    const set = step.ops.flatMap((op, place): ReadonlyArray<Op> => {
      if (!stands(step, place)) return [];
      if (op.op !== "undo") return [op];
      for (const one of undoneOf(op)) {
        const aspect = aspectOf(one);
        if (aspect === null || !("id" in one) || typeof one.id !== "string") continue;
        if (!written.has(one.id) || !setBack(step, one)) continue;
        lost.set(`${one.id}\n${aspect}`, { mine, op: one as Op & { id: Id }, gone: false });
      }
      return [];
    });
    // Hers to keep: what her steps made or changed, not what an undo of hers set back.
    const made = new Set(step.ops.filter((op) => op.op !== "undo"));
    for (const op of set) {
      const aspect = aspectOf(op);
      if (aspect === null || !("id" in op) || typeof op.id !== "string") continue;
      if (!thingsOf(op).some((id) => written.has(id))) continue;
      // Her thing taken away and put in again as it stands: nothing of hers is put away.
      if (!then.ids.has(op.id) && carried(op.id)) continue;
      if (touched && made.has(op) && now.ids.has(op.id) && !then.ids.has(op.id)) {
        lost.set(op.id, { mine, op, gone: true });
        continue;
      }
      if (holdsOp(file, before, op) || !holdsOp(file, now, op)) continue;
      // Her class stands, but an inline value the write puts beside it is what shows.
      const covered = ops.some(
        (one) =>
          one.op === "attr" &&
          op.op === "style" &&
          one.id === op.id &&
          one.name === `style:${op.prop}` &&
          !op.add.includes(one.name) &&
          one.to !== op.to,
      );
      if (!covered && holdsOp(file, then, op)) continue;
      // One a thing and what was set on it, and one a thing the write takes away.
      const gone = !then.ids.has(op.id);
      lost.set(gone ? op.id : `${op.id}\n${aspect}`, { mine, op, gone });
    }
  }
  return lost;
};

/** An agent's whole write as its take said it, and when its writer last saw the page. */
type JudgedWrite = AgentWrite & {
  readonly said: ReadonlyArray<Op>;
  /** When its writer was last shown the page at all: what it may set otherwise. */
  readonly saw: number;
  /** When it was last shown the page whole: what it may take away; absent, `saw`. */
  readonly sawWhole?: number;
  /**
   * Her steps made while the work ran (`stepFileKey`): no whole write of it takes their things;
   * `true`, made after the writer's known ask, none sets their values otherwise either but in place.
   */
  readonly during?: ReadonlyMap<string, boolean>;
};

/**
 * What people did that an agent's write may meet, and the page as it would stand without it: all
 * made since it last saw the page, and of what it saw, what is on a thing it names itself (only
 * that can it set back); never the whole history. A step whose undo leaves no page (a make of it,
 * a bring back after a removal) is left out; `without` null: nothing to judge by. None: null.
 */
const meetable = (input: JudgedWrite) => {
  const named = new Set(input.said.flatMap((op) => [...thingsOf(op), ...keysOf(input.file, op)]));
  const theirs = input.steps.filter(
    ({ step, by }) =>
      by?.kind === "person" &&
      step.file === input.file &&
      (step.clock > (input.sawWhole ?? input.saw) ||
        input.during?.has(stepFileKey(step)) === true ||
        step.ops.some((op) => thingsOf(op).some((id) => named.has(id)))),
  );
  if (theirs.length === 0) return null;
  const undone = { seat: "saw", clock: Math.max(...theirs.map(({ step }) => step.clock)) + 1 };
  const withoutOf = (some: ReadonlyArray<Mine>) =>
    fileNow(input.file, input.page, [
      ...some.map(({ step }) => step),
      {
        ...undone,
        file: input.file,
        ops: some.map(({ step }) => ({
          op: "undo" as const,
          of: { seat: step.seat, clock: step.clock },
        })),
      },
    ]).file;
  const without = withoutOf(theirs) ?? withoutOf(theirs.filter((one) => withoutOf([one]) !== null));
  return { theirs, undone, without };
};

/**
 * What of a copy's write (`onCopy`, on the page its copy held) is its wish: all it changed, a value
 * set back to an older one too, but taking away a thing it never saw: one it read (`read`, what it
 * made itself among them) or that was in the copy as it was made (`madeWith`: the making is a look
 * at those for taking them away) goes; one a later put-in brought and it never saw stays (a put-in
 * is no look), and so do the words of the thing it stands in, written without it. A person's thing
 * is the law's besides (`theirsStand`), for which the making is no look. `unsaid`: how many of its
 * writes went so, to be said at its next words.
 */
export const wishOf = (
  onCopy: ReadonlyArray<Op>,
  read: ReadonlySet<string>,
  madeWith: ReadonlySet<string>,
): { readonly ops: ReadonlyArray<Op>; readonly unsaid: number } => {
  const seen = (id: string) => read.has(id) || madeWith.has(id);
  // Things it never saw, inside a thing: their parent's words, written without them, are no wish
  // to take them away; that write of words cannot stand beside them.
  const holdUnread = new Set(
    onCopy.flatMap((op) =>
      (op.op === "delete" || op.op === "restore") && !seen(op.id) ? [op.parent] : [],
    ),
  );
  let unsaid = 0;
  const ops = onCopy.flatMap((op): ReadonlyArray<Op> => {
    if (op.op === "delete" || op.op === "restore") {
      if (seen(op.id)) return [op];
      // A thing it never saw stays, and its writer is told so: its page is not what it wrote.
      unsaid++;
      return [];
    }
    if ((op.op === "text" || op.op === "runs") && holdUnread.has(op.id)) {
      unsaid++;
      return [];
    }
    return [op];
  });
  return { ops, unsaid };
};

/**
 * Whether a refusal is said: something that was written does not stand and could be seen (words, a
 * value, a thing, an order), judged by what is lost, never by how many ops went through. Nothing is
 * said where nothing seen differs (spacing in the source, the order of attributes or classes).
 */
export const refusalSaid = (
  file: string,
  stands: IdText | null,
  written: string | null,
  stamp: Stamp,
): boolean => fewestChanges(file, [stands], written, stamp).ops.length > 0;

/**
 * Which page a page is, across names: its make (`pageMade`) by its seat, its counter and what it
 * made, among `steps` (one take makes every page it finds new with one seat and counter, so those
 * alone would name them all), or the project's page of that name; null for no page.
 */
export const pageKeyOf = (
  file: string,
  made: Stamp | "before" | null,
  steps: ReadonlyArray<OpStep>,
): string | null => {
  if (made === null) return null;
  if (made === "before") return `before:${file}`;
  const make = steps
    .find((one) => one.seat === made.seat && one.clock === made.clock && one.file === file)
    ?.ops.find((op) => op.op === "make");
  return make === undefined
    ? null
    : `${made.seat}:${String(made.clock)}:${contentId(new TextEncoder().encode(make.text)).slice(0, 12)}`;
};

/**
 * Where the page a name in a conversation's copy means stands now. A name in a copy means the page
 * the conversation last saw whole or wrote under it, wherever that page is called now; a put-in is
 * no look. `meant`: that page (`pageKeyOf`), absent where it saw none under it; `now`: the page each
 * name of the design holds. The name itself where it means none or still holds it; null where the
 * page it means is gone.
 */
export const nameNow = (
  name: string,
  meant: string | undefined,
  now: ReadonlyMap<string, string | null>,
): string | null => {
  if (meant === undefined || now.get(name) === meant) return name;
  for (const [file, key] of now) if (key === meant) return file;
  return null;
};

/**
 * What becomes of a file of a conversation's copy that is no text (a picture, a font), by the
 * contents it was put in with (`base`), what the copy holds (`copy`) and what the design's folder
 * holds (`project`), each by its name in git, null for none. The base decides, never a difference:
 * `same`, both hold one thing; `give`, the copy left it as put in, so the design's comes in (or
 * goes, where the design's went); `take`, only the copy changed it, so it goes into the design;
 * `theirs`, both changed it: the design's stands and the conversation is told.
 */
export type CopyFileEnd = "same" | "give" | "take" | "theirs";
export const copyFileEnd = (
  base: string | null,
  copy: string | null,
  project: string | null,
): CopyFileEnd => {
  if (copy === project) return "same";
  if (copy === base) return "give";
  return project === base ? "take" : "theirs";
};

/**
 * Whether a conversation's copy holds what its record says and nothing else: each text file as the
 * record last left it (`files`) or, a put-in under way, as it said is coming (`coming`). Any other
 * text there, or one gone, is a write of its conversation not taken yet, which a put-in never moves
 * aside as if it were known. A page left with nothing in it (`emptied`: `unfinishedWrite`, which no
 * take ever takes) counts as recorded: a script that died there would hold every later put-in
 * back; the put-in moves it aside, where a writer still at it is taken from.
 */
export const copyAsRecorded = (
  files: Readonly<Record<string, { readonly id: string | null }>>,
  coming: Readonly<Record<string, { readonly id: string | null }>> | undefined,
  folder: ReadonlyMap<string, string>,
  emptied: ReadonlySet<string>,
): boolean =>
  [...new Set([...Object.keys(files), ...Object.keys(coming ?? {}), ...folder.keys()])].every(
    (file) =>
      emptied.has(file) ||
      (folder.get(file) ?? null) === (files[file]?.id ?? null) ||
      (coming !== undefined && (folder.get(file) ?? null) === (coming[file]?.id ?? null)),
  );

/**
 * Whether a conversation's taking a page away (an rm by name, an in-place removal) goes. Only a
 * change that is not in its copy keeps the page standing: another conversation's, here
 * (`conversation` named) or at another Mate (`seat` not this Mate's), made after the last put-in
 * brought the page there (the copy's `at`); nobody sits there to bring the page back. What was in
 * its copy when it took the page away goes, read or not. A person's step never keeps a page taken
 * away: the page goes, she is told, and she can bring it back; nor does a hand outside any copy. A
 * page moved to another name (`moved`: what the copy held of it is that name's now) is no taking
 * away for her: her step the move never saw keeps the page standing, her words in it.
 */
export const takeAwayGoes = (
  file: string,
  steps: ReadonlyArray<{
    readonly step: OpStep;
    readonly by?: DesignBy;
    readonly conversation?: string;
  }>,
  inCopy: DesignCopy,
  conversation: string,
  /** This Mate's seat. */
  seat: string,
  moved = false,
): boolean =>
  !steps.some(
    ({ step, by, conversation: whose }) =>
      step.file === file &&
      step.clock > inCopy.at &&
      (by?.kind === "person"
        ? moved
        : whose === undefined
          ? step.seat.split(".")[0] !== seat
          : whose !== conversation),
  );

/**
 * A write by a name whose page is gone makes the page anew. Where a person took it away (seen or
 * not), hers stands; where an agent did (`dropped`: the step that took it away, with whose it was:
 * a conversation here, or another Mate's), the page stands again with the write, and that is said
 * once: the agent took away what it had not seen changed.
 */
export const backSaid = (
  dropped: { readonly by?: DesignBy; readonly conversation?: string } | undefined,
) =>
  dropped !== undefined &&
  dropped.by?.kind !== "person" &&
  (dropped.conversation !== undefined || dropped.by?.kind === "mate");

/**
 * Whose things a write of `file` took or set otherwise (`ops`): the hands of the steps that made
 * them (by the stamp in their ids) or set them, a person's by her hand, this Mate's agent's by its
 * conversation; never `own`'s (the writer's conversation) nor another Mate's agent's.
 */
const wroteOver = (
  file: string,
  ops: ReadonlyArray<Op>,
  steps: ReadonlyArray<{
    readonly step: OpStep;
    readonly by?: DesignBy | undefined;
    readonly conversation?: string;
  }>,
  own: string | undefined,
  /** What the write's page held (`heard`): a step it holds was taken knowingly, nobody's loss. */
  heard?: HoldsSaid,
): {
  readonly persons: ReadonlyArray<DesignBy>;
  readonly conversations: ReadonlyArray<string>;
  readonly agents: boolean;
} => {
  const idOf = (op: Op) => ("id" in op && typeof op.id === "string" ? op.id : null);
  const touched = new Set(
    ops.flatMap((op) => {
      if (op.op === "delete") return [op.id, ...op.ids];
      const id = op.op === "insert" ? null : idOf(op);
      return id === null ? [] : [id];
    }),
  );
  const makers = new Set(
    [...touched].flatMap((id) => (id.startsWith("s:") ? [stepKey(stampOf(id))] : [])),
  );
  const persons = new Map<string, DesignBy>();
  const conversations = new Set<string>();
  let agents = false;
  for (const one of steps) {
    if (one.step.file !== file) continue;
    const on =
      makers.has(stepKey(one.step)) ||
      one.step.ops.some((op) => {
        const id = idOf(op);
        return id !== null && touched.has(id);
      });
    if (!on || (heard !== undefined && holdsStep(heard, one.step.seat, one.step.clock))) continue;
    if (one.by?.kind === "person") persons.set(one.by.id, one.by);
    else if (one.conversation !== undefined && one.conversation !== own)
      conversations.add(one.conversation);
    // An agent's: another Mate's, or a conversation's here, whether its take named its hand or
    // not (a write the watch took before its call ended).
    if (
      one.by?.kind !== "person" &&
      (one.by?.kind === "mate" || one.conversation !== undefined) &&
      one.conversation !== own
    )
      agents = true;
  }
  return { persons: [...persons.values()], conversations: [...conversations], agents };
};

/**
 * Who wrote in a design's folder as far as this Mate can say, from the conversations at work and
 * whether each named the design: those that named it, else every one at work (a script that writes
 * it by a path its command does not hold). `conversation`, the one alone, is told and protected as
 * its writer; `namedBy`, the one alone that named it, is the only one the write is credited to (drawn
 * here, its steps' conversation). Undefined while nobody is at work: an outside write. Pure.
 */
export const folderWriterOf = (
  atWork: ReadonlyArray<{ readonly conversation: string; readonly named: boolean }>,
):
  | {
      readonly conversation: string | undefined;
      readonly namedBy: string | undefined;
      readonly conversations: ReadonlyArray<string>;
    }
  | undefined => {
  const named = atWork.filter((one) => one.named);
  const at = named.length > 0 ? named : atWork;
  if (at.length === 0) return undefined;
  return {
    conversation: at.length === 1 ? at[0]!.conversation : undefined,
    namedBy: named.length === 1 ? named[0]!.conversation : undefined,
    conversations: at.map((one) => one.conversation),
  };
};

/**
 * Whether a write of `file` takes or sets otherwise a thing another agent made or set (another
 * conversation's, or another Mate's agent's): such a write says what its page held (`heard`).
 */
export const overAgents = (
  file: string,
  ops: ReadonlyArray<Op>,
  steps: Parameters<typeof wroteOver>[2],
  own: string | undefined,
): boolean => wroteOver(file, ops, steps, own).agents;

/**
 * The persons who asked a conversation's turn, by Zerops user id: of the principals whose words it
 * answers (the run's, and each who steered into it), each that is a person. A crew, a task, another
 * Mate, the Mate itself, or a principal not known (a turn begun before a start) is nobody.
 */
export const askersOf = (whose: ReadonlyArray<Principal | undefined>): ReadonlyArray<string> => [
  ...new Set(
    whose.flatMap((one) => {
      const id =
        one?.kind === "person" ? zeropsUserIdOf(SessionSubject.make(one.subject)) : undefined;
      return id === undefined ? [] : [id];
    }),
  ),
];

/**
 * Whether a write's ops took elements of the page away (a delete, a drop): written whole, as far
 * as the page's maker is told; else every element stood and only what they hold changed (a class
 * set by `sed -i`), and it is told as a change.
 */
export const wroteWhole = (ops: ReadonlyArray<Op>): boolean =>
  ops.some((op) => op.op === "delete" || op.op === "drop");

/** One hand told that an agent wrote a page anew: a person, or a conversation of this Mate. */
export type WroteAnew = {
  readonly file: string;
  /** The writer: a Mate, by its agent. */
  readonly who: DesignBy;
  /** It took elements of the page away (`wroteWhole`); else it only changed what stands. */
  readonly whole: boolean;
} & (
  | { readonly person: DesignBy; readonly conversation?: undefined }
  | { readonly conversation: string; readonly person?: undefined }
);

/**
 * Of the steps new here, each agent's write of a page its conversation never read
 * (`DesignUnread`), at whatever Mate it was made: told once each (`told`), by the writer's hand,
 * to the persons its mark names (`anewOver`, worked out where it was written) and to each other
 * conversation of this Mate whose things it took or set otherwise (`wroteOver`). A step taken in
 * longer than its while before `now` tells nothing, as in `changedAfter`.
 */
export const anewHeard = (
  came: ReadonlyArray<CameStep & { readonly conversation?: string }>,
  steps: ReadonlyArray<{
    readonly step: OpStep;
    readonly by?: DesignBy;
    readonly conversation?: string;
  }>,
  hand: (one: CameStep) => DesignBy,
  told: Set<string>,
  now: number,
): ReadonlyArray<WroteAnew> =>
  came.flatMap((one) => {
    const { step } = one;
    const { unread, heard } = step;
    if (
      (unread === undefined && heard === undefined) ||
      one.by?.kind === "person" ||
      seatKind(step.seat) === "person" ||
      now - one.at > AFTER_MS
    )
      return [];
    const who = hand(one);
    const whole = wroteWhole(step.ops);
    const once = (id: string) => {
      const key = `${stepFileKey(step)}\nanew\n${id}`;
      if (told.has(key)) return false;
      told.add(key);
      return true;
    };
    // A write of a page its conversation never read tells each whose things it took; one over
    // another agent's thing (`heard`), each conversation here whose step its page lacked.
    return [
      ...(unread?.over ?? []).flatMap((person): ReadonlyArray<WroteAnew> =>
        once(person.id) ? [{ file: step.file, who, whole, person }] : [],
      ),
      ...wroteOver(
        step.file,
        step.ops,
        steps,
        one.conversation,
        unread === undefined ? heard : undefined,
      ).conversations.flatMap((conversation): ReadonlyArray<WroteAnew> =>
        once(`c:${conversation}`) ? [{ file: step.file, who, whole, conversation }] : [],
      ),
    ];
  });

/**
 * Who an agent's write of a page its conversation never read is told to (`DesignUnread.over`):
 * the persons whose things on it the write takes or sets otherwise (`wroteOver`), by the steps
 * known here and those the design's saves carry on the page, but each who asked its turn.
 */
export const anewOver = (
  file: string,
  ops: ReadonlyArray<Op>,
  steps: ReadonlyArray<{
    readonly step: OpStep;
    readonly by?: DesignBy | undefined;
    readonly conversation?: string;
  }>,
  own: string | undefined,
  asked: ReadonlyArray<string>,
): ReadonlyArray<DesignBy> =>
  wroteOver(file, ops, steps, own).persons.filter((one) => !asked.includes(one.id));

/** How a conversation's agent is told of another conversation of its own Mate: never by its Mate's name. */
export const OWN_CONVERSATION = "another conversation of yours";

/**
 * How a conversation's agent is told of another's agent, inside a sentence: of this Mate (`own`)
 * as another conversation of its own, else by its Mate's name where known here (`called`), else as
 * another Mate's; a line that begins with it raises its first letter.
 */
export const agentCalled = (
  mate: string,
  own: string,
  called: ReadonlyMap<string, string>,
): string => (mate === own ? OWN_CONVERSATION : `${called.get(mate) ?? "another Mate"}'s agent`);

/** What a conversation is told of one page, kept until its next words. */
export type KeptWord = {
  readonly who: ReadonlyArray<string>;
  readonly cut: boolean;
  readonly removal: boolean;
  /** It left the page empty in its copy; the design kept its page, which its copy holds again. */
  readonly emptied?: boolean;
  /** Its page said anew was replaced by a later one said anew, by these (`saysAnew`). */
  readonly replaced?: ReadonlyArray<string>;
  /** Its page was changed by these, its elements left standing, by a write that never read it. */
  readonly changed?: ReadonlyArray<string>;
  /** Its write changed what these agents changed after it read the page; its write stands. */
  readonly over?: ReadonlyArray<string>;
  /** What of its own steps does not stand, and why (`agentLost`): one line for the page. */
  readonly lost?: ReadonlyArray<AgentLoss>;
  /** Its write made a step the Mate could not keep (`stepWhole`): not taken, the design's stands. */
  readonly untaken?: boolean;
  /** A page it made that another deleted, renamed or wrote anew since (`madeGone`): the last. */
  readonly made?: MadeGone;
  /** It wrote a page another had taken away since it came into its copy (`WroteGone`). */
  readonly wroteGone?: WroteGone;
  /**
   * A web page it saved (`savedWebPage`), no page of the design, left in its copy (`why` null); or
   * its write of a page of the design not taken for what that write names (`why`).
   */
  readonly web?: { readonly page: string; readonly why: string | null; readonly folder?: true };
  /** A page it took away or moved was made again at that name by another (`remadeAfter`). */
  readonly remade?: Remade;
  /** A page it had changed that another took away (`goneWith`). */
  readonly goneWith?: GoneWith;
};

/** A page it had changed (`how`) that `by` took away since. */
export type GoneWith = {
  readonly by: string;
  readonly page: string;
  readonly how: "added to" | "changed";
  /** Moved on to this name, not taken away: its changes stand there. */
  readonly to?: string;
};

/**
 * Its write of `page`, which `by` had taken away since the page came into its copy: made anew there
 * (`stands`), or, where a person took it away or its write only changed the page gone, not gone in.
 * `to`: where the page went, moved there.
 */
export type WroteGone = {
  readonly by: string;
  readonly page: string;
  readonly to?: string;
  readonly stands: boolean;
};

/** A page it took away (or moved `to`) that `by` made again at `page` afterwards. */
export type Remade = { readonly by: string; readonly page: string; readonly to?: string };

/**
 * What became of a page a conversation made, by another's hand: deleted, renamed (`to`) or
 * written anew. `page`: the name the conversation knows it by; `history`: a save holds the page
 * as it was, so History brings it back.
 */
export type MadeGone = {
  readonly how: "deleted" | "renamed" | "replaced";
  readonly by: string;
  readonly page: string;
  readonly to?: string;
  readonly history: boolean;
  /** It renamed the page, not made it: the page is "yours" by the name it gave it. */
  readonly named?: true;
};

/**
 * Of the steps new here, each that deletes, renames or writes anew a page a conversation of this
 * Mate made (`mate`; through renames, the first make), by another hand: a person, another
 * conversation here, another Mate. Told once each (`told`), by the page's key at its make
 * (`pageKeyOf`), to that conversation; one that did it itself hears nothing, and a step taken in
 * longer than its while before `now` tells nothing, as in `changedAfter`. A page standing before
 * every step known, or made by no conversation here, has no maker to tell. `hand`: how the hand is
 * named to an agent; `saved`: whether a save holds a step.
 */
export const madeGone = (
  came: ReadonlyArray<CameStep & { readonly conversation?: string }>,
  steps: ReadonlyArray<{
    readonly step: OpStep;
    readonly by?: DesignBy;
    readonly conversation?: string;
  }>,
  project: ReadonlyMap<string, IdText>,
  mate: string,
  hand: (one: {
    readonly step: OpStep;
    readonly by?: DesignBy;
    readonly conversation?: string;
  }) => string,
  saved: (step: OpStep) => boolean,
  told: Set<string>,
  now: number,
): ReadonlyArray<{
  readonly conversation: string;
  readonly key: string;
  readonly word: MadeGone;
}> => {
  const all = steps.map(({ step }) => step);
  const on = (file: string, until: number) =>
    all.filter((step) => step.file === file && step.clock < until);
  const same = (one: OpStep, two: OpStep) => one.seat === two.seat && one.clock === two.clock;
  /**
   * The make a page standing under `file` before `until` came from, a rename followed back, and
   * the makes of each rename on the way (`renames`: whoever last named the page belongs to it as
   * its maker does).
   */
  const madeOf = (
    file: string,
    until: number,
    renames: ReadonlyArray<OpStep> = [],
  ): { readonly make: OpStep; readonly renames: ReadonlyArray<OpStep> } | null => {
    const made = pageMade(file, project.get(file) ?? null, on(file, until));
    if (made === null || made === "before") return null;
    const make = all.find((step) => step.file === file && same(step, made as OpStep));
    const text = make?.ops.find((op) => op.op === "make");
    if (make === undefined || text?.op !== "make") return null;
    // Made by a rename (one step takes the page away under one name, as it was, to this one).
    const from = all.find(
      (step) =>
        same(step, make) &&
        step.file !== file &&
        step.ops.some((op) => op.op === "drop" && op.was === text.text),
    );
    if (from === undefined) return { make, renames };
    return renames.length > 16 ? null : madeOf(from.file, make.clock, [...renames, make]);
  };
  return came.flatMap((one) => {
    const { step } = one;
    if (!["screen", "part"].includes(designFileKind(step.file)) || now - one.at > AFTER_MS)
      return [];
    const drop = step.ops.find((op) => op.op === "drop");
    // A page said anew takes out what held words and puts in its own (`saysAnew`), folded below
    // only for a page a conversation here made.
    const anew =
      drop === undefined &&
      step.ops.some((op) => op.op === "insert") &&
      step.ops.some((op) => op.op === "delete");
    if (drop === undefined && !anew) return [];
    const made = madeOf(step.file, step.clock);
    if (made === null) return [];
    const { make } = made;
    // Its maker and each conversation that renamed it since, of this Mate, each once: a renamer
    // by the name it gave the page.
    const hands = new Map<string, boolean>();
    for (const [at, one] of [make, ...made.renames].entries()) {
      if (one.seat !== mate) continue;
      const hand = steps.find(
        (other) =>
          same(other.step, one) && other.step.file === one.file && other.by?.kind !== "person",
      );
      if (hand?.conversation !== undefined && !hands.has(hand.conversation))
        hands.set(hand.conversation, at > 0);
    }
    const conversations = [...hands.keys()];
    if (conversations.length === 0) return [];
    const to =
      drop?.op !== "drop"
        ? undefined
        : all.find(
            (other) =>
              same(other, step) &&
              other.file !== step.file &&
              other.ops.some((op) => op.op === "make" && op.text === drop.was),
          )?.file;
    const how =
      drop !== undefined
        ? to === undefined
          ? "deleted"
          : "renamed"
        : saysAnew(
              step.file,
              fileNow(step.file, project.get(step.file) ?? null, on(step.file, step.clock)).file,
              step.ops,
            )
          ? "replaced"
          : null;
    if (how === null) return [];
    const key = pageKeyOf(make.file, make, all);
    if (key === null) return [];
    return conversations.flatMap((conversation) => {
      // Its own act, here, it knows of.
      if (one.conversation === conversation && step.seat === mate) return [];
      const once = `${stepFileKey(step)}\nmade\n${conversation}`;
      if (told.has(once)) return [];
      told.add(once);
      return [
        {
          conversation,
          key,
          word: {
            how,
            by: hand(one),
            page: step.file,
            ...(to === undefined ? {} : { to }),
            history: saved(make),
            ...(hands.get(conversation) === true ? { named: true as const } : {}),
          },
        },
      ];
    });
  });
};

/**
 * Of the steps new here, each that takes a page away or moves it on (`to`) by another hand, to
 * each conversation of this Mate (`mate`) whose change of that page went with it, or moved with it:
 * its steps on the page since the page was last made, none of them the make (its maker hears
 * `madeGone`). Told once each (`told`), by the page's name, with what it had done there (`added to`
 * where a step put something in, else `changed`). A step taken in longer than its while before
 * `now` tells nothing.
 */
export const goneWith = (
  came: ReadonlyArray<CameStep & { readonly conversation?: string }>,
  steps: ReadonlyArray<{
    readonly step: OpStep;
    readonly by?: DesignBy;
    readonly conversation?: string;
  }>,
  mate: string,
  hand: (one: {
    readonly step: OpStep;
    readonly by?: DesignBy;
    readonly conversation?: string;
  }) => string,
  told: Set<string>,
  now: number,
): ReadonlyArray<{
  readonly conversation: string;
  readonly key: string;
  readonly word: GoneWith;
}> =>
  came.flatMap((one) => {
    const { step } = one;
    if (!["screen", "part"].includes(designFileKind(step.file)) || now - one.at > AFTER_MS)
      return [];
    const drop = step.ops.find((op) => op.op === "drop");
    if (drop?.op !== "drop") return [];
    // Moved on, its changes stand under the new name: said as a move.
    const to = steps.find(
      ({ step: other }) =>
        other.seat === step.seat &&
        other.clock === step.clock &&
        other.file !== step.file &&
        other.ops.some((op) => op.op === "make" && op.text === drop.was),
    )?.step.file;
    // In the fold's own order (`later`: counter, then seat), before it, since the page was made.
    const on = steps.filter((other) => other.step.file === step.file && later(step, other.step));
    const made = on
      .filter(({ step: other }) => other.ops.some((op) => op.op === "make"))
      .reduce<OpStep | undefined>(
        (last, { step: other }) => (last === undefined || later(other, last) ? other : last),
        undefined,
      );
    const byConversation = Map.groupBy(
      on.filter(
        (other) =>
          other.step.seat === mate &&
          other.conversation !== undefined &&
          (made === undefined || !later(made, other.step)) &&
          !(one.conversation === other.conversation && step.seat === mate),
      ),
      (other) => other.conversation!,
    );
    return [...byConversation].flatMap(([conversation, its]) => {
      if (its.some(({ step: other }) => other.ops.some((op) => op.op === "make"))) return [];
      const once = `${stepFileKey(step)}\ngoneWith\n${conversation}`;
      if (told.has(once)) return [];
      told.add(once);
      const added = its.some(({ step: other }) => other.ops.some((op) => op.op === "insert"));
      return [
        {
          conversation,
          key: `gone:${step.file}`,
          word: {
            by: hand(one),
            page: step.file,
            how: added ? ("added to" as const) : ("changed" as const),
            ...(to === undefined ? {} : { to }),
          },
        },
      ];
    });
  });

/**
 * Of the steps new here, each that makes a page at a name a conversation of this Mate (`mate`) had
 * taken that name's page away from, or moved it on from, by another hand: told once each
 * (`told`), by the new page's key, to that conversation, with where it moved it. A step taken in
 * longer than its while before `now` tells nothing, as in `changedAfter`.
 */
export const remadeAfter = (
  came: ReadonlyArray<CameStep & { readonly conversation?: string }>,
  steps: ReadonlyArray<{
    readonly step: OpStep;
    readonly by?: DesignBy;
    readonly conversation?: string;
  }>,
  mate: string,
  hand: (one: {
    readonly step: OpStep;
    readonly by?: DesignBy;
    readonly conversation?: string;
  }) => string,
  told: Set<string>,
  now: number,
): ReadonlyArray<{
  readonly conversation: string;
  readonly key: string;
  readonly word: Remade;
}> => {
  const all = steps.map(({ step }) => step);
  return came.flatMap((one) => {
    const { step } = one;
    if (!["screen", "part"].includes(designFileKind(step.file)) || now - one.at > AFTER_MS)
      return [];
    if (!step.ops.some((op) => op.op === "make")) return [];
    // The last taking away of that name before it, by a conversation here.
    const drop = steps
      .filter(
        (other) =>
          other.step.file === step.file &&
          later(step, other.step) &&
          other.step.ops.some((op) => op.op === "drop"),
      )
      .reduce<(typeof steps)[number] | undefined>(
        (last, other) => (last === undefined || later(other.step, last.step) ? other : last),
        undefined,
      );
    const conversation = drop?.step.seat === mate ? drop.conversation : undefined;
    if (drop === undefined || conversation === undefined || drop.by?.kind === "person") return [];
    // Its own act, here, it knows of.
    if (one.conversation === conversation && step.seat === mate) return [];
    const was = drop.step.ops.find((op) => op.op === "drop");
    const to =
      was?.op !== "drop"
        ? undefined
        : all.find(
            (other) =>
              other.seat === drop.step.seat &&
              other.clock === drop.step.clock &&
              other.file !== step.file &&
              other.ops.some((op) => op.op === "make" && op.text === was.was),
          )?.file;
    const key = pageKeyOf(step.file, step, all);
    const once = `${stepFileKey(step)}\nremade\n${conversation}`;
    if (key === null || told.has(once)) return [];
    told.add(once);
    return [
      {
        conversation,
        key,
        word: { by: hand(one), page: step.file, ...(to === undefined ? {} : { to }) },
      },
    ];
  });
};

/**
 * One thing an agent wrote that does not stand: what took it (`how`, by `who`, null where the
 * hand is not known here; `place` for nothing took it, it found no place), what it was on (`kind`
 * as a person says it, `into` where its own new thing was to go in something), and its words.
 */
export type AgentLoss = {
  readonly how: "deleted" | "took back" | "changed" | "place";
  readonly who: string | null;
  readonly kind: string;
  readonly words: string;
  readonly into?: true;
  /** The thing it was on, by id: what one step took is one thing, however many ops were on it. */
  readonly on: string;
};

/**
 * The pages of a conversation's copy that hold its own last write, which the design no longer
 * holds because a removal ordered before that write's step reached this Mate only after the write
 * was taken: the write met a removal it could not know of. `held`: the copy's files as they stand
 * (by their name in git). The name is free, or taken by a page made after the removal. Once taken
 * again (a page of its own, or the removal said and its copy given the design), it is none.
 */
export const metRemoval = (
  record: Pick<DesignRecord, "log" | "theirs" | "mine" | "folder" | "copies">,
  conversation: string,
  held: ReadonlyMap<string, string>,
): ReadonlySet<string> => {
  const copy = record.copies?.[conversation];
  if (copy === undefined) return new Set();
  const steps = [...record.log, ...record.theirs, ...record.mine];
  return new Set(
    Object.entries(copy.files).flatMap(([file, one]) => {
      if (!["screen", "part"].includes(designFileKind(file))) return [];
      if (one.id === null || held.get(file) !== one.id || copy.read[file]?.id !== one.id) return [];
      const on = steps.filter(({ step }) => step.file === file);
      // The last of each in the fold's own order.
      const last = (of: ReadonlyArray<(typeof on)[number]>) =>
        of.reduce<(typeof on)[number] | undefined>(
          (was, one) => (was === undefined || later(one.step, was.step) ? one : was),
          undefined,
        );
      const own = last(
        on.filter(
          ({ step, ...it }) =>
            "conversation" in it && it.conversation === conversation && step.ops.length > 0,
        ),
      );
      const drop = last(on.filter(({ step }) => step.ops.some((op) => op.op === "drop")));
      if (own === undefined || drop === undefined) return [];
      const free =
        record.folder[file] === undefined ||
        on.some(({ step }) => later(step, drop.step) && step.ops.some((op) => op.op === "make"));
      // Laid before the write in the fold's own order (`later`: counter, then seat), tie or not.
      return free && later(own.step, drop.step) && (drop.at ?? 0) > (own.at ?? Infinity)
        ? [file]
        : [];
    }),
  );
};

/**
 * The name a word kept for a conversation is said by (`keptLines`): the page its key means now (a
 * name and its page's key, `pages`); a file that is no text (a picture, a font) by its own name,
 * where its copy holds it (`held`); none for any other key. A page gone is said only by what a
 * word names of it itself, never by its key.
 */
export const keptName = (
  key: string,
  pages: Iterable<readonly [string, string | null]>,
  held: (file: string) => boolean,
): string | null => {
  for (const [file, one] of pages) if (one === key) return file;
  return !isDesignTextFile(key) && held(key) ? key : null;
};

/** A page's kept-out word joined with another on it: the names joined, a cut write and a removal each kept. */
export const keptJoin = (
  was: KeptWord | undefined,
  who: ReadonlyArray<string>,
  removal: boolean,
): KeptWord => ({
  who: [...new Set([...(was?.who ?? []), ...who])],
  cut: !removal || was?.cut === true,
  removal: removal || was?.removal === true,
  ...(was?.emptied === true ? { emptied: true } : {}),
  ...(was?.replaced === undefined ? {} : { replaced: was.replaced }),
  ...(was?.changed === undefined ? {} : { changed: was.changed }),
  ...(was?.over === undefined ? {} : { over: was.over }),
  ...(was?.lost === undefined ? {} : { lost: was.lost }),
  ...(was?.untaken === true ? { untaken: true } : {}),
  ...(was?.made === undefined ? {} : { made: was.made }),
  ...(was?.wroteGone === undefined ? {} : { wroteGone: was.wroteGone }),
  ...(was?.remade === undefined ? {} : { remade: was.remade }),
  ...(was?.goneWith === undefined ? {} : { goneWith: was.goneWith }),
  ...(was?.web === undefined ? {} : { web: was.web }),
});

/**
 * What a conversation's agent is told at its next words of its own steps that do not stand
 * (`lost`), by conversation and file: whatever the road (found no place, its thing deleted or
 * taken back or set otherwise by one who had not seen it). One that saw it and took it anyway
 * (its step later than the agent's) took it knowingly: nobody is told. A person hears hers on her
 * canvas; an agent hears its own only so.
 */
export const agentLost = (
  lost: ReadonlyArray<LostHere>,
  nameOf: (one: LostHere) => ThingName | null,
  /** Whose step took it, by name; null for a hand not known here. */
  whoOf: (one: LostHere) => string | null,
  /** What that step did to it. */
  howOf: (one: LostHere) => "deleted" | "took back" | "changed",
  /** What the page that step was written on held (`heard`), where it says so. */
  heardOf: (one: LostHere) => HoldsSaid | undefined = () => undefined,
): ReadonlyMap<string, ReadonlyMap<string, ReadonlyArray<AgentLoss>>> => {
  const out = new Map<string, Map<string, Array<AgentLoss>>>();
  for (const one of lost) {
    const { conversation } = one.mine;
    if (conversation === undefined || one.mine.by !== undefined) continue;
    // One that took it having heard it took it knowingly: by what its page held where it says so,
    // else by the order.
    const heard = heardOf(one);
    if (
      one.by !== undefined &&
      (heard !== undefined
        ? holdsStep(heard, one.mine.step.seat, one.mine.step.clock)
        : later(one.by, one.mine.step))
    )
      continue;
    const { op } = one;
    const name = nameOf(one);
    const words =
      op.op === "text"
        ? op.to
        : op.op === "runs"
          ? wordsOf(op.to)
          : op.op === "outer" && op.part.startsWith("in:")
            ? (op.to ?? "")
            : op.op === "insert"
              ? (name?.label ?? "")
              : "";
    const files = out.get(conversation) ?? new Map<string, Array<AgentLoss>>();
    out.set(conversation, files);
    const losses = files.get(one.mine.step.file) ?? [];
    files.set(one.mine.step.file, losses);
    const into = op.op === "insert" || op.op === "outer";
    const on =
      into && "parent" in op && typeof op.parent === "string"
        ? op.parent
        : "id" in op && typeof op.id === "string"
          ? op.id
          : (one.id ?? "");
    const loss: AgentLoss = {
      how: one.by === undefined ? "place" : howOf(one),
      who: one.by === undefined ? null : whoOf(one),
      kind: kindOfTag(name?.tag ?? ""),
      words: words.replace(/\s+/gu, " ").trim(),
      on,
      ...(into && op.op === "insert" ? { into: true as const } : {}),
    };
    // One thing once: its words where any op on it had words.
    const at = losses.findIndex(
      (was) => was.on === loss.on && was.how === loss.how && was.who === loss.who,
    );
    if (at < 0) losses.push(loss);
    else if (losses[at]!.words === "" && loss.words !== "")
      losses[at] = { ...losses[at]!, words: loss.words };
  }
  return out;
};

/** What an agent is told of its own that does not stand on one page: one line, by `agentLost`. */
export const agentLostLine = (page: string, losses: ReadonlyArray<AgentLoss>): string | null => {
  if (losses.length === 0) return null;
  const quoted = (words: string) =>
    `“${words.length > 40 ? `${words.slice(0, 39).trimEnd()}…` : words}”`;
  const thing = ({ kind, words, into }: AgentLoss) =>
    into === true
      ? `what your ${words === "" ? "addition" : quoted(words)} went into`
      : words === ""
        ? `the ${kind} your change was on`
        : `the ${kind} your ${quoted(words)} stood in`;
  const clauses: Array<string> = [];
  for (const how of ["deleted", "took back", "changed"] as const)
    for (const who of new Set(losses.filter((one) => one.how === how).map((one) => one.who))) {
      const here = losses.filter((one) => one.how === how && one.who === who);
      const it = here.length > 1 ? "them" : "it";
      clauses.push(
        `${who ?? "someone not known here"} ${how} ${listOf(here.map(thing))}, before seeing ${it}${how === "changed" ? ", and that stands" : ""}`,
      );
    }
  const placeless = losses.filter((one) => one.how === "place");
  if (placeless.length > 0) {
    const named = [...new Set(placeless.map(({ words }) => words).filter((words) => words !== ""))];
    clauses.push(
      `your ${named.length === 0 ? "addition" : listOf(named.map(quoted))} found no place`,
    );
  }
  return `On ${page}, ${clauses.join("; ")}. Read the page again before you say what it holds.`;
};

/** Things listed as a sentence says them: "a", "a and b", "a, b and c". */
const listOf = (all: ReadonlyArray<string>): string =>
  all.length <= 1 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)!}`;

/** A line's first letter as a sentence starts it. */
const upperFirst = (words: string) => `${words.slice(0, 1).toUpperCase()}${words.slice(1)}`;

/**
 * What a conversation is told at its next words of what it wrote that did not go in, in the past
 * tense: a removal kept and a write cut each a line, for a page still there, by its name now
 * (`nameOf`, by the page's key; a file that is no text, by its name); it reads the page itself.
 */
export const keptLines = (
  kept: Readonly<Record<string, KeptWord>>,
  nameOf: (page: string) => string | null,
): ReadonlyArray<string> =>
  Object.entries(kept).flatMap(
    ([
      key,
      {
        who,
        cut,
        removal,
        emptied,
        replaced,
        changed: changedBy,
        over,
        lost,
        untaken,
        made,
        wroteGone,
        remade,
        goneWith: along,
        web,
      },
    ]) => {
      // A page it made, by the name it knows it by: said wherever the page is now, or gone.
      const maker =
        made === undefined
          ? []
          : [
              made.how === "renamed"
                ? `${upperFirst(made.by)} renamed ${made.page}, which you ${made.named === true ? "named so" : "made"}, to ${made.to ?? made.page}.`
                : made.how === "deleted"
                  ? `${upperFirst(made.by)} deleted ${made.page}, which you ${made.named === true ? "named so" : "made"}${made.history ? "; it is in History" : ""}.`
                  : `${upperFirst(made.by)} replaced ${made.page}, which you ${made.named === true ? "named so" : "made"}${made.history ? "; yours is in History" : ""}.`,
            ];
      // A page gone or made again, by the name it had: said wherever it is now, or gone.
      if (wroteGone !== undefined)
        maker.push(
          wroteGone.stands
            ? wroteGone.to === undefined
              ? `${upperFirst(wroteGone.by)} took away ${wroteGone.page}; what you wrote stands as a new page.`
              : `${wroteGone.page} had been moved to ${wroteGone.to}; your write made it anew.`
            : `${upperFirst(wroteGone.by)} took away ${wroteGone.page}, and that stands; what you wrote there did not go in.`,
        );
      if (web !== undefined)
        maker.push(
          web.why === null
            ? `${web.page} is a web page you saved, not a page of the design; it stays ${web.folder === true ? "where you saved it" : "in your copy"} and is not shown.`
            : `Your write of ${web.page} was not taken: it names ${web.why}; fonts and scripts of a design are its own, see the guide.`,
        );
      if (along !== undefined)
        maker.push(
          along.to === undefined
            ? `${upperFirst(along.by)} took away ${along.page}, where you had ${along.how} it.`
            : `${upperFirst(along.by)} renamed ${along.page}, where you had ${along.how} it, to ${along.to}.`,
        );
      if (remade !== undefined)
        maker.push(
          remade.to === undefined
            ? `${upperFirst(remade.by)} made ${remade.page} anew after you took it away.`
            : `${upperFirst(remade.by)} made ${remade.page} again after you moved it to ${remade.to}.`,
        );
      const page = nameOf(key);
      if (page === null) return maker;
      // A file that is no text (a picture, a font) has no page to read: what stands is the design's.
      const text = ["screen", "part", "theme", "manifest"].includes(designFileKind(page));
      if (!text && replaced !== undefined)
        return [
          `${replaced.length === 0 ? "Somebody" : upperFirst(replaced.join(" and "))} changed ${page} in the design after you did, and theirs stands; your copy holds it now. Look at it again before you say what it shows.`,
        ];
      if (cut && !text)
        return [
          `${page} did not go in: it changed in the design after it came into your copy, and the design's stands; your copy holds it now. Look at it again before you say what it shows.`,
        ];
      const names = who.join(" and ");
      const read = "Read the page again before you say what it holds.";
      const lines: Array<string> = [...maker];
      // Its page written anew is said once: by the maker's line where it made it.
      if (replaced !== undefined && made?.how !== "replaced")
        lines.push(
          `${upperFirst(replaced.join(" and "))} wrote ${page} whole since you wrote it, and that page stands in place of yours. Read it, and do not write it whole again unless you are asked to.`,
        );
      if (changedBy !== undefined)
        lines.push(
          `${upperFirst(changedBy.join(" and "))} changed ${page} since you wrote it. Read it before you write it again.`,
        );
      if (over !== undefined)
        lines.push(
          `On ${page} your write changed what ${over.join(" and ")} changed there, and yours stands. If you meant to keep theirs, put it back.`,
        );
      if (emptied === true)
        lines.push(
          `${page} was left unfinished in your copy (empty, or cut off inside a tag: look for a missing quote or >), so the design kept its page; your copy holds it again.`,
        );
      if (untaken === true)
        lines.push(
          `Your write of ${page} could not be taken into the design, so the design kept its page; your copy holds it again. Read it before you write it again.`,
        );
      // A change nobody can be named for (no person's, from a Mate not known here) is said as such.
      const changed = who.length === 0 ? "it was changed" : `${names} changed it`;
      if (removal)
        lines.push(`${page} was not deleted: ${changed} since it last came into your copy.`);
      const gone = lost === undefined ? null : agentLostLine(page, lost);
      if (gone !== null) lines.push(gone);
      if (cut)
        lines.push(
          who.length === 0
            ? `Part of what you wrote on ${page} did not go in: it would have set back what changed after you read the page. ${read}`
            : who.includes(OWN_CONVERSATION)
              ? `Part of what you wrote on ${page} did not go in: ${names} changed it there. ${read}`
              : `Part of what you wrote on ${page} did not go in: ${names}'s changes there stand. ${read}`,
        );
      return lines;
    },
  );

/**
 * Whom a told clash names for a step that stands: a person's step the person; any other (a
 * conversation's, another Mate's) its Mate, by its seat and `nameOf`. Nobody is named only for the
 * merge itself and for what could not be put in place.
 */
export const whoseStep = (
  one: { readonly step: { readonly seat: string }; readonly by?: DesignBy },
  nameOf: (mate: string) => string,
): DesignBy => {
  if (one.by?.kind === "person") return one.by;
  const mate = one.step.seat.split(".")[0]!;
  return { kind: "mate", id: mate, name: nameOf(mate) };
};

/**
 * What an agent's write, as taken, puts away of what a person changed, seen or not: hers to be
 * told of, with the way back, whoever asked for it.
 */
export const takenBy = (input: JudgedWrite): ReadonlyArray<Overwritten> => {
  const met = meetable(input);
  if (met === null || met.without === null) return [];
  // A thing of hers the write brings back as it was (`backAsTheirs`) takes nothing of hers: her
  // canvas tells her who brought it back.
  const back = new Set(input.said.flatMap((op) => (op.op === "restore" ? [op.id] : [])));
  return [...putAway(input, met.without, true).values()].filter(({ op }) => !back.has(op.id));
};

/** Whether nothing of a person's can be judged against an agent's write (theirsStand keeps all of hers). */
export const unjudged = (input: JudgedWrite): boolean => meetable(input)?.without === null;

/** The seat of what a page holds that its writer did not see and no step known here says. */
export const UNSEEN_SEAT = "";
/** Whose that is: a person nobody can name, as careful a hand as anybody's. */
const UNSEEN_BY: DesignBy = { kind: "person", id: "unseen", name: "Someone" };

/**
 * The steps a conversation's write of `file` is judged by (`theirsStand`): those known here, and,
 * where it last read the page whole (`seen`, at the counter `saw`) and no step known here on the
 * page but its making is at or before that look (the log no longer reaches back to it), what the
 * page as it stands holds that `seen` with the steps known since does not, as one step of a person
 * nobody can name, right after the look. Whose it was is forgotten; a person's change stands against the write all the same, and is
 * said without a name; another agent's stands too. A page never read whole: the steps known.
 */
export function judgedSteps<T extends { readonly step: OpStep; readonly by?: DesignBy }>(
  file: string,
  steps: ReadonlyArray<T>,
  look: { readonly saw: number; readonly seen: IdText } | null,
  page: IdText | null,
): ReadonlyArray<T | { readonly step: OpStep; readonly by: DesignBy }> {
  if (look === null || page === null) return steps;
  // A page's makes and drops, and undos, are kept whatever their age (`keptAfter`): only another
  // step at or before the look says the log reaches back to it.
  const reaches = steps.some(
    ({ step }) =>
      step.file === file &&
      step.clock <= look.saw &&
      step.ops.some((op) => op.op !== "make" && op.op !== "drop" && op.op !== "undo"),
  );
  if (reaches) return steps;
  // What the steps known since the look explain (its own writes, another's heard live) is theirs:
  // only what is left between that and the page is nobody's known.
  const since = steps
    .map(({ step }) => step)
    .filter((step) => step.file === file && step.clock > look.saw);
  const explained =
    since.length === 0 ? look.seen : (fileNow(file, look.seen, since).file ?? look.seen);
  const stamp = { seat: UNSEEN_SEAT, clock: look.saw + 1 };
  const ops = fileOps(file, explained, page.text, stamp);
  return ops.length === 0
    ? steps
    : [{ step: { ...stamp, file, ops: [...ops] }, by: UNSEEN_BY }, ...steps];
}

/**
 * A thing a person took away (deleted it, or took back its making) that a write puts in again with
 * the same bytes at the same place (the same parent, after the same thing or what is left of it)
 * is that thing again: it comes back under its own id (a restore), so whoever took it away is told
 * who brought it back. Whether the writer carried it along or was asked for it is not known here:
 * nothing it writes is dropped, and anything else it puts in is its own new thing.
 */
const backAsTheirs = (input: JudgedWrite, said: ReadonlyArray<Op>): ReadonlyArray<Op> => {
  if (!said.some((op) => op.op === "insert")) return said;
  const here = new Set(["body", ...input.page.ids.values()]);
  const steps = input.steps.filter(({ step }) => step.file === input.file);
  const stepAt = (stamp: { readonly seat: string; readonly clock: number }) =>
    steps.find(({ step }) => step.seat === stamp.seat && step.clock === stamp.clock)?.step;
  type Gone = {
    readonly html: string;
    readonly ids: ReadonlyArray<Id>;
    readonly parent: Id;
    readonly after: Id | null;
  };
  /** Everything taken away, as it stood: what a place after a thing gone is left as. */
  const away = new Map<Id, Gone>();
  /** Of those, what a person took away. */
  const theirs = new Set<Id>();
  for (const { step, by } of steps)
    step.ops.forEach((op) => {
      const took: Array<readonly [Id, Gone]> =
        op.op === "delete"
          ? [[op.id, { html: op.was, ids: op.ids, parent: op.parent, after: op.after }]]
          : op.op === "undo"
            ? (stepAt(op.of)?.ops ?? []).flatMap((one): Array<readonly [Id, Gone]> =>
                one.op === "insert"
                  ? [
                      [
                        one.id,
                        {
                          html: one.html,
                          ids: insertedIds(one),
                          parent: one.parent,
                          after: one.after,
                        },
                      ],
                    ]
                  : [],
              )
            : [];
      for (const [id, one] of took) {
        away.set(id, one);
        if (by?.kind === "person") theirs.add(id);
      }
    });
  /** A place after `after`, and after what is left of it where it is gone. */
  const places = (after: Id | null): ReadonlyArray<Id | null> => {
    const out: Array<Id | null> = [after];
    for (let at = after; at !== null && !here.has(at) && out.length < 64;) {
      at = away.get(at)?.after ?? null;
      out.push(at);
      if (at === null || !away.has(at)) break;
    }
    return out;
  };
  const plain = (html: string) => html.replace(/\s+/gu, " ").trim();
  const back = new Map<Id, Id>();
  /** Every element of a new one brought back, by the id it stands under. */
  const called = new Map<Id, Id>();
  const ops = said.map((op): Op => {
    if (op.op !== "insert") return op;
    const id = [...theirs].find((one) => {
      const was = away.get(one)!;
      return (
        !here.has(one) &&
        !back.has(one) &&
        was.parent === op.parent &&
        plain(was.html) === plain(op.html) &&
        places(was.after).includes(op.after)
      );
    });
    if (id === undefined) return op;
    const was = away.get(id)!;
    back.set(op.id, id);
    insertedIds(op).forEach((one, at) => called.set(one, was.ids[at] ?? one));
    return { op: "restore", id, was: was.html, ids: was.ids, parent: op.parent, after: op.after };
  });
  if (back.size === 0) return said;
  // The write's own new one is the thing brought back: what it put in after it stands after that
  // thing, and a line's words name it so (else the line is laid without it, and it beside them).
  const wordsOf = (runs: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
    runs.map((run) =>
      typeof run === "string" || "break" in run
        ? run
        : { ...run, node: called.get(run.node) ?? run.node, runs: wordsOf(run.runs) },
    );
  return ops.map((op) =>
    op.op === "runs"
      ? { ...op, to: wordsOf(op.to) }
      : "after" in op && op.after != null && back.has(op.after)
        ? { ...op, after: back.get(op.after)! }
        : op,
  );
};

/** An agent's write as the law takes it (`theLaw`), with what of a person's it brings back as theirs. */
export const theirsStand = (input: JudgedWrite): ReadonlyArray<Op> =>
  backAsTheirs(input, theLaw(input));

/**
 * An agent's write (`said`), less what of it would put away a change a person made that stands
 * against it: one its copy never held (her steps later than `saw`, its last put-in), or one made
 * during the work (`during`). Of the same thing her words, or a look of hers, stand; the rest of
 * the write (its other values, its things and their places) is taken. One that its copy held and
 * the write changes otherwise stands: the later. Of the agent's ops on that thing, the first whose
 * leaving out keeps hers goes; where none alone does, all its values on that thing go.
 */
const theLaw = (input: JudgedWrite): ReadonlyArray<Op> => {
  const met = meetable(input);
  if (met === null) return input.said;
  const { theirs, without } = met;
  // Nothing can be judged (no case known reaches it; the take says it once): all of hers stands.
  if (without === null) {
    const hers = new Set(theirs.flatMap(({ step }) => step.ops.flatMap(thingsOf)));
    return input.said.filter((op) => !thingsOf(op).some((id) => hers.has(id)));
  }
  const values = (op: Op, id: Id) =>
    "id" in op &&
    op.id === id &&
    (op.op === "text" ||
      op.op === "runs" ||
      op.op === "class" ||
      op.op === "style" ||
      op.op === "attr" ||
      op.op === "move");
  // What of hers the write puts away and stands against it.
  const standing = (ops: ReadonlyArray<Op>) => {
    const met = [...putAway({ ...input, said: ops }, without, true)];
    return new Map(
      met.filter(
        ([, one]) =>
          one.mine.step.clock > (one.gone ? (input.sawWhole ?? input.saw) : input.saw) ||
          (one.gone && input.during?.has(stepFileKey(one.mine.step)) === true) ||
          (!one.gone && input.during?.get(stepFileKey(one.mine.step)) === true),
      ),
    );
  };
  // A theme or design.json: her token or entry that stands keeps its value, whatever op of the
  // write set it otherwise, inside a whole write too (the rest of the whole stands).
  if (isKeyed(input.file)) {
    const kept = standing(input.said);
    if (kept.size === 0) return input.said;
    return input.said.flatMap((op): ReadonlyArray<Op> => {
      if ((op.op === "token" || op.op === "entry") && kept.has(op.id)) return [];
      if (op.op !== "whole" || op.to === null) return [op];
      let to = op.to;
      for (const id of kept.keys())
        to = withKey(input.file, to, id, keyValueOf(input.file, input.page.text, id));
      return [{ ...op, to }];
    });
  }
  // A line of hers the write takes away and puts in anew at its place, rebuilt (another look, its
  // words broken anew), seen or not: it is her line said again, taking the new start tag's classes
  // and attributes and its words, judged below as any change of it (hers stand where it never saw
  // them, or where it writes back the words from before them).
  const lineOf = (text: string, ids: IdMap, id: Id) => {
    const tree = readScreen(text);
    const at = [...ids].find(([, one]) => one === id)?.[0];
    const node = [...tree.nodes.values()]
      .filter((one) => one.id !== tree.body)
      .toSorted((x, y) => x.range[0] - y.range[0])[at ?? -1];
    return node === undefined || node.children.length > 0 ? undefined : node;
  };
  let ops: ReadonlyArray<Op> = input.said;
  for (const [, { mine: change, op: hers, gone }] of putAway(
    { ...input, said: ops },
    without,
    true,
  )) {
    const taken = ops.find((op) => op.op === "delete" && op.id === hers.id);
    if (!gone || taken?.op !== "delete") continue;
    const rebuilt = ops.find(
      (op) => op.op === "insert" && op.parent === taken.parent && op.after === taken.after,
    );
    const mine = lineOf(input.page.text, input.page.ids, hers.id);
    if (rebuilt?.op !== "insert" || mine === undefined) continue;
    const made = readScreen(rebuilt.html);
    const root = made.nodes.get(made.nodes.get(made.body)!.children[0] ?? "");
    if (root?.tag !== mine.tag) continue;
    // One it saw is hers again only as plain words: words broken by marks it wrote are its own.
    const words =
      root.children.length === 0 && root.text !== null && mine.text !== null
        ? { to: root.text, from: mine.text }
        : null;
    const seen =
      change.step.clock <= input.saw && input.during?.get(stepFileKey(change.step)) !== true;
    if (seen && words === null) continue;
    const classes = (one: typeof root) =>
      new Set((one.attributes.get("class") ?? "").split(/\s+/u).filter(Boolean));
    const [was, now] = [classes(mine), classes(root)];
    const names = new Set([...mine.attributes.keys(), ...root.attributes.keys()]);
    names.delete("class");
    ops = [
      ...ops.filter((op) => op !== taken && op !== rebuilt),
      ...[...was]
        .filter((name) => !now.has(name))
        .map((name): Op => ({ op: "class", id: hers.id, name, to: false, from: true })),
      ...[...now]
        .filter((name) => !was.has(name))
        .map((name): Op => ({ op: "class", id: hers.id, name, to: true, from: false })),
      ...[...names].flatMap((name): ReadonlyArray<Op> => {
        const [from, to] = [mine.attributes.get(name) ?? null, root.attributes.get(name) ?? null];
        return from === to ? [] : [{ op: "attr", id: hers.id, name, to, from }];
      }),
      // Its plain words; words broken by marks the line keeps as hers.
      ...(words === null || words.to === words.from
        ? []
        : [{ op: "text", id: hers.id, ...words } as const]),
    ];
  }
  // A thing of hers the write takes away whole (one she made or changed since it last saw the page)
  // is hers still: her change belongs to the thing, not to its id. Taken by itself, that deletion
  // goes. Taken with what held it: where the write puts in, in the same step, an element that reads
  // as hers did before her change (of several alike, the one at her thing's place among them), that
  // one is hers from then on: hers takes its place, so her change shows there, once. Else, where the
  // write puts in an element of the holder's tag and name at its place, hers goes into that one, at
  // its own depth and place there. Else the holder is dropped, and hers with it: told as taken.
  /** A page's elements in document order (its body aside), each by its id and back. */
  const readOf = (page: IdText) => {
    const tree = readScreen(page.text);
    const order = [...tree.nodes.values()]
      .filter((one) => one.id !== tree.body)
      .toSorted((x, y) => x.range[0] - y.range[0]);
    const idOf = (node: NodeId | null) =>
      node === null || node === tree.body
        ? "body"
        : (page.ids.get(order.findIndex((one) => one.id === node)) ?? "body");
    const nodeOf = (id: Id) => order[[...page.ids].find(([, one]) => one === id)?.[0] ?? -1];
    return { tree, order, idOf, nodeOf };
  };
  const where = (id: Id) => {
    const { tree, order, idOf, nodeOf } = readOf(input.page);
    const node = nodeOf(id);
    if (node === undefined) return undefined;
    const siblings = tree.nodes.get(node.parent ?? tree.body)!.children;
    const place = siblings.indexOf(node.id);
    // Its own and what it holds, in document order, itself first.
    const inside = order.flatMap((one, n) =>
      one.range[0] >= node.range[0] && one.range[1] <= node.range[1]
        ? [input.page.ids.get(n)!]
        : [],
    );
    // Its places among its holders' children, from the holder `top` down.
    const pathFrom = (top: Id) => {
      const path: Array<{ readonly tag: string; readonly place: number }> = [];
      for (let at = tree.nodes.get(node.parent ?? tree.body); at !== undefined;) {
        if (idOf(at.id) === top) return path;
        const up = tree.nodes.get(at.parent ?? tree.body);
        if (up === undefined || at.id === tree.body) return null;
        path.unshift({ tag: at.tag, place: up.children.indexOf(at.id) });
        at = up;
      }
      return null;
    };
    return {
      source: input.page.text.slice(node.range[0], node.range[1]),
      parent: idOf(node.parent),
      after: place > 0 ? idOf(siblings[place - 1]!) : null,
      place,
      inside,
      pathFrom,
    };
  };
  const startOf = (html: string) => {
    const tree = readScreen(`<template>${html}</template>`);
    const order = [...tree.nodes.values()]
      .filter((one) => one.id !== tree.body)
      .toSorted((x, y) => x.range[0] - y.range[0]);
    const root = tree.nodes.get(tree.nodes.get(tree.body)!.children[0] ?? "");
    return root === undefined
      ? undefined
      : { tag: root.tag, name: root.attributes.get("data-name") ?? null, root, tree, order };
  };
  const writeClock = Math.max(0, ...input.steps.map(({ step }) => step.clock)) + 1;
  for (const [, { op: hers, gone }] of standing(ops)) {
    const taking = ops.find(
      (op) => op.op === "delete" && (op.id === hers.id || op.ids.includes(hers.id)),
    );
    const it = where(hers.id);
    if (!gone || taking?.op !== "delete" || it === undefined) continue;
    if (taking.id === hers.id) {
      ops = ops.filter((op) => op !== taking);
      continue;
    }
    const kept: Op = {
      ...taking,
      ids: taking.ids.filter((id) => !it.inside.includes(id)),
      was: taking.was.replace(it.source, ""),
    };
    const twin = twinOf(input.file, input.page, without, ops, taking, hers.id, writeClock);
    if (twin !== null) {
      // Hers takes the place of the one put in that reads as hers did: what named that one, or
      // what it held, names hers; what the piece held after it counts on without it.
      const piece = startOf(twin.insert.html)!;
      const node = piece.order[twin.at]!;
      const size = piece.order.filter(
        (one) => one.range[0] >= node.range[0] && one.range[1] <= node.range[1],
      ).length;
      if (size === it.inside.length) {
        const made = insertedIds(twin.insert);
        const named = new Map<Id, Id>();
        made.forEach((id, n) => {
          if (n >= twin.at && n < twin.at + size) named.set(id, it.inside[n - twin.at]!);
          else if (n >= twin.at + size) named.set(id, made[n - size]!);
        });
        const rename = (op: Op): Op => {
          const out: Record<string, unknown> = { ...op };
          for (const field of ["id", "parent", "after"] as const)
            if (typeof out[field] === "string" && named.has(out[field] as Id))
              out[field] = named.get(out[field] as Id);
          return out as Op;
        };
        const offset = "<template>".length;
        const [from, to] = [node.range[0] - offset, node.range[1] - offset];
        const rest =
          twin.at === 0
            ? null
            : {
                ...twin.insert,
                html: twin.insert.html.slice(0, from) + twin.insert.html.slice(to),
              };
        ops = [
          ...ops.flatMap((op): ReadonlyArray<Op> =>
            op === taking
              ? [kept]
              : op === twin.insert
                ? rest === null
                  ? []
                  : [rest]
                : [rename(op)],
          ),
          {
            op: "move" as const,
            id: hers.id,
            parent: twin.at === 0 ? twin.insert.parent : twin.parent,
            after: twin.at === 0 ? twin.insert.after : twin.after,
            from: { parent: it.parent, after: it.after },
          },
        ];
        continue;
      }
    }
    // Its holder put in anew at the holder's place (the one before it may be said anew too).
    const holder = startOf(taking.was);
    const anew = new Set(ops.flatMap((op) => (op.op === "delete" ? [op.id] : [])));
    const into = ops.find((op): op is Extract<Op, { op: "insert" }> => {
      if (op.op !== "insert" || op.parent !== taking.parent) return false;
      if (op.after !== taking.after && (taking.after === null || !anew.has(taking.after)))
        return false;
      const made = startOf(op.html);
      return made !== undefined && made.tag === holder?.tag && made.name === holder.name;
    });
    const path = it.pathFrom(taking.id);
    const made = into === undefined ? undefined : startOf(into.html);
    let parent = made?.root;
    for (const step of path ?? []) {
      const next = parent?.children[step.place];
      parent = next === undefined ? undefined : made!.tree.nodes.get(next);
      if (parent?.tag !== step.tag) parent = undefined;
    }
    if (into === undefined || made === undefined || path === null || parent === undefined) continue;
    const ids = insertedIds(into);
    const idIn = (node: NodeId) => ids[made.order.findIndex((one) => one.id === node)]!;
    const before =
      it.place > 0 ? parent.children[Math.min(it.place, parent.children.length) - 1] : undefined;
    ops = [
      ...ops.map((op) => (op === taking ? kept : op)),
      {
        op: "move" as const,
        id: hers.id,
        parent: idIn(parent.id),
        after: before === undefined ? null : idIn(before),
        from: { parent: it.parent, after: it.after },
      },
    ];
  }
  for (const [key, { op: hers, gone }] of standing(ops)) {
    if (gone) continue;
    const less = (one: Op) => ops.filter((op) => op !== one);
    const alone = ops
      .filter((op) => values(op, hers.id))
      .find((one) => !putAway({ ...input, said: less(one) }, without).has(key));
    ops = alone === undefined ? ops.filter((op) => !values(op, hers.id)) : less(alone);
  }
  return ops;
};

/** What a write an agent is about to make from `seen` would put away. Empty: let it through. */
export const staleWrite = (
  input: AgentWrite & { readonly seen: IdText },
): ReadonlyArray<StaleChange> =>
  [...putAway(input, input.seen).values()].map(({ mine, op }) => {
    const words = op.op === "text" ? op.to : op.op === "runs" ? wordsOf(op.to) : undefined;
    return {
      by: mine.by!.name,
      thing: nameIn(input.page.text, [...input.page.ids.values()], op.id),
      ...(words === undefined || words === "" ? {} : { words }),
    };
  });

/** A page as `holdsOp` asks it. */
interface Shown {
  readonly page: IdText;
  readonly ids: ReadonlySet<Id>;
}
/** Whether a page holds what an op sets: its thing is there, and saying it again changes nothing. */
const holdsOp = (file: string, { page, ids }: Shown, op: Op): boolean =>
  "id" in op &&
  typeof op.id === "string" &&
  ids.has(op.id) &&
  fileNow(file, page, [{ seat: "again", clock: 1, file, ops: [op] }]).file?.text === page.text;
/** A theme or design.json: what is in it is said token by token, entry by entry (`keysChanged`). */
const isKeyed = (file: string) => ["theme", "manifest"].includes(designFileKind(file));
/** The tokens or entries an op of `file` changes, by id. */
const keysOf = (file: string, op: Op): ReadonlyArray<Id> =>
  keysChanged(file, op).flatMap((one) =>
    "id" in one && typeof one.id === "string" ? [one.id] : [],
  );
/** Every element's text in a page, by its id, and its place in document order (its body aside). */
const sourcesOf = (page: IdText) => {
  const tree = readScreen(page.text);
  const order = [...tree.nodes.values()]
    .filter((one) => one.id !== tree.body)
    .toSorted((x, y) => x.range[0] - y.range[0]);
  const byId = new Map<
    Id,
    { readonly source: string; readonly at: number; readonly node: NodeId }
  >();
  order.forEach((node, at) => {
    const id = page.ids.get(at);
    if (id !== undefined)
      byId.set(id, { source: page.text.slice(node.range[0], node.range[1]), at, node: node.id });
  });
  return { tree, order, byId };
};

/**
 * Of what a write (`ops`) puts in, the element that reads as `id` read before a person's change
 * (`without`, the page without her steps): of several alike, the one at her thing's place among
 * those alike in what the write takes away (`taking`). With its insert, its place in that insert's
 * piece, and where it stands on the page the write leaves. Null: none.
 */
const twinOf = (
  file: string,
  page: IdText,
  without: IdText,
  ops: ReadonlyArray<Op>,
  taking: { readonly ids: ReadonlyArray<Id> },
  id: Id,
  clock: number,
) => {
  const was = sourcesOf(without);
  const before = was.byId.get(id);
  if (before === undefined) return null;
  const meant = meaningOf(before.source);
  const old = taking.ids
    .flatMap((one) => {
      const it = was.byId.get(one);
      return it !== undefined && meaningOf(it.source) === meant ? [[one, it.at] as const] : [];
    })
    .toSorted((a, b) => a[1] - b[1])
    .map(([one]) => one);
  const k = old.indexOf(id);
  if (k < 0) return null;
  const left = fileNow(file, page, [{ seat: "write", clock, file, ops }]).file;
  if (left === null) return null;
  const now = sourcesOf(left);
  const alike = ops
    .flatMap((op) =>
      op.op === "insert"
        ? insertedIds(op).flatMap((one, at) => {
            const it = now.byId.get(one);
            return it !== undefined && meaningOf(it.source) === meant
              ? [{ insert: op, at, place: it.at, node: it.node }]
              : [];
          })
        : [],
    )
    .toSorted((a, b) => a.place - b.place);
  const chosen = alike[Math.min(k, alike.length - 1)];
  if (chosen === undefined) return null;
  const idOf = (node: NodeId | null) =>
    node === null || node === now.tree.body
      ? "body"
      : (left.ids.get(now.order.findIndex((one) => one.id === node)) ?? "body");
  const node = now.tree.nodes.get(chosen.node)!;
  const siblings = now.tree.nodes.get(node.parent ?? now.tree.body)!.children;
  const place = siblings.indexOf(node.id);
  return {
    insert: chosen.insert,
    at: chosen.at,
    parent: idOf(node.parent),
    after: place > 0 ? idOf(siblings[place - 1]!) : null,
  };
};

/**
 * The value an op of a step speaks of, as a page reads it: an element's words, a class, a look, an
 * attribute or its place; a key's value in a theme or design.json. Null where the page lacks it.
 * What two pages say of one value is compared by it, whatever ops brought each.
 */
const valueIn = (file: string, page: IdText | null, op: Op): string | null => {
  if (page === null) return null;
  if (isKeyed(file)) {
    const [id] = keysOf(file, op);
    return id === undefined ? null : JSON.stringify(keyValueOf(file, page.text, id) ?? null);
  }
  if (!("id" in op) || typeof op.id !== "string") return null;
  const tree = readScreen(page.text);
  const order = [...tree.nodes.values()]
    .filter((one) => one.id !== tree.body)
    .toSorted((x, y) => x.range[0] - y.range[0]);
  const at = [...page.ids].find(([, one]) => one === op.id)?.[0];
  const node = at === undefined ? undefined : order[at];
  if (node === undefined) return null;
  const idOf = (one: NodeId | null) =>
    one === null || one === tree.body
      ? "body"
      : (page.ids.get(order.findIndex((other) => other.id === one)) ?? "?");
  const classes = new Set((node.attributes.get("class") ?? "").split(/\s+/u).filter(Boolean));
  const declared = (prop: string) =>
    readDeclarations(node.attributes.get("style") ?? "").get(prop) ?? null;
  switch (op.op) {
    case "text":
    case "runs": {
      const source = page.text.slice(node.range[0], node.range[1]);
      return source.replace(/^<[^>]*>/u, "").replace(/<\/[^>]*>$/u, "");
    }
    case "class":
      return String(classes.has(op.name));
    case "style":
      return JSON.stringify([
        [...op.add, ...op.drop].filter((one) => classes.has(one)).toSorted(),
        declared(op.prop),
      ]);
    case "attr":
      return op.name.startsWith("style:")
        ? declared(op.name.slice("style:".length))
        : (node.attributes.get(op.name) ?? null);
    case "move": {
      const siblings = tree.nodes.get(node.parent ?? tree.body)?.children ?? [];
      const place = siblings.indexOf(node.id);
      return JSON.stringify([idOf(node.parent), place > 0 ? idOf(siblings[place - 1]!) : null]);
    }
    default:
      return "there";
  }
};

/** An element's text in a page whose elements have `ids` in document order (its body aside); null: none. */
const elementSource = (page: IdText, id: Id): string | null => {
  const at = [...page.ids].find(([, one]) => one === id)?.[0];
  if (at === undefined) return null;
  const tree = readScreen(page.text);
  const node = [...tree.nodes.values()]
    .filter((one) => one.id !== tree.body)
    .toSorted((x, y) => x.range[0] - y.range[0])[at];
  return node === undefined ? null : page.text.slice(node.range[0], node.range[1]);
};
/** The elements an op says something of. */
const thingsOf = (op: Op): ReadonlyArray<Id> => [
  ...("id" in op && typeof op.id === "string" ? [op.id] : []),
  ...(op.op === "delete" || op.op === "restore" ? op.ids : []),
  ...(op.op === "insert" ? insertedIds(op) : []),
  ...(op.op === "runs" ? [...op.to, ...op.from].flatMap(runIds) : []),
];
const runIds = (run: WordRun): ReadonlyArray<Id> =>
  typeof run === "string" || "break" in run ? [] : [run.node, ...run.runs.flatMap(runIds)];
/** A line's words as they read, its things' own words in place. */
const wordsOf = (runs: ReadonlyArray<WordRun>): string =>
  runs
    .map((run) => (typeof run === "string" ? run : "break" in run ? " " : wordsOf(run.runs)))
    .join("")
    .replace(/\s+/gu, " ")
    .trim();

/** What a thing is called, as Layers says it, and its tag. */
export interface ThingName {
  readonly label: string;
  readonly tag?: string;
}

/**
 * The name of the element `id` in a page's text whose elements have `ids` in document order (its
 * body aside): as Layers says it. Null where the text holds no element of that id.
 */
export const nameIn = (text: string, ids: ReadonlyArray<Id>, id: Id): ThingName | null => {
  const at = ids.indexOf(id);
  if (at < 0) return null;
  const tree = readScreen(text);
  const node = [...tree.nodes.values()]
    .filter((one) => one.id !== tree.body)
    .toSorted((x, y) => x.range[0] - y.range[0])[at];
  return node === undefined ? null : { label: node.label, tag: node.tag };
};

/**
 * What a lost op's thing is called where it last stood here, as Layers says it: in the deletion
 * that took it (`steps` holds the step `by`), else in the page `now`, else in the op itself, else
 * in the step that made it or brought it back (taken away by its maker's undo). Null for none.
 */
export const lostName = (
  { op, by, mine, id: given, line, over }: LostHere,
  steps: ReadonlyArray<OpStep>,
  now: IdText | null,
): ThingName | null => {
  // A typing whose words gave way: said by her own words, never by those that stand.
  if (over === true && (op.op === "runs" || op.op === "text")) {
    const tag = now === null ? undefined : nameIn(now.text, [...now.ids.values()], op.id)?.tag;
    const label = (op.op === "text" ? op.to : wordsIn(op.to).join(" ")).trim();
    return { label, ...(tag === undefined ? {} : { tag }) };
  }
  // An undo that did not stand names the first thing its step put in (a page's has none).
  const undone =
    op.op === "undo"
      ? steps
          .find(
            (step) =>
              step.seat === op.of.seat &&
              step.clock === op.of.clock &&
              step.file === mine.step.file,
          )
          ?.ops.find((each) => each.op === "insert")
      : undefined;
  // The line whose words were changed around the thing names what was changed.
  const thing = given ?? line;
  const id =
    thing ??
    ("id" in op && typeof op.id === "string" ? op.id : undone?.op === "insert" ? undone.id : null);
  if (id === null) return null;
  const took =
    by === undefined
      ? undefined
      : steps.find((step) => step.seat === by.seat && step.clock === by.clock);
  const piece = took?.ops.flatMap((each) =>
    each.op === "delete" && each.ids.includes(id) ? [each] : [],
  )[0];
  const made = steps
    .flatMap((step) => (step.file === mine.step.file ? step.ops : []))
    .findLast(
      (each) =>
        (each.op === "insert" && insertedIds(each).includes(id)) ||
        (each.op === "restore" && each.ids.includes(id)),
    );
  return (
    (piece === undefined ? null : nameIn(`<body>${piece.was}</body>`, piece.ids, id)) ??
    (now === null ? null : nameIn(now.text, [...now.ids.values()], id)) ??
    (op.op === "insert" ? nameIn(`<body>${op.html}</body>`, insertedIds(op), id) : null) ??
    (made?.op === "insert"
      ? nameIn(`<body>${made.html}</body>`, insertedIds(made), id)
      : made?.op === "restore"
        ? nameIn(`<body>${made.was}</body>`, made.ids, id)
        : null)
  );
};

/**
 * What a person is told of their ops that found no place (law 7), in one word (`kind`): `gone`
 * where a deletion took the thing away, `undone` where its maker's undo did, `both` where her
 * typing's words gave way to another's on the line (`over`), naming whoever made that step;
 * `since` for an undo refused because somebody built on what it would take (`builtOn`), and for
 * one the fold does not let stand (a page another drew in since); else `unplaced`, nobody named.
 * `handOf` says whose hand a step was, `nameOf` what the thing is called where it last stood here.
 */
export const lostNotes = (
  lost: ReadonlyArray<LostHere>,
  handOf: (stamp: { readonly seat: string; readonly clock: number }) => DesignBy | undefined,
  nameOf: (lost: LostHere) => ThingName | null,
  /** Whether the step that took the thing away was its maker's undo, not a deletion. */
  tookBack: (lost: LostHere) => boolean,
  mate: DesignBy,
  /** Undos not taken back because somebody built on what they would take: changed since, not lost. */
  builtOn = false,
): ReadonlyArray<DesignClash> => {
  // A mark that came back or went in a line whose words the same step's loss names too says
  // nothing more: the line alone is named (its words).
  const lines = new Set(
    lost.flatMap(({ mine, op, by }) =>
      (op.op === "runs" || op.op === "text") && by !== undefined
        ? [`${stepKey(mine.step)}\n${stepKey(by)}\n${op.id}`]
        : [],
    ),
  );
  const marked = ({ mine, op, by }: LostHere) =>
    by !== undefined &&
    (op.op === "delete" || op.op === "restore" || op.op === "insert") &&
    op.parent !== undefined &&
    lines.has(`${stepKey(mine.step)}\n${stepKey(by)}\n${op.parent}`);
  return lost
    .filter((one) => !marked(one))
    .map((one) => {
      const { mine, op, by } = one;
      // A step of this Mate's own seat with no hand is its agent's: named by the Mate.
      const who =
        one.unsaved !== undefined
          ? one.unsaved.madeBy
          : by === undefined
            ? undefined
            : (handOf(by) ?? (by.seat === mate.id ? mate : undefined));
      const name = nameOf(one);
      return {
        file: mine.step.file,
        of:
          op.op === "text" || op.op === "runs" || one.line !== undefined
            ? "words"
            : op.op === "move" || op.op === "insert"
              ? "place"
              : op.op === "style" || op.op === "class" || op.op === "attr"
                ? "look"
                : op.op === "token"
                  ? "variable"
                  : op.op === "entry"
                    ? op.id.startsWith("/notes/")
                      ? "note"
                      : "settings"
                    : "all",
        // A variable by its name, as a merge says it.
        label: op.op === "token" ? (op.id.slice(2).split("@")[0] ?? "") : (name?.label ?? ""),
        ...(name?.tag === undefined ? {} : { tag: name.tag }),
        ...(one.id !== undefined ? { id: one.id } : "id" in op ? { id: op.id } : {}),
        kind:
          builtOn || op.op === "undo"
            ? "since"
            : one.after !== undefined
              ? one.after
              : by === undefined
                ? "unplaced"
                : one.over === true
                  ? "both"
                  : tookBack(one)
                    ? "undone"
                    : "gone",
        ...(one.after === undefined ? {} : { after: true as const }),
        ...(one.gone === true ? { gone: true as const } : {}),
        ...(one.unsaved === undefined ? {} : { unsaved: true as const }),
        who: who === undefined ? [] : [who],
        lost: [mine.by ?? handOf(mine.step) ?? mate],
        // The step that took it: what a canvas tells one write by, once.
        ...(by === undefined ? {} : { step: { seat: by.seat, clock: by.clock } }),
      };
    });
};

/** A step as every Mate knows it: by its seat, its counter and its file, never by fewer. */
export const stepFileKey = (step: {
  readonly seat: string;
  readonly clock: number;
  readonly file: string;
}): string => `${step.seat}\n${String(step.clock)}\n${step.file}`;

/**
 * A canvas's step taken again by its stamp: said again with no ops, its canvas took back a step of
 * its own no save holds yet (one that waited on a thing that went with its maker), and the newest
 * of a stamp counts: what this Mate keeps of it is emptied. Null where it is no such step: one with
 * ops, sent again after a lost answer, stays as it was taken; one a save holds is no longer here.
 */
export function emptiedAgain<M extends { readonly step: OpStep }>(
  mine: ReadonlyArray<M>,
  sent: OpStep,
): ReadonlyArray<M> | null {
  if (sent.ops.length > 0) return null;
  const at = mine.findIndex(({ step }) => stepFileKey(step) === stepFileKey(sent));
  if (at < 0 || mine[at]!.step.ops.length === 0) return null;
  return mine.map((one, n) => (n === at ? { ...one, step: { ...one.step, ops: [] } } : one));
}

/**
 * A save's book (`Design-Ops`): by seat and file, the latest counter of the steps it holds. It
 * claims no step it does not carry: under a seat's first step this Mate keeps that the save does
 * not carry, in any file (a step that moved to a page named apart may have been heard under the
 * name it was made on). What it carries above that is held by its stamp, as every carried step.
 */
export function bookOf(
  ready: ReadonlyArray<{ readonly step: OpStep }>,
  mine: ReadonlyArray<{ readonly step: OpStep }>,
): Record<string, Record<string, number>> {
  const carried = new Set(ready.map(({ step }) => stepFileKey(step)));
  const left = new Map<string, number>();
  for (const { step } of mine)
    if (!carried.has(stepFileKey(step)))
      left.set(step.seat, Math.min(left.get(step.seat) ?? Infinity, step.clock));
  const holds: Record<string, Record<string, number>> = {};
  for (const { step } of ready) {
    if (step.clock >= (left.get(step.seat) ?? Infinity)) continue;
    holds[step.seat] = {
      ...holds[step.seat],
      [step.file]: Math.max(holds[step.seat]?.[step.file] ?? -Infinity, step.clock),
    };
  }
  return holds;
}

/**
 * The design at this Mate (SAVES-OPS.md §3): `save`, the project with this Mate's own steps that
 * may go; `see`, that and every other Mate's live steps, as a person here sees it. Another
 * Mate's live steps in a file its own save has not followed within `within` are taken out
 * (`dropped`). Per file, a save holds this Mate's steps in their order up to the first that has
 * an op waiting for another's unsaved step; that one and the later wait whole, so its counter
 * per file says which steps it holds. `lost`: ops of this Mate's that find no place on the
 * screen now, to be told once; the steps keep them until a save holds them.
 */
export function putTogether(input: {
  readonly seat: string;
  readonly project: ReadonlyMap<string, IdText>;
  readonly mine: ReadonlyArray<Mine>;
  readonly theirs: ReadonlyArray<Theirs>;
  readonly log: ReadonlyArray<OpStep>;
  /** The others' steps let go here before (`DesignRecord.dropped`): named let go in `holds`. */
  readonly letGo?: ReadonlyArray<{
    readonly seat: string;
    readonly clock: number;
    readonly file: string;
  }>;
  readonly now: number;
  readonly within: number;
  /**
   * Whether the saves' steps of a seat on a file are said in what a text holds (`holds`): those of
   * a seat with nothing on it logged lately no canvas can still hold apart. Absent: every seat.
   */
  readonly saidOf?: (seat: string, file: string) => boolean;
}): {
  readonly save: ReadonlyMap<string, IdText>;
  readonly see: ReadonlyMap<string, IdText>;
  /** Per file of `see`, the steps its text holds (`holdsSaid`). */
  readonly holds: ReadonlyMap<string, HoldsSaid>;
  /** The steps the save holds. */
  readonly ready: ReadonlyArray<Mine>;
  /** What stays of this Mate's own: every step, whole, until a save holds it. */
  readonly mine: ReadonlyArray<Mine>;
  readonly theirs: ReadonlyArray<Theirs>;
  readonly dropped: ReadonlyArray<Theirs>;
  readonly lost: ReadonlyArray<LostHere>;
} {
  const key = (step: { readonly seat: string; readonly file: string }) =>
    `${step.seat}\n${step.file}`;
  const lastAt = new Map<string, number>();
  for (const { step, at } of input.theirs)
    lastAt.set(key(step), Math.max(lastAt.get(key(step)) ?? -Infinity, at));
  const late = (one: Theirs) => lastAt.get(key(one.step))! + input.within <= input.now;
  const dropped = input.theirs.filter(late);
  const theirs = input.theirs.filter((one) => !late(one));
  // A page made again folds from the project only where its saves hold its make (`fileNow`).
  const { book: holds, above } = logBook(input.log, [
    ...input.mine.map(({ step }) => step),
    ...input.theirs.map(({ step }) => step),
  ]);
  const put = designOps({
    project: input.project,
    holds,
    known: input.log,
    seat: input.seat,
    mine: input.mine.map(({ step }) => step),
    theirs: theirs.map(({ step }) => step),
    dropped: dropped.map(({ step }) => step),
  });
  const readyKeys = new Set(put.ready.map(stepFileKey));
  const waitingKeys = new Set(put.waiting.map(stepFileKey));
  const lostBy = Map.groupBy(put.lost, ({ step }) => stepFileKey(step));
  const ready: Array<Mine> = [];
  const mine: Array<Mine> = [];
  const lost: Array<LostHere> = [];
  // What a lost op of hers was on, made by another Mate's step let go here unsaved: by its hand.
  const madeByDropped = (op: Op) => {
    const id = "id" in op && typeof op.id === "string" ? op.id : null;
    if (id === null || !id.startsWith("s:")) return undefined;
    const maker = stampOf(id);
    return dropped.find(({ step }) => step.seat === maker.seat && step.clock === maker.clock);
  };
  for (const one of input.mine) {
    const key = stepFileKey(one.step);
    for (const { op, by, kept, line, over } of lostBy.get(key) ?? []) {
      const gone = by === undefined ? madeByDropped(op) : undefined;
      lost.push({
        mine: one,
        op,
        ...(by === undefined ? {} : { by }),
        ...(kept === undefined ? {} : { kept }),
        ...(line === undefined ? {} : { line }),
        ...(over === undefined ? {} : { over }),
        ...(gone === undefined ? {} : { unsaved: { madeBy: gone.by } }),
      });
    }
    // Lost is what the screen shows now, told; never a reason to forget a step: it leaves this
    // Mate's own only by a save that holds it (another's unsaved delete may still be taken back).
    mine.push(one);
    if (readyKeys.has(key) && !waitingKeys.has(key)) ready.push(one);
  }
  // An undo of this Mate's own that a save holds, whose things another's later work keeps: told
  // as one of its own, by its hand where the tell knows it (`lostNotes`).
  const unsaved = new Set(input.mine.map(({ step }) => stepFileKey(step)));
  for (const step of input.log)
    if (!unsaved.has(stepFileKey(step)))
      for (const { op, by, kept, line, over } of lostBy.get(stepFileKey(step)) ?? [])
        lost.push({
          mine: { step },
          op,
          ...(by === undefined ? {} : { by }),
          ...(kept === undefined ? {} : { kept }),
          ...(line === undefined ? {} : { line }),
          ...(over === undefined ? {} : { over }),
        });
  // What each text of `see` holds: what the project's saves hold of that file, and the steps of
  // this Mate's and the others' live ones on it that it folded (those let go are not). Steps of a
  // file that shows no text (made and taken back before any text of it) are named with
  // design.json, the design's index: every step heard here is named in some text.
  const named = (file: string) => (one: { readonly file: string }) =>
    one.file === file || (file === MANIFEST_FILE && !put.see.has(one.file));
  const seeHolds = new Map(
    [...put.see.keys()].map((file) => {
      const live = [...input.mine, ...theirs].flatMap(({ step }) =>
        named(file)(step) ? [step] : [],
      );
      const liveSeats = new Set(live.map(({ seat }) => seat));
      const said = (seat: string) => liveSeats.has(seat) || (input.saidOf?.(seat, file) ?? true);
      const upTo = savedUpTo(holds, file, said);
      const gone = [...(input.letGo ?? []), ...dropped.map(({ step }) => step)].filter(named(file));
      return [file, holdsSaid([...live, ...above.filter(named(file))], upTo, [], gone)] as const;
    }),
  );
  return {
    save: put.save,
    see: put.see,
    holds: seeHolds,
    ready,
    mine,
    theirs,
    dropped,
    lost,
  };
}

/** `file` with a Mate's tail before its end, `rect-7f3k.html`, free among `taken`. */
const tailed = (file: string, tail: string, taken: ReadonlySet<string>): string => {
  const at = file.lastIndexOf(".");
  const name = at === -1 ? `${file}-${tail}` : `${file.slice(0, at)}-${tail}${file.slice(at)}`;
  return taken.has(name) ? freeName(name, taken) : name;
};

/** A short tail of a Mate's own, for names two Mates give at once: four letters of its seat's hash. */
export const seatTail = (seat: string): string => {
  let hash = 0;
  for (const char of seat.split(".")[0] ?? seat) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash.toString(36).slice(-4).padStart(4, "0");
};

/** Whether step `a` comes before step `b` in the order every Mate keeps: by counter, then seat. */
const earlier = (
  a: { readonly seat: string; readonly clock: number },
  b: { readonly seat: string; readonly clock: number },
) => a.clock < b.clock || (a.clock === b.clock && a.seat < b.seat);

/** A step on the page as it is called now, a make of it making it under that name. */
const onPage = (step: OpStep, file: string): OpStep => ({
  ...step,
  file,
  ops: step.ops.map((op) => (op.op === "make" ? { ...op, file } : op)),
});

/** A design.json entry's path and value with one file's name put for another, wherever it stands. */
const renamedEntry = (op: Op, from: string, to: string): Op => {
  if (op.op !== "entry") return op;
  const value = (one: unknown): unknown =>
    one === from
      ? to
      : Array.isArray(one)
        ? one.map(value)
        : one !== null && typeof one === "object"
          ? Object.fromEntries(
              Object.entries(one as Record<string, unknown>).map(([key, each]) => [
                key === from ? to : key,
                value(each),
              ]),
            )
          : one;
  return {
    ...op,
    id: op.id
      .split("/")
      .map((segment) => (segment === from ? to : segment))
      .join("/"),
    ...("to" in op ? { to: value(op.to) } : {}),
    ...("from" in op ? { from: value(op.from) } : {}),
  } as Op;
};

/**
 * A canvas's steps on the pages this Mate took their makes to: one sent again after a lost answer
 * names the page as the canvas made it, which stands under a free name since (`namedApart`). A step
 * belongs to the page of what it names; one that names nothing, and design.json's, follow the make
 * sent before it. `known`: the steps taken here; `saved`: the ids the saves name, for older ones.
 */
export function onTheirPages(
  sent: ReadonlyArray<OpStep>,
  known: ReadonlyArray<OpStep>,
  saved: ReadonlyArray<Readonly<Record<string, ReadonlyArray<Id>>>> = [],
): ReadonlyArray<OpStep> {
  /** The page a step (`seat:clock`) stands on here: `file` where it does, else its other name. */
  const standsOn = (key: string, file: string): string | undefined => {
    const taken = known.flatMap((one) => (stepKey(one) === key ? [one.file] : []));
    const files =
      taken.length > 0
        ? taken
        : saved.flatMap((ids) =>
            Object.keys(ids).filter((name) => ids[name]!.some((id) => id.startsWith(`s:${key}:`))),
          );
    return files.includes(file) ? file : files[0];
  };
  const moved = new Map<string, { readonly to: string; readonly make: OpStep }>();
  const sentOn = new Map<string, string>();
  const placed = (step: OpStep): OpStep => {
    const { file } = step;
    if (file === MANIFEST_FILE) {
      let ops = step.ops;
      for (const [from, { to, make }] of moved)
        if (!earlier(step, make)) ops = ops.map((op) => renamedEntry(op, from, to));
      return ops === step.ops ? step : { ...step, ops };
    }
    if (!isPage(file)) return step;
    let to = standsOn(stepKey(step), file);
    if (step.ops.some((op) => op.op === "make")) {
      if (to === undefined || to === file) moved.delete(file);
      else moved.set(file, { to, make: step });
    } else if (to === undefined) {
      const named = [
        ...worksOn(step).filter((id) => id !== "body"),
        ...step.ops.flatMap((op) => (op.op === "undo" ? [`s:${stepKey(op.of)}:`] : [])),
      ];
      to =
        named.length === 0
          ? moved.get(file)?.to
          : named
              .flatMap((id) => (id.startsWith("s:") ? [id.slice(2, id.lastIndexOf(":"))] : []))
              .map((key) => sentOn.get(key) ?? standsOn(key, file))
              .find((one) => one !== undefined);
    }
    if (to === undefined || to === file) return step;
    sentOn.set(stepKey(step), to);
    return onPage(step, to);
  };
  const there = new Map(
    sent.toSorted((a, b) => (earlier(a, b) ? -1 : 1)).map((step) => [step, placed(step)] as const),
  );
  return sent.map((step) => there.get(step)!);
}

/** A part's file's name, `button` for `parts/button.html`: its instances are `<x-button>`. */
const partNameIn = (file: string) =>
  designFileKind(file) === "part" ? (file.split("/").at(-1) ?? "").replace(/\.html$/u, "") : null;

/** An op's html with every instance of one part put as another's: `<x-card>` → `<x-card-2>`. */
const renamedInstances = (op: Op, from: string, to: string): Op => {
  const swap = (html: string) =>
    html.replace(new RegExp(`(</?)x-${from}(?=[\\s>/])`, "gu"), `$1x-${to}`);
  switch (op.op) {
    case "insert":
      return { ...op, html: swap(op.html) };
    case "delete":
    case "restore":
      return { ...op, was: swap(op.was) };
    case "make":
      return { ...op, text: swap(op.text) };
    default:
      return op;
  }
};

/**
 * Files this Mate made under a name somebody else's page has: the project's (another's save took
 * it), or another Mate's unsaved make heard here that comes EARLIER in the order (both unsaved:
 * the later in the order gives way, alike at every Mate). A page goes, with every step on it and
 * every design.json entry naming it, to a free name (`home-2.html`), so both pages stand and
 * nobody's vanishes. Only the make goes, and the work done on its page (`madeOn`); a step done on
 * the page before it stays with that page's name. One this Mate took away first and made again
 * keeps its name, and so does one
 * whose page in the project holds what this make made (it came there by another's save). Saved
 * beats unsaved: a name the project holds is never given up for an unsaved make heard.
 * `design.json` and the theme are one per design: made here too, they add what this Mate wrote of
 * them, entry by entry and token by token, to the project's. `taken`: every name the project and
 * the folder hold.
 */
export function namedApart(
  project: ReadonlyMap<string, IdText>,
  mine: ReadonlyArray<Mine>,
  taken: ReadonlySet<string>,
  theirs: ReadonlyArray<OpStep> = [],
  /** The saves' steps known here: a page a saved drop took before a make is that make's to make again. */
  log: ReadonlyArray<OpStep> = [],
): { readonly mine: ReadonlyArray<Mine>; readonly renamed: ReadonlyMap<string, string> } {
  const names = new Set([...taken, ...theirs.map(({ file }) => file)]);
  const renamed = new Map<string, string>();
  // The make each renamed file is named apart for.
  const madeBy = new Map<string, OpStep>();
  const joined = new Set<string>();
  mine.forEach(({ step }, at) => {
    if (renamed.has(step.file)) return;
    if (!step.ops.some((op) => op.op === "make")) return;
    const dropped = mine
      .slice(0, at)
      .some((one) => one.step.file === step.file && one.step.ops.some((op) => op.op === "drop"));
    // A page a drop took before this make is this make's to make again (SAVES-OPS §3), saved or
    // heard here unsaved: the fold decides it, also where the project holds the page again by an
    // undo of that drop. Unsaved, the make waits for that drop's save (`designOps`), so HQ never
    // meets two pages of one name; a drop let go unsaved frees nothing at the next put-down.
    const anew = [...log, ...theirs].some(
      (one) =>
        one.file === step.file && earlier(one, step) && one.ops.some((op) => op.op === "drop"),
    );
    if (dropped || anew) return;
    const held = project.get(step.file);
    if (held === undefined) {
      // Unsaved both: only an earlier make of another Mate's takes the name from this one.
      if (!isPage(step.file)) return;
      const before = theirs.some(
        (one) =>
          one.file === step.file &&
          one.seat.split(".")[0] !== step.seat.split(".")[0] &&
          one.ops.some((op) => op.op === "make") &&
          earlier(one, step),
      );
      if (!before) return;
    } else {
      // The project's page holds what this make made: it is this page, come by another's save.
      const made = `s:${step.seat}:${String(step.clock)}:`;
      if ([...held.ids.values()].some((id) => id.startsWith(made))) return;
      if (!isPage(step.file)) {
        joined.add(step.file);
        return;
      }
    }
    // Both unsaved, the name is the maker's own, so two Mates giving way at once never meet again.
    const name =
      held === undefined
        ? tailed(step.file, seatTail(step.seat), names)
        : freeName(step.file, names);
    names.add(name);
    renamed.set(step.file, name);
    madeBy.set(step.file, step);
  });
  if (renamed.size === 0 && joined.size === 0) return { mine, renamed };
  // Work belongs to the make it was done on (SAVES-OPS §3): of the steps here on a renamed file,
  // the make goes, and every step done on a page that goes (a make of the name again after it rides
  // along); the steps done on the page before it stay. In the order, so a make is known first.
  const going = new Set<string>();
  // A make taken back is no page a later step on the page itself belongs to, as in the fold.
  const standing = standingOf([...mine.map(({ step }) => step), ...theirs, ...log]);
  const stands = (make: OpStep) =>
    make.ops.every((op, at) => op.op !== "make" || standing(make, at));
  for (const [file, make] of madeBy) {
    const makes = [...mine.map(({ step }) => step), ...theirs, ...log].filter(
      (one) => one.file === file && one.ops.some((op) => op.op === "make"),
    );
    going.add(stepFileKey(make));
    for (const { step, on: taken } of mine.toSorted((a, b) =>
      earlier(a.step, b.step) ? -1 : earlier(b.step, a.step) ? 1 : 0,
    )) {
      if (step.file !== file || going.has(stepFileKey(step))) continue;
      // The page it was taken on here, where that is known; else the order's answer, where a step
      // done before the make in the order was done on the page before it and stays.
      const on =
        taken === undefined
          ? earlier(step, make)
            ? undefined
            : madeOn(step, makes, stands)
          : makes.find((one) => one.seat === taken.seat && one.clock === taken.clock);
      if (on !== undefined && going.has(stepFileKey(on))) going.add(stepFileKey(step));
    }
  }
  // What names a file by its name (an instance of a part, a design.json entry) follows it only
  // from its make on.
  const since = (step: OpStep, file: string) => {
    const make = madeBy.get(file);
    return make !== undefined && !earlier(step, make);
  };
  // A part moved: its maker's own instances of it, in the steps not saved yet, follow its new tag.
  const parts = [...renamed].flatMap(([from, to]) => {
    const was = partNameIn(from);
    const now = partNameIn(to);
    return was === null || now === null ? [] : [[from, was, now] as const];
  });
  const instances = (one: Mine): Mine => {
    if (parts.length === 0) return one;
    let ops = one.step.ops;
    for (const [file, from, to] of parts)
      if (since(one.step, file)) ops = ops.map((op) => renamedInstances(op, from, to));
    return { ...one, step: { ...one.step, ops } };
  };
  return {
    mine: mine.map(instances).map((one) => {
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
      // What design.json says of a page moved goes with it: its rows, places, lists, links.
      if (step.file === MANIFEST_FILE) {
        let ops = step.ops;
        for (const [from, to] of renamed)
          if (since(step, from)) ops = ops.map((op) => renamedEntry(op, from, to));
        return ops === step.ops ? one : { ...one, step: { ...step, ops } };
      }
      const name = renamed.get(step.file);
      return name === undefined || !going.has(stepFileKey(step))
        ? one
        : {
            ...one,
            step: onPage(step, name),
          };
    }),
    renamed,
  };
}

/** A page named apart here: the name it went to, and the state of the Mate its viewers were told it in. */
export interface PageMoved {
  readonly to: string;
  readonly told: number;
}

/**
 * The names a canvas's edit of `file` passes through to the page it was drawn on: a page the canvas
 * had taken in a state of the Mate (`told`) older than the one that told its name went to another's
 * page is that page where it went, through every renaming since. Without `told` (an older web),
 * `file` alone: the edit goes by its name.
 */
export function drawnOn(
  file: string,
  told: number | undefined,
  moved: ReadonlyMap<string, ReadonlyArray<PageMoved>>,
): ReadonlyArray<string> {
  const path = [file];
  if (told === undefined) return path;
  for (;;) {
    const next = moved.get(path.at(-1)!)?.find((one) => one.told > told);
    if (next === undefined || path.includes(next.to)) return path;
    path.push(next.to);
  }
}

/** What of an undo is not taken back, and the step that changed it after its maker, where one did. */
interface UndoTold {
  readonly op: Op;
  readonly by?: { readonly seat: string; readonly clock: number };
  /** It was the words of this line around its thing that were changed, not the thing. */
  readonly line?: Id;
  /** Its thing is not there now: nothing of it to take back. */
  readonly gone?: true;
}

/**
 * A canvas's step that takes steps back, made again on everything this Mate knows of its file
 * (`undoOf`): only here is it seen that somebody changed inside what an undone step added, which
 * then stays and is told. One press may take back several steps, one undo op each: each is made
 * again; one that nothing of can be taken back (somebody built on it) stays, and is told; one
 * naming a step this Mate holds nowhere goes, and is told. Its stamp stays the canvas's.
 */
export const undoneAgain = (
  step: OpStep,
  known: ReadonlyArray<OpStep>,
  /** The project's page the known steps are laid on: what stands is their fold, one source. */
  page: IdText | null,
): { readonly step: OpStep; readonly told: ReadonlyArray<UndoTold> } => {
  if (!step.ops.some((op) => op.op === "undo")) return { step, told: [] };
  const all = known.filter(
    (one) => one.file === step.file && stepFileKey(one) !== stepFileKey(step),
  );
  // Placed once, for the fold and for each undo made again on it.
  const placed = placedOf(step.file, all);
  const ids = fileNow(step.file, page, all, { placed }).file?.ids ?? new Map<number, Id>();
  const told: Array<UndoTold> = [];
  const ops: Array<Op> = [];
  // A thing that does not stand here and that no step known here took away has not come here
  // yet (made by another's step this Mate has not heard: a canvas shows it over the room first).
  // Nothing of it is said: the undo is kept as sent and takes it back when it comes.
  const standing = new Set(["body", ...ids.values()]);
  const sayable = (one: { readonly op: Op; readonly by?: unknown }) =>
    one.by !== undefined ||
    !("id" in one.op) ||
    typeof one.op.id !== "string" ||
    standing.has(one.op.id);
  // Said of a thing not there now as nothing to take back, of one that stands as changed since.
  const said = (one: LostOp): UndoTold =>
    "id" in one.op && typeof one.op.id === "string" && !standing.has(one.op.id)
      ? { ...one, gone: true }
      : one;
  for (const op of step.ops) {
    if (op.op !== "undo") {
      ops.push(op);
      continue;
    }
    const named = all.find((one) => one.seat === op.of.seat && one.clock === op.of.clock);
    // A canvas undoes only its own seat's steps: one this Mate holds nowhere is older than all it
    // holds (past its first read or its log's day), and is told as not taken, never kept as done.
    if (named === undefined) {
      told.push({ op });
      continue;
    }
    const made = undoOf(named, { steps: all, ids, placed }, step.clock);
    if ("refused" in made) {
      told.push(...made.refused.filter(sayable).map(said));
      // Refused only because its thing does not stand now (deleted, maybe not for good): kept as
      // sent, it changes nothing while the thing is gone, and takes it back should it return.
      if (named.ops.length > 0) ops.push({ op: "undo", of: op.of });
      continue;
    }
    told.push(...made.told.filter(sayable).map(said));
    ops.push(...made.step.ops);
  }
  return { step: { ...step, ops }, told };
};
