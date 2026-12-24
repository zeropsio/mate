/**
 * A design's steps as ops on element ids (the contract: SAVES-OPS.md in the design canvas's plans,
 * 12-24). An id names an element of a page or component, a token of the theme, or an entry of
 * `design.json`; it is kept beside the text, never written into it. Pure.
 *
 * Types first: the canvas (its edits and its undo stack), the Mate's save and the breaker's driver
 * are written against these.
 */
import { applyEdit } from "./edit.ts";
import { designFileKind } from "./format.ts";
import { setToken } from "./tokens.ts";
import type { NodeId, ScreenEdit, ScreenTree, WordRun } from "./model.ts";
import { followNodes, readScreen } from "./tree.ts";

/**
 * `s:<seat>:<clock>:<n>`: the n-th thing a step made, in the order its ops make things.
 * `c:<commit>:<n>`: the n-th element in document order of a file as that commit held it.
 * `body`: a page's or component's body, never deleted. `t:<--name>`: a theme token.
 * `p:<file>`, `x:<file>`, `g:<id>`, `n:<id>`, `d:<key>`: `design.json`'s page entry, a screen's
 * place, a guide, a note, a setting of the design's own.
 */
export type Id = string;

/** The ids of a page's or component's elements, by their place in document order. */
export type IdMap = ReadonlyMap<number, Id>;

/** Where a thing stands among its parent's children: after `after` (null: first). */
export interface Place {
  readonly parent: Id;
  readonly after: Id | null;
}

export type Op =
  /** One property as the inspector writes it; `when`: for one variant of a component only. */
  | {
      readonly op: "style";
      readonly id: Id;
      readonly prop: string;
      readonly to: string | null;
      readonly from: string | null;
      readonly when?: { readonly prop: string; readonly value: string };
    }
  /** One class that is no property of the inspector's: there or not. */
  | {
      readonly op: "class";
      readonly id: Id;
      readonly name: string;
      readonly to: boolean;
      readonly from: boolean;
    }
  /** An attribute other than `class`; null: absent. */
  | {
      readonly op: "attr";
      readonly id: Id;
      readonly name: string;
      readonly to: string | null;
      readonly from: string | null;
    }
  | { readonly op: "text"; readonly id: Id; readonly to: string; readonly from: string }
  | {
      readonly op: "runs";
      readonly id: Id;
      readonly to: ReadonlyArray<WordRun>;
      readonly from: ReadonlyArray<WordRun>;
    }
  /** A piece put in; its root takes `id`, its descendants the step's next ids in document order. */
  | ({ readonly op: "insert"; readonly id: Id; readonly html: string } & Place)
  /** A piece taken away: as it stood, with the ids of all of it, for `restore`. */
  | ({
      readonly op: "delete";
      readonly id: Id;
      readonly was: string;
      readonly ids: ReadonlyArray<Id>;
    } & Place)
  /** A deleted piece back with its own ids; what its author took away inside it since stays out. */
  | ({
      readonly op: "restore";
      readonly id: Id;
      readonly was: string;
      readonly ids: ReadonlyArray<Id>;
    } & Place)
  | ({ readonly op: "move"; readonly id: Id; readonly from: Place } & Place)
  | {
      readonly op: "head";
      readonly to: {
        readonly title?: string;
        readonly width?: number;
        readonly height?: number | null;
      };
      readonly from: {
        readonly title?: string;
        readonly width?: number;
        readonly height?: number | null;
      };
    }
  /** A theme token, or an entry of `design.json` (a JSON value); null: absent. */
  | {
      readonly op: "token";
      readonly id: Id;
      readonly to: string | null;
      readonly from: string | null;
    }
  | { readonly op: "entry"; readonly id: Id; readonly to: unknown; readonly from: unknown }
  | { readonly op: "make"; readonly file: string; readonly text: string }
  | { readonly op: "drop"; readonly file: string; readonly was: string }
  | { readonly op: "rename"; readonly file: string; readonly to: string }
  /**
   * Undo: the ops of one step of the same seat taken back. Each value they set goes to what
   * stands without them, the latest other op on it; their additions go, their deletions come
   * back with their ids.
   */
  | { readonly op: "undo"; readonly of: { readonly seat: string; readonly clock: number } }
  /** Any other text file, taken whole: the later stands. */
  | {
      readonly op: "whole";
      readonly file: string;
      readonly to: string | null;
      readonly from: string | null;
    };

/** One step: one write of one Mate, its ops on one file, in the order every Mate computes alike. */
export interface OpStep {
  readonly seat: string;
  readonly clock: number;
  readonly file: string;
  readonly ops: ReadonlyArray<Op>;
}

/** A design's files as text, with the ids of each page's and component's elements. */
export interface IdText {
  readonly text: string;
  readonly ids: IdMap;
}

/** A page's elements but its body, in document order. */
const ordered = (tree: ScreenTree): ReadonlyArray<NodeId> =>
  [...tree.nodes.values()]
    .filter((node) => node.id !== tree.body)
    .toSorted((a, b) => a.range[0] - b.range[0])
    .map(({ id }) => id);

/** A text's elements with ids of the commit that holds it: what nobody here knew ids of yet. */
export function idsOf(text: string, commit: string): IdMap {
  return new Map(
    ordered(readScreen(text)).map((_, at) => [at, `c:${commit}:${String(at)}`] as const),
  );
}

/** Where an id was made in the order of steps: a step's own; the project's are before all. */
export const stampOf = (id: Id): { readonly clock: number; readonly seat: string } => {
  const made = /^s:(.+):(\d+):\d+$/u.exec(id);
  return made === null
    ? { clock: -Infinity, seat: "" }
    : { clock: Number(made[2]), seat: made[1]! };
};
const laterId = (a: Id, b: Id) => {
  const [x, y] = [stampOf(a), stampOf(b)];
  return x.clock > y.clock || (x.clock === y.clock && x.seat > y.seat);
};

/** A step's n-th made id after `id`, one of its own. */
const nextOf = (id: Id, by: number): Id => {
  const made = /^(s:.+:\d+):(\d+)$/u.exec(id);
  return made === null ? `${id}:${String(by)}` : `${made[1]}:${String(Number(made[2]) + by)}`;
};

/** The place an id stood in before it went, for an op that names it as its neighbour. */
export type GonePlaces = ReadonlyMap<Id, Place>;

interface Page {
  readonly text: string;
  readonly tree: ScreenTree;
  readonly order: ReadonlyArray<NodeId>;
  readonly ids: ReadonlyArray<Id>;
}
const pageOf = (text: string, ids: ReadonlyArray<Id>): Page => {
  const tree = readScreen(text);
  return { text, tree, order: ordered(tree), ids };
};
const nodeOf = (page: Page, id: Id): NodeId | undefined =>
  id === "body" ? page.tree.body : page.order[page.ids.indexOf(id)];
const idOfNode = (page: Page, node: NodeId): Id =>
  node === page.tree.body ? "body" : page.ids[page.order.indexOf(node)]!;
/** How many elements a piece is, itself and all inside it. */
const sizeOf = (page: Page, node: NodeId) => {
  const [from, to] = page.tree.nodes.get(node)!.range;
  return page.order.filter((one) => {
    const [a, b] = page.tree.nodes.get(one)!.range;
    return a >= from && b <= to;
  }).length;
};

/**
 * Where a piece of `id` goes among `place.parent`'s children: after its neighbour (followed back
 * through what was deleted, else first), and past every element standing right there that was
 * made later than it, so every Mate lays two such pieces alike whatever text it starts from.
 */
function indexAt(page: Page, place: Place, id: Id, gone: GonePlaces): number | null {
  const parent = nodeOf(page, place.parent);
  if (parent === undefined) return null;
  const children = page.tree.nodes.get(parent)!.children;
  let after = place.after;
  const seen = new Set<Id>();
  while (after !== null && nodeOf(page, after) === undefined && !seen.has(after)) {
    seen.add(after);
    after = gone.get(after)?.after ?? null;
  }
  const near = after === null ? undefined : nodeOf(page, after);
  let at = near === undefined ? 0 : children.indexOf(near) + 1;
  if (near !== undefined && at === 0) return null;
  while (at < children.length && laterId(idOfNode(page, children[at]!), id)) at++;
  return at;
}

/**
 * Ops put on a page or component as it stands, with the ids of its elements: what each names
 * found by its id, never by likeness. An op whose element is gone is `lost`; a delete answers
 * where its piece stood, for later ops that name it as their neighbour.
 */
export function applyOps(
  file: string,
  text: string,
  ids: IdMap,
  ops: ReadonlyArray<Op>,
  options: { readonly theme?: string | null; readonly gone?: GonePlaces } = {},
): {
  readonly text: string;
  readonly ids: IdMap;
  readonly lost: ReadonlyArray<Op>;
  readonly gone: GonePlaces;
} {
  const theme = options.theme ?? null;
  const gone = new Map(options.gone ?? []);
  const lost: Array<Op> = [];
  let page = pageOf(text, [...ids.values()]);
  const edit = (change: ScreenEdit) => applyEdit(page.text, change, theme)?.text;
  /** A piece put in at `index` of `parent`, its elements taking `made` in document order. */
  const put = (parent: NodeId, index: number, html: string, made: (n: number) => Id) => {
    const parentId = idOfNode(page, parent);
    const written = edit({ kind: "insert", parent, index, html });
    if (written === undefined) return false;
    const next = readScreen(written);
    const order = ordered(next);
    const holder = parentId === "body" ? next.body : order[page.ids.indexOf(parentId)];
    const root = holder === undefined ? undefined : next.nodes.get(holder)?.children[index];
    if (root === undefined) return false;
    const at = order.indexOf(root);
    const count = order.length - page.order.length;
    const fresh = Array.from({ length: count }, (_, n) => made(n));
    page = {
      text: written,
      tree: next,
      order,
      ids: [...page.ids.slice(0, at), ...fresh, ...page.ids.slice(at)],
    };
    return true;
  };
  /** A piece taken out: its source and its ids. */
  const cut = (node: NodeId) => {
    const at = page.order.indexOf(node);
    const size = sizeOf(page, node);
    const [from, to] = page.tree.nodes.get(node)!.range;
    const source = page.text.slice(from, to);
    const taken = page.ids.slice(at, at + size);
    const written = edit({ kind: "remove", nodes: [node] });
    if (written === undefined) return null;
    page = pageOf(written, [...page.ids.slice(0, at), ...page.ids.slice(at + size)]);
    return { source, taken };
  };
  for (const op of ops) {
    if (!("id" in op) || op.op === "token" || op.op === "entry") continue;
    const node = nodeOf(page, op.id);
    switch (op.op) {
      case "style":
      case "class":
      case "attr":
      case "text":
      case "runs": {
        if (node === undefined) {
          lost.push(op);
          continue;
        }
        const change: ScreenEdit =
          op.op === "style"
            ? {
                kind: "style",
                nodes: [node],
                set: { [op.prop]: op.to },
                ...(op.when === undefined ? {} : { when: op.when }),
              }
            : op.op === "class"
              ? {
                  kind: "attribute",
                  nodes: [node],
                  name: "class",
                  value: classesWith(
                    page.tree.nodes.get(node)!.attributes.get("class") ?? "",
                    op.name,
                    op.to,
                  ),
                }
              : op.op === "attr"
                ? { kind: "attribute", nodes: [node], name: op.name, value: op.to }
                : op.op === "text"
                  ? { kind: "text", node, text: op.to }
                  : { kind: "words", node, runs: op.to };
        const written = edit(change);
        if (written === undefined) lost.push(op);
        else page = { ...page, text: written, tree: readScreen(written) };
        continue;
      }
      case "insert":
      case "restore": {
        if (node !== undefined) continue;
        const index = indexAt(page, op, op.id, gone);
        const parent = nodeOf(page, op.parent);
        const made = (n: number) =>
          op.op === "restore"
            ? (op.ids[n] ?? nextOf(op.id, n))
            : n === 0
              ? op.id
              : nextOf(op.id, n);
        if (
          index === null ||
          parent === undefined ||
          !put(parent, index, op.op === "insert" ? op.html : op.was, made)
        )
          lost.push(op);
        continue;
      }
      case "delete": {
        if (node === undefined) continue;
        if (cut(node) === null) lost.push(op);
        else gone.set(op.id, { parent: op.parent, after: op.after });
        continue;
      }
      case "move": {
        if (node === undefined) {
          lost.push(op);
          continue;
        }
        const piece = cut(node);
        const index = piece === null ? null : indexAt(page, op, op.id, gone);
        const parent = nodeOf(page, op.parent);
        if (
          piece === null ||
          index === null ||
          parent === undefined ||
          !put(parent, index, piece.source, (n) => piece.taken[n]!)
        )
          lost.push(op);
        continue;
      }
    }
  }
  return { text: page.text, ids: new Map(page.ids.map((id, at) => [at, id] as const)), lost, gone };
}

/** A class list with one name there or not. */
const classesWith = (list: string, name: string, there: boolean): string | null => {
  const names = list.split(/\s+/u).filter((one) => one !== "" && one !== name);
  const next = there ? [...names, name] : names;
  return next.length === 0 ? null : next.join(" ");
};

const stepKey = (step: { readonly seat: string; readonly clock: number }) =>
  `${step.seat}:${String(step.clock)}`;

/**
 * The steps taken back: a step is cancelled exactly when an undo that is itself not cancelled
 * names it. Worked out from the newest back, since an undo is always later than what it names;
 * redo is an undo of the undo.
 */
function cancelledOf(steps: ReadonlyArray<OpStep>): ReadonlySet<string> {
  const cancelled = new Set<string>();
  const newestFirst = steps.toSorted((a, b) => b.clock - a.clock || (a.seat < b.seat ? 1 : -1));
  for (const step of newestFirst) {
    if (cancelled.has(stepKey(step))) continue;
    for (const op of step.ops) if (op.op === "undo") cancelled.add(stepKey(op.of));
  }
  return cancelled;
}

/** One op where it stands in the order: its step's counter and seat, and its place in the step. */
interface Placed {
  readonly op: Op;
  readonly clock: number;
  readonly seat: string;
  readonly at: number;
}
const before = (a: Placed, b: Placed) =>
  a.clock !== b.clock ? a.clock < b.clock : a.seat !== b.seat ? a.seat < b.seat : a.at < b.at;

/** What one op sets, by the value it sets: ops on one key decide by the order alone. */
function keysOf(op: Op): ReadonlyArray<string> {
  switch (op.op) {
    case "style":
      return [
        `${op.id}|style|${op.prop}|${op.when === undefined ? "" : `${op.when.prop}=${op.when.value}`}`,
      ];
    case "class":
      return [`${op.id}|class|${op.name}`];
    case "attr":
      return [`${op.id}|attr|${op.name}`];
    case "text":
    case "runs":
      return [`${op.id}|words`];
    case "insert":
    case "restore":
      return [`${op.id}|exists`, `${op.id}|place`];
    case "delete":
      return [`${op.id}|exists`];
    case "move":
      return [`${op.id}|place`];
    case "head":
      return Object.keys(op.to).map((key) => `head|${key}`);
    default:
      return [];
  }
}

/**
 * A page or component as the project holds it, with every step known to touch it put together by
 * the order (SAVES-OPS.md §3): per value, the latest op that is not taken back stands, whoever
 * made it and whatever the project's file already holds; a value every op of which is taken back
 * goes to what stood before the first of them. Deleted stands against any change; a deleted piece
 * taken back comes back with its own ids. `steps`: the ops this answer is of (the project's own
 * known ones and those to add); an undo cancels the step it names.
 */
export function pageNow(
  file: string,
  project: IdText,
  steps: ReadonlyArray<OpStep>,
  options: { readonly theme?: string | null; readonly gone?: GonePlaces } = {},
): {
  readonly text: string;
  readonly ids: IdMap;
  readonly lost: ReadonlyArray<Op>;
  readonly gone: GonePlaces;
} {
  const undone = cancelledOf(steps);
  const placed = steps
    .filter(({ file: of }) => of === file)
    .flatMap(({ ops, clock, seat }) => ops.map((op, at) => ({ op, clock, seat, at })))
    .toSorted((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));
  const live = (one: Placed) => !undone.has(`${one.seat}:${String(one.clock)}`);
  // Per key: the first op on it (what stood before), and the latest that is not taken back.
  const first = new Map<string, Placed>();
  const last = new Map<string, Placed>();
  for (const one of placed)
    for (const key of keysOf(one.op)) {
      if (!first.has(key)) first.set(key, one);
      if (live(one)) last.set(key, one);
    }
  const present = new Set(project.ids.values());
  const ops: Array<Op> = [];
  // What stands: deleted first, then put in, in the order, so each finds its neighbour.
  const exists = [...first.keys()].filter((key) => key.endsWith("|exists"));
  const wanted = (key: string) => {
    const one = last.get(key);
    if (one !== undefined) return one.op;
    // Every op on it taken back: as it stood before the first.
    const was = first.get(key)!.op;
    return was.op === "delete"
      ? ({ ...was, op: "restore" } as Op)
      : was.op === "insert"
        ? ({ ...was, op: "delete", was: was.html, ids: [was.id] } as Op)
        : was;
  };
  for (const key of exists) {
    const op = wanted(key);
    if (op.op === "delete" && present.has(op.id)) ops.push(op);
  }
  const puts = exists
    .map((key) => ({ key, op: wanted(key), one: last.get(key) ?? first.get(key)! }))
    .filter(({ op }) => (op.op === "insert" || op.op === "restore") && !present.has(op.id))
    .toSorted((a, b) => (before(a.one, b.one) ? -1 : 1));
  for (const { op } of puts) ops.push(op);
  // Places, then values, each the latest standing.
  for (const [key, one] of last) {
    if (key.endsWith("|place") && one.op.op === "move") ops.push(one.op);
    if (key.endsWith("|exists") || key.endsWith("|place")) continue;
    ops.push(one.op);
  }
  // Values every op of which is taken back: what stood before the first.
  for (const [key, one] of first) {
    if (last.has(key) || key.endsWith("|exists") || key.endsWith("|place")) continue;
    const op = one.op;
    if (op.op === "style" || op.op === "attr" || op.op === "text" || op.op === "runs")
      ops.push({ ...op, to: op.from } as Op);
    else if (op.op === "class") ops.push({ ...op, to: op.from });
    else if (op.op === "move") ops.push({ ...op, parent: op.from.parent, after: op.from.after });
  }
  return applyOps(file, project.text, project.ids, ops, options);
}

/** By seat, by file: the highest counter of that seat's steps the project's saves hold. */
export type OpHolds = ReadonlyMap<string, ReadonlyMap<string, number>>;

/** The ids an op works on, that must stand for it: its own, and where it puts a piece. */
const namesOf = (op: Op): ReadonlyArray<Id> =>
  op.op === "insert" || op.op === "restore" || op.op === "move"
    ? [op.parent, ...(op.op === "move" ? [op.id] : [])]
    : "id" in op
      ? [op.id]
      : [];

/**
 * A design at one Mate, of ops (SAVES-OPS.md §3, §7): `save`, the project's files with the ops
 * of its saves known here and this seat's own steps that may go; `see`, that and every other
 * seat's live steps, as a person here sees it. An op of mine on an element another seat made in a
 * step the project does not hold yet waits (`waiting`), the rest of its step goes; on one made by
 * a step taken out unsaved (`dropped`), or deleted, it is `lost`. Pages and components so far.
 */
export function designOps(input: {
  readonly project: ReadonlyMap<string, IdText>;
  readonly holds: OpHolds;
  /** The project's saves' steps known here: what each value of the project is judged by. */
  readonly known: ReadonlyArray<OpStep>;
  readonly seat: string;
  readonly mine: ReadonlyArray<OpStep>;
  readonly theirs: ReadonlyArray<OpStep>;
  readonly dropped?: ReadonlyArray<OpStep>;
  readonly gone?: ReadonlyMap<string, GonePlaces>;
}): {
  readonly save: ReadonlyMap<string, IdText>;
  readonly see: ReadonlyMap<string, IdText>;
  readonly ready: ReadonlyArray<OpStep>;
  readonly waiting: ReadonlyArray<OpStep>;
  readonly lost: ReadonlyArray<{ readonly step: OpStep; readonly op: Op }>;
} {
  const held = (step: OpStep) =>
    (input.holds.get(step.seat)?.get(step.file) ?? -Infinity) >= step.clock;
  const theirs = input.theirs.filter((step) => !held(step));
  const mine = input.mine.filter((step) => !held(step));
  const lost: Array<{ step: OpStep; op: Op }> = [];
  /** Who made an id, where a step not saved yet did. */
  const madeBy = (steps: ReadonlyArray<OpStep>) => {
    const made = new Map<Id, OpStep>();
    for (const step of steps)
      for (const op of step.ops) if (op.op === "insert") made.set(op.id, step);
    return made;
  };
  const unsaved = madeBy(theirs);
  const unsavedMade = (id: Id) => {
    const at = stampOf(id);
    return [...unsaved.values()].some(
      (step) => step.seat === at.seat && step.clock === at.clock && step.seat !== input.seat,
    );
  };
  const droppedMade = (id: Id) => {
    const at = stampOf(id);
    return (input.dropped ?? []).some((step) => step.seat === at.seat && step.clock === at.clock);
  };
  const ready: Array<OpStep> = [];
  const waiting: Array<OpStep> = [];
  // A save holds whole steps: per file, mine in order up to the first with a waiting op; that one
  // and every later one in its file wait whole behind it, so a save's range stays true and an
  // undo never goes without what it takes back.
  const behind = new Set<string>();
  for (const step of mine.toSorted((a, b) => a.clock - b.clock)) {
    let waits = behind.has(step.file);
    for (const op of step.ops) {
      const names = namesOf(op);
      if (names.some(droppedMade)) lost.push({ step, op });
      else if (names.some(unsavedMade)) waits = true;
    }
    if (waits) {
      behind.add(step.file);
      waiting.push(step);
    } else ready.push(step);
  }
  const files = new Set([...mine, ...theirs, ...input.known].map(({ file }) => file));
  const save = new Map(input.project);
  const see = new Map(input.project);
  for (const file of files) {
    const gone = input.gone?.get(file);
    const options = gone === undefined ? {} : { gone };
    const saved = fileNow(
      file,
      input.project.get(file) ?? null,
      [...input.known, ...ready],
      options,
    );
    if (saved.file === null) save.delete(file);
    else save.set(file, saved.file);
    for (const op of saved.lost) {
      const step = ready.find((one) => one.ops.includes(op));
      if (step !== undefined) lost.push({ step, op });
    }
    const shown = fileNow(
      file,
      input.project.get(file) ?? null,
      [...input.known, ...mine, ...theirs],
      options,
    );
    if (shown.file === null) see.delete(file);
    else see.set(file, shown.file);
  }
  return { save, see, ready, waiting, lost };
}

/** A made file's elements with the ids its step gives them. */
const madeIds = (text: string, step: { readonly seat: string; readonly clock: number }): IdMap =>
  new Map(
    ordered(readScreen(text)).map(
      (_, at) => [at, `s:${step.seat}:${String(step.clock)}:${String(at)}`] as const,
    ),
  );

/** A value in a JSON object at a path of keys; undefined takes it away. */
const withPath = (value: unknown, path: ReadonlyArray<string>, to: unknown): unknown => {
  if (path.length === 0) return to;
  const [key, ...rest] = path as [string, ...string[]];
  const object =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const next = withPath(object[key], rest, to);
  const { [key]: _, ...others } = object;
  return next === undefined ? others : { ...others, [key]: next };
};

/**
 * One file of a design with the steps on it put together: whether it stands (made, dropped: the
 * latest that is not taken back; a drop stands against any change on it), then its ops by kind:
 * a page's or component's elements (`pageNow`), the theme's tokens, `design.json`'s entries (an
 * entry's id is its path in the JSON, `/rows/home.html`), any other file whole. Per value the
 * latest op that is not taken back stands.
 */
export function fileNow(
  file: string,
  project: IdText | null,
  steps: ReadonlyArray<OpStep>,
  options: { readonly theme?: string | null; readonly gone?: GonePlaces } = {},
): { readonly file: IdText | null; readonly lost: ReadonlyArray<Op> } {
  const undone = cancelledOf(steps);
  const placed = steps
    .filter((step) => step.file === file)
    .flatMap(({ ops, clock, seat }) => ops.map((op, at) => ({ op, clock, seat, at })))
    .toSorted((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));
  const live = (one: Placed) => !undone.has(`${one.seat}:${String(one.clock)}`);
  const lastOf = (test: (op: Op) => boolean) =>
    placed.filter((one) => test(one.op) && live(one)).at(-1);
  const firstOf = (test: (op: Op) => boolean) => placed.find((one) => test(one.op));
  // Whether it stands.
  const life = (op: Op) => op.op === "make" || op.op === "drop";
  const lived = lastOf(life) ?? (firstOf(life) === undefined ? undefined : null);
  let base = project;
  if (lived === null) {
    // Every make or drop taken back: as before the first.
    const first = firstOf(life)!;
    base =
      first.op.op === "drop" ? { text: first.op.was, ids: madeIds(first.op.was, first) } : null;
  } else if (lived !== undefined) {
    if (lived.op.op === "drop") {
      const lost = placed
        .filter((one) => live(one) && !life(one.op) && before(lived, one))
        .map(({ op }) => op);
      return { file: null, lost };
    }
    if (lived.op.op === "make" && project === null)
      base = { text: lived.op.text, ids: madeIds(lived.op.text, lived) };
  }
  const rest = placed.filter((one) => !life(one.op));
  if (base === null) return { file: null, lost: rest.filter(live).map(({ op }) => op) };
  const kind = designFileKind(file);
  if (kind === "screen" || kind === "part")
    return (({ text, ids, lost }) => ({ file: { text, ids }, lost }))(
      pageNow(file, base, steps, options),
    );
  if (kind === "theme" || kind === "manifest") {
    // Per key the latest standing; one whose every op is taken back goes to what stood before.
    const keys = new Map<string, { first: Placed; last?: Placed }>();
    for (const one of rest) {
      if (one.op.op !== "token" && one.op.op !== "entry") continue;
      const at = keys.get(one.op.id) ?? { first: one };
      keys.set(one.op.id, live(one) ? { ...at, last: one } : at);
    }
    let text = base.text;
    for (const [id, { first, last }] of keys) {
      const op = (last ?? first).op;
      if (op.op === "token") {
        const value = last === undefined ? op.from : op.to;
        const [name, theme = null] = id.slice(2).split("@") as [string, string?];
        text = setToken(text, { name, theme, value });
      } else if (op.op === "entry") {
        const value = last === undefined ? op.from : op.to;
        let json: unknown = {};
        try {
          json = JSON.parse(text === "" ? "{}" : text);
        } catch {
          json = {};
        }
        const path = id
          .split("/")
          .slice(1)
          .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"));
        text = `${JSON.stringify(withPath(json, path, value ?? undefined), null, 2)}\n`;
      }
    }
    return { file: { text, ids: base.ids }, lost: [] };
  }
  const whole = lastOf((op) => op.op === "whole");
  if (whole !== undefined && whole.op.op === "whole")
    return { file: whole.op.to === null ? null : { text: whole.op.to, ids: base.ids }, lost: [] };
  return { file: base, lost: [] };
}

/**
 * What came from outside (an agent's page written anew, somebody's git, a save whose ops were
 * never heard), as ops, diffed ONCE by likeness against the page with its ids (SAVES-OPS.md §5):
 * elements found again keep their ids and say what changed on them, class by class and attribute
 * by attribute; what is new is put in, taking the step's own ids; what is not found again is
 * deleted; one found under another parent is moved.
 */
export function diffOps(
  page: IdText,
  after: string,
  step: { readonly seat: string; readonly clock: number },
): ReadonlyArray<Op> {
  const was = readScreen(page.text);
  const now = readScreen(after);
  const order = ordered(was);
  const idOf = (node: NodeId) => (node === was.body ? "body" : page.ids.get(order.indexOf(node))!);
  const to = followNodes(was, now, order);
  const from = new Map([...to].map(([a, b]) => [b, a] as const));
  from.set(now.body, was.body);
  const ops: Array<Op> = [];
  const nowIds = new Map<NodeId, Id>([[now.body, "body"]]);
  for (const [a, b] of to) nowIds.set(b, idOf(a));
  let made = 0;
  const sourceIn = (text: string, tree: ScreenTree, node: NodeId) => {
    const [start, end] = tree.nodes.get(node)!.range;
    return text.slice(start, end);
  };
  // Deleted: the outermost of what is not found again.
  for (const node of order) {
    if (to.has(node)) continue;
    const parent = was.nodes.get(node)!.parent;
    if (parent !== null && parent !== was.body && !to.has(parent)) continue;
    const siblings = was.nodes.get(parent ?? was.body)!.children;
    const before = siblings[siblings.indexOf(node) - 1];
    const at = order.indexOf(node);
    const ids = order.flatMap((one, index) => {
      const [x, y] = was.nodes.get(one)!.range;
      const [u, v] = was.nodes.get(node)!.range;
      return x >= u && y <= v ? [page.ids.get(index)!] : [];
    });
    ops.push({
      op: "delete",
      id: page.ids.get(at)!,
      was: sourceIn(page.text, was, node),
      ids,
      parent: parent === null ? "body" : idOf(parent),
      after: before === undefined ? null : idOf(before),
    });
  }
  // Put in and moved, in document order, so each one's neighbour stands first.
  for (const node of ordered(now)) {
    const parent = now.nodes.get(node)!.parent ?? now.body;
    const siblings = now.nodes.get(parent)!.children;
    const prior = siblings[siblings.indexOf(node) - 1];
    const place = {
      parent: nowIds.get(parent) ?? "body",
      after: prior === undefined ? null : (nowIds.get(prior) ?? null),
    };
    const old = from.get(node);
    if (old === undefined) {
      if (!nowIds.has(parent)) continue;
      const id = `s:${step.seat}:${String(step.clock)}:${String(made)}`;
      const [x, y] = now.nodes.get(node)!.range;
      const inside = ordered(now).filter((one) => {
        const [u, v] = now.nodes.get(one)!.range;
        return u >= x && v <= y;
      });
      inside.forEach((one, n) =>
        nowIds.set(one, n === 0 ? id : `s:${step.seat}:${String(step.clock)}:${String(made + n)}`),
      );
      made += inside.length;
      ops.push({ op: "insert", id, html: sourceIn(after, now, node), ...place });
      continue;
    }
    const id = idOf(old);
    const oldParent = was.nodes.get(old)!.parent ?? was.body;
    if (from.get(parent) !== oldParent) {
      const oldSiblings = was.nodes.get(oldParent)!.children;
      const oldPrior = oldSiblings[oldSiblings.indexOf(old) - 1];
      ops.push({
        op: "move",
        id,
        ...place,
        from: { parent: idOf(oldParent), after: oldPrior === undefined ? null : idOf(oldPrior) },
      });
    }
    // What changed on it, class by class, attribute by attribute, and its own words.
    const [a, b] = [was.nodes.get(old)!, now.nodes.get(node)!];
    const classes = (node: typeof a) =>
      new Set((node.attributes.get("class") ?? "").split(/\s+/u).filter(Boolean));
    const [ca, cb] = [classes(a), classes(b)];
    for (const name of cb)
      if (!ca.has(name)) ops.push({ op: "class", id, name, to: true, from: false });
    for (const name of ca)
      if (!cb.has(name)) ops.push({ op: "class", id, name, to: false, from: true });
    for (const name of new Set([...a.attributes.keys(), ...b.attributes.keys()])) {
      if (name === "class") continue;
      const [x, y] = [a.attributes.get(name) ?? null, b.attributes.get(name) ?? null];
      if (x !== y) ops.push({ op: "attr", id, name, to: y, from: x });
    }
    if (b.children.length === 0 && a.children.length === 0 && a.text !== b.text && b.text !== null)
      ops.push({ op: "text", id, to: b.text, from: a.text ?? "" });
  }
  return ops;
}
