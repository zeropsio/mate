/**
 * The layers list as rows: every screen, and under an open one its elements as a list of the page
 * shows them (`naming.ts`), or, while something is looked for, only what matches, flat under its
 * screen. Pure: the panel draws these rows and nothing decides in it.
 *
 * A row is known by an identity that outlives a write (`RowIdentity`): an element keeps its row,
 * and whether the row stands open, while an agent writes around it, though its node name in the
 * file's new text is another.
 */
import { withCompanions } from "@t3tools/shared/design/format";
import type {
  DrawnMark,
  LayerKind,
  NodeId,
  RowSpot,
  ScreenNode,
  ScreenTree,
} from "@t3tools/shared/design/model";
import { layerChildren, layerParent, type LayerListing } from "@t3tools/shared/design/naming";
import { SET_TAG } from "@t3tools/shared/design/parts";
import { followNodes } from "@t3tools/shared/design/tree";

import { followByIds } from "../ownSteps";

export const SCREEN_ROW = 44;
export const ELEMENT_ROW = 28;
/** An element's row under a finger: a whole target tall, so no row's press reaches into the next. */
export const ELEMENT_ROW_FINGER = 44;

/** Which elements a filter of the list keeps, by what they are. */
export const KIND_GROUPS = [
  "text",
  "pictures",
  "components",
  "presses",
  "containers",
  "shapes",
] as const;
export type KindGroup = (typeof KIND_GROUPS)[number];

export const KIND_GROUP_WORDS: Readonly<Record<KindGroup, string>> = {
  text: "Text",
  pictures: "Pictures",
  components: "Components",
  presses: "Buttons and links",
  containers: "Containers",
  shapes: "Shapes",
};

const GROUP_OF: Readonly<Record<LayerKind, KindGroup>> = {
  heading: "text",
  text: "text",
  picture: "pictures",
  icon: "pictures",
  component: "components",
  button: "presses",
  link: "presses",
  field: "presses",
  row: "containers",
  column: "containers",
  wrap: "containers",
  grid: "containers",
  table: "containers",
  group: "containers",
  shape: "shapes",
  line: "shapes",
  mask: "shapes",
};

// ── Identity ───────────────────────────────────────────────────────────────────────────────────

/** A screen's elements by a number that stays theirs from one text of the file to the next. */
export interface RowIdentity {
  readonly tree: ScreenTree;
  /** The file's text the tree was read from: a moved element is known again by its own source. */
  readonly text: string;
  /** The file's element ids, where it has them: an element is known again by its id alone. */
  readonly ids: ReadonlyArray<string> | undefined;
  readonly uidOf: ReadonlyMap<NodeId, number>;
  readonly nodeOf: ReadonlyMap<number, NodeId>;
}

/**
 * The identities in a screen's new text: an element found again keeps its number, a new one takes
 * the next. Found again means by its id where both texts have ids (`followByIds`): a row deleted is
 * gone, never the next one alike. Without ids, where it stood (`followNodes`, which reads the file
 * in order), or, for what that leaves over, the same source standing elsewhere: an element that
 * was moved, with all it holds. `next` hands out numbers, one counter for the whole list.
 */
export function followIdentity(
  before: RowIdentity | null,
  tree: ScreenTree,
  text: string,
  ids: ReadonlyArray<string> | undefined,
  next: () => number,
): RowIdentity {
  if (before?.tree === tree) return before;
  const kept = new Map<NodeId, number>();
  const byIds =
    before === null
      ? null
      : followByIds({ tree: before.tree, ids: before.ids }, { tree, ids }, [
          ...before.uidOf.keys(),
        ]);
  if (before !== null && byIds !== null)
    for (const [was, now] of byIds) {
      const uid = before.uidOf.get(was);
      if (uid !== undefined && !kept.has(now)) kept.set(now, uid);
    }
  else if (before !== null) {
    const followed = followNodes(before.tree, tree, [...before.uidOf.keys()]);
    const taken = new Set<number>();
    for (const [was, now] of followed) {
      const uid = before.uidOf.get(was);
      if (uid === undefined || kept.has(now)) continue;
      kept.set(now, uid);
      taken.add(uid);
    }
    const sourceOf = (of: string, node: ScreenNode) => of.slice(node.range[0], node.range[1]);
    const left = new Map<string, number[]>();
    for (const node of before.tree.nodes.values()) {
      const uid = before.uidOf.get(node.id);
      if (uid === undefined || taken.has(uid) || node.id === before.tree.body) continue;
      const source = sourceOf(before.text, node);
      left.set(source, [...(left.get(source) ?? []), uid]);
    }
    if (left.size > 0) {
      for (const node of tree.nodes.values()) {
        if (kept.has(node.id) || node.id === tree.body) continue;
        const uid = left.get(sourceOf(text, node))?.shift();
        if (uid !== undefined) kept.set(node.id, uid);
      }
    }
  }
  const uidOf = new Map<NodeId, number>();
  const nodeOf = new Map<number, NodeId>();
  for (const id of tree.nodes.keys()) {
    const uid = kept.get(id) ?? next();
    uidOf.set(id, uid);
    nodeOf.set(uid, id);
  }
  return { tree, text, ids, uidOf, nodeOf };
}

/**
 * A row's key: its screen and its element's identity; the screen's own row has none. An element
 * inside a use is its use's identity and its node in the component: `12/n3`.
 */
export const rowKey = (screen: string, uid: number | string | null) =>
  `${screen}\u0000${uid ?? ""}`;

/**
 * Whether a row's element stands inside a use of a component (`n4/n3`): what its component
 * draws, which only the component names, moves or takes away.
 */
export const insideUse = (node: NodeId | null): boolean => node !== null && node.includes("/");

/** The key of an element inside a use (`n4/n3`): its use's identity, then the component's node. */
const innerKey = (screen: string, identity: RowIdentity, node: NodeId): string | null => {
  const [instance, inner] = node.split("/");
  const uid = instance === undefined ? undefined : identity.uidOf.get(instance);
  return uid === undefined || inner === undefined
    ? null
    : rowKey(screen, `${String(uid)}/${inner}`);
};

/** What a use's component holds, as rows under the use: its root's children, and theirs. */
const insideRoot = (part: ScreenTree): ReadonlyArray<NodeId> =>
  part.nodes.get(part.nodes.get(part.body)?.children[0] ?? "")?.children ?? [];
export const screenOfKey = (key: string) => key.slice(0, key.indexOf("\u0000"));

// ── Rows ───────────────────────────────────────────────────────────────────────────────────────

export interface LayerRow {
  readonly key: string;
  readonly screen: string;
  /** null: the screen itself. */
  readonly node: NodeId | null;
  readonly depth: number;
  readonly label: string;
  /** Its name as the file has it, where the list shows a shorter one: a screen's whole title. */
  readonly written: string;
  /** Which of several alike this is: a component instance's own words, said quietly after its name. */
  readonly words: string | null;
  /** An instance that changes something inside it (its `x-set`s): marked quietly, the sets unlisted. */
  readonly changed: boolean;
  readonly kind: LayerKind | "screen";
  /** A drawn thing's own shape, for its mark; null for anything else. */
  readonly drawn: DrawnMark | null;
  readonly open: boolean;
  readonly hasChildren: boolean;
  /** Hidden by the person, which the eye takes back. */
  readonly hidden: boolean;
  /** Drawn faint: hidden, inside something hidden, or not drawn on a screen this wide. */
  readonly faint: boolean;
  readonly locked: boolean;
  readonly absolute: boolean;
  /** Shown only when its condition holds as the design plays (`data-if` on an element that is no press). */
  readonly shownIf: boolean;
  /** Inside an element that is selected. */
  readonly within: boolean;
  /** A screen that is a version of the one above it. */
  readonly version: boolean;
  /** While something is looked for, a screen found by its own name: the keys stop on it too. */
  readonly found?: boolean;
  readonly top: number;
  readonly height: number;
}

export interface ListedScreen {
  readonly file: string;
  /** A version of another screen (`home.v2.html`), listed under it. */
  readonly version: boolean;
}

/** How far apart two screens' tops may be and still stand in one row of the canvas, in its pixels. */
const ROW_BAND = 320;

/** The canvas's rows of screens from the top, each from the left: screens whose tops stand within one band. */
export function canvasRows(
  screens: ReadonlyArray<string>,
  places: ReadonlyMap<string, { readonly x: number; readonly y: number }>,
): ReadonlyArray<{ readonly y: number; readonly files: ReadonlyArray<string> }> {
  const placed = screens.toSorted((a, b) => places.get(a)!.y - places.get(b)!.y);
  const rows: Array<{ y: number; files: ReadonlyArray<string> }> = [];
  for (let from = 0; from < placed.length;) {
    const top = places.get(placed[from]!)!.y;
    let to = from;
    while (to < placed.length && places.get(placed[to]!)!.y <= top + ROW_BAND) to += 1;
    rows.push({
      y: top,
      files: placed.slice(from, to).toSorted((a, b) => places.get(a)!.x - places.get(b)!.x),
    });
    from = to;
  }
  return rows;
}

/**
 * Where screens stand after one is moved in the list to stand before another (null: after the
 * last): it leaves its row, which closes up, and its new row makes room, each row laid out again
 * from where it began with the canvas's own gap. Only the screens that move are answered.
 */
export function placesAfterMove(
  places: ReadonlyMap<string, { readonly x: number; readonly y: number; readonly width: number }>,
  moved: string,
  before: string | null,
  gap: number,
): ReadonlyMap<string, { readonly x: number; readonly y: number }> {
  const rows = canvasRows([...places.keys()], places).map((row) => ({
    y: row.y,
    x: Math.min(...row.files.map((file) => places.get(file)!.x)),
    files: row.files.filter((file) => file !== moved),
  }));
  const target = before === null ? rows.at(-1) : rows.find((row) => row.files.includes(before));
  const moves = new Map<string, { readonly x: number; readonly y: number }>();
  if (target === undefined || !places.has(moved) || before === moved) return moves;
  const at = before === null ? target.files.length : target.files.indexOf(before);
  target.files = [...target.files.slice(0, at), moved, ...target.files.slice(at)];
  for (const row of rows) {
    let x = row.x;
    for (const file of row.files) {
      const now = places.get(file)!;
      if (now.x !== x || now.y !== row.y) moves.set(file, { x, y: row.y });
      x += now.width + gap;
    }
  }
  return moves;
}

/**
 * The rows of `design.json` after a screen is moved in the list to stand before another (null:
 * after the last of the last row): it takes that screen's row and the place before it, the row's
 * members numbered anew in their order. The canvas lays the rows out again from that
 * (`placeScreens`), so the design keeps flowing and nobody is given a place. A screen with no row
 * written yet stands in the last row, as the canvas lays it. null: the screen it would stand
 * before is in no row (a person placed it), which is a move by places.
 */
export function rowsAfterMove(input: {
  readonly rows: Readonly<Record<string, RowSpot>>;
  /** The design's screens that stand in rows (no place, no version), in the list's order. */
  readonly flowing: ReadonlyArray<string>;
  readonly moved: string;
  readonly before: string | null;
}): Readonly<Record<string, RowSpot>> | null {
  const { rows, flowing, moved, before } = input;
  const lastAt = Math.max(1, ...Object.values(rows).map((spot) => spot.at));
  const spotOf = (file: string): RowSpot => rows[file] ?? { at: lastAt, n: Infinity };
  const target = before ?? flowing.findLast((file) => file !== moved) ?? null;
  if (target === null || !flowing.includes(target)) return null;
  const at = spotOf(target).at;
  const members = flowing
    .filter((file) => file !== moved && spotOf(file).at === at)
    .toSorted((a, b) => spotOf(a).n - spotOf(b).n);
  const gap = before === null ? members.length : members.indexOf(before);
  const next = [...members.slice(0, gap), moved, ...members.slice(gap)];
  return { ...rows, ...Object.fromEntries(next.map((file, n) => [file, { at, n: n + 1 }])) };
}

/**
 * The screens as the canvas is read: its rows from the top, each from the left, by where the
 * screens stand (`places`), not by their files' names. A screen's versions stand under it, and a
 * phone's screen straight after the desktop screen it is the phone of, wherever it was put.
 */
export function listScreens(
  screens: ReadonlyArray<string>,
  places: ReadonlyMap<string, { readonly x: number; readonly y: number }>,
  versions: ReadonlyArray<{ readonly base: string; readonly members: ReadonlyArray<string> }>,
): ReadonlyArray<ListedScreen> {
  const under = new Map(versions.map((set) => [set.base, set.members.slice(1)]));
  const isVersion = new Set(versions.flatMap((set) => set.members.slice(1)));
  const bases = screens.filter((file) => !isVersion.has(file));
  const ordered = canvasRows(
    bases.filter((file) => places.has(file)),
    places,
  ).flatMap((row) => row.files);
  ordered.push(...bases.filter((file) => !places.has(file)));
  const withVersions = (file: string): ListedScreen[] => [
    { file, version: false },
    ...(under.get(file) ?? []).map((member) => ({ file: member, version: true })),
  ];
  // A phone's screen follows its desktop's, by the canvas's own rule for a row.
  return withCompanions(ordered).flatMap(withVersions);
}

export interface LayerFilter {
  readonly find: string;
  readonly kinds: ReadonlySet<KindGroup>;
  readonly onlySelected: boolean;
}

export const filtering = (filter: LayerFilter) =>
  filter.find.trim() !== "" || filter.kinds.size > 0 || filter.onlySelected;

export interface OutlineInput {
  readonly screens: ReadonlyArray<ListedScreen>;
  /** A screen's tree: all a closed screen's row needs (its name, whether it holds anything). */
  readonly tree: (screen: string) => ScreenTree | null;
  /** What each screen is called among the others (`screenNames`). */
  readonly names: ReadonlyMap<string, string>;
  /** The words an element shows when they are not its file's (a text that follows a variable); else null. */
  readonly shown: (node: ScreenNode) => string | null;
  /** Asked only for a screen whose elements are listed: identities cost a pass over its elements. */
  readonly identity: (screen: string) => RowIdentity | null;
  /** Row keys that stand open. */
  readonly open: ReadonlySet<string>;
  readonly everything: boolean;
  /** What is selected: its elements show whatever they are, and what they hold is marked. */
  readonly selected: { readonly screen: string; readonly nodes: ReadonlySet<NodeId> } | null;
  readonly filter: LayerFilter;
  /** The component a use draws, as its file reads: what the use holds, listed under it. */
  readonly inside: (screen: string, instance: NodeId) => ScreenTree | null;
  /** How tall an element's row is: `ELEMENT_ROW`, or a finger's where one points. */
  readonly elementRow?: number;
}

const isHidden = (node: ScreenNode) => node.attributes.has("hidden");

/** An element that is no press, shown only when its condition holds as the design plays. */
const isShownIf = (node: ScreenNode) =>
  (node.attributes.has("data-if") || node.attributes.has("data-if-not")) &&
  !(node.tag === "a" && node.attributes.has("href")) &&
  !["data-go", "data-open", "data-close"].some((name) => node.attributes.has(name));

/** An instance's changes inside it are no layers of their own: the instance stands for them. */
const isSet = (tree: ScreenTree, id: NodeId) => tree.nodes.get(id)?.tag === SET_TAG;
const setsOf = (tree: ScreenTree, node: ScreenNode) =>
  node.children.flatMap((id) => {
    const child = tree.nodes.get(id);
    return child?.tag === SET_TAG ? [child] : [];
  });

/** A component instance is named by its component: the words it holds tell two of them apart. */
const wordsBeside = (node: ScreenNode): string | null =>
  node.layer.kind === "component" && node.text !== null && node.text !== node.label
    ? node.text
    : null;

export function outlineRows(input: OutlineInput): ReadonlyArray<LayerRow> {
  const rows: LayerRow[] = [];
  const elementRow = input.elementRow ?? ELEMENT_ROW;
  let top = 0;
  const push = (row: Omit<LayerRow, "top">) => {
    rows.push({ ...row, top });
    top += row.height;
  };
  const flat = filtering(input.filter);
  // A component is found as its file spells it too: `ferry-nav` is "Ferry nav".
  const plain = (words: string) => words.toLowerCase().replace(/[-_\s]+/gu, " ");
  const needle = plain(input.filter.find.trim());
  // While finding, each page's rows, in the order they are best found.
  const blocks: Array<{ rank: number; rows: ReadonlyArray<Omit<LayerRow, "top">> }> = [];
  for (const listed of input.screens) {
    const tree = input.tree(listed.file);
    if (tree === null) continue;
    const selected = input.selected?.screen === listed.file ? input.selected.nodes : NONE;
    const listing: LayerListing = { everything: input.everything, kept: selected };
    const key = rowKey(listed.file, null);
    const base = listed.version ? 1 : 0;
    const head = {
      key,
      screen: listed.file,
      node: null,
      depth: base,
      label: input.names.get(listed.file) ?? tree.head.title,
      written: tree.head.title,
      words: null,
      changed: false,
      kind: "screen",
      drawn: null,
      hidden: false,
      faint: false,
      locked: false,
      absolute: false,
      shownIf: false,
      within: false,
      version: listed.version,
      height: SCREEN_ROW,
    } as const;

    if (flat) {
      const identity = input.identity(listed.file);
      if (identity === null) continue;
      const found: Array<Omit<LayerRow, "top">> = [];
      for (const node of tree.nodes.values()) {
        if (node.id === tree.body || node.tag === SET_TAG) continue;
        if (!input.everything && node.layer.folded !== null && !selected.has(node.id)) continue;
        // By its name or by the words it says: a button is looked for by what stands on it, an
        // instance by the words it changes inside it too.
        const said = [node.text ?? "", ...setsOf(tree, node).map((set) => set.text ?? "")]
          .map(plain)
          .join("\n");
        if (
          needle !== "" &&
          !plain(input.shown(node) ?? node.label).includes(needle) &&
          !said.includes(needle)
        ) {
          continue;
        }
        if (input.filter.kinds.size > 0 && !input.filter.kinds.has(GROUP_OF[node.layer.kind])) {
          continue;
        }
        if (input.filter.onlySelected && !selected.has(node.id)) continue;
        found.push({
          key: rowKey(listed.file, identity.uidOf.get(node.id) ?? null),
          screen: listed.file,
          node: node.id,
          depth: base + 1,
          label: input.shown(node) ?? node.label,
          written: node.label,
          words: wordsBeside(node),
          changed: setsOf(tree, node).length > 0,
          kind: node.layer.kind,
          drawn: node.layer.drawn ?? null,
          open: false,
          hasChildren: false,
          hidden: isHidden(node),
          faint: isHidden(node) || node.layer.undrawn,
          locked: node.attributes.has("data-locked"),
          absolute: node.layer.absolute,
          shownIf: isShownIf(node),
          within: false,
          version: false,
          height: elementRow,
        });
      }
      // A page is found by its name as well as by what it holds.
      const named =
        needle !== "" &&
        input.filter.kinds.size === 0 &&
        !input.filter.onlySelected &&
        plain(head.label).includes(needle);
      if (found.length === 0 && !named) continue;
      // Pages found by name come first, a page or a layer named exactly so before a part of one.
      const exactly = (label: string) => plain(label) === needle;
      found.sort((a, b) => Number(exactly(b.label)) - Number(exactly(a.label)));
      blocks.push({
        rank: named
          ? exactly(head.label)
            ? 0
            : 1
          : found.some((row) => exactly(row.label))
            ? 2
            : 3,
        rows: [
          {
            ...head,
            open: found.length > 0,
            hasChildren: found.length > 0,
            ...(named ? { found: true } : {}),
          },
          ...found,
        ],
      });
      continue;
    }

    const open = input.open.has(key);
    // A closed screen's row asks for no name of its elements: a screen is named when it is opened.
    push({ ...head, open, hasChildren: (tree.nodes.get(tree.body)?.children.length ?? 0) > 0 });
    const identity = open ? input.identity(listed.file) : null;
    if (identity === null) continue;
    const under = layerChildren(tree, tree.body, listing).filter((id) => !isSet(tree, id));
    const visit = (id: NodeId, depth: number, faint: boolean, within: boolean) => {
      const node = tree.nodes.get(id);
      if (node === undefined) return;
      const rowOpen = input.open.has(rowKey(listed.file, identity.uidOf.get(id) ?? null));
      const children = layerChildren(tree, id, listing).filter((child) => !isSet(tree, child));
      const part = node.layer.kind === "component" ? input.inside(listed.file, id) : null;
      const dim = faint || isHidden(node) || node.layer.undrawn;
      push({
        key: rowKey(listed.file, identity.uidOf.get(id) ?? null),
        screen: listed.file,
        node: id,
        depth,
        label: input.shown(node) ?? node.label,
        written: node.label,
        words: wordsBeside(node),
        changed: setsOf(tree, node).length > 0,
        kind: node.layer.kind,
        drawn: node.layer.drawn ?? null,
        open: rowOpen,
        hasChildren: children.length > 0 || (part !== null && insideRoot(part).length > 0),
        hidden: isHidden(node),
        faint: dim,
        locked: node.attributes.has("data-locked"),
        absolute: node.layer.absolute,
        shownIf: isShownIf(node),
        within,
        version: false,
        height: elementRow,
      });
      if (!rowOpen) return;
      const inside = within || selected.has(id);
      for (const child of children) visit(child, depth + 1, dim, inside);
      if (part !== null)
        for (const child of insideRoot(part)) visitInner(id, part, child, depth + 1, dim);
    };
    // A use's own elements, as its component draws them: named `use/node`, as the canvas names them.
    const visitInner = (
      instance: NodeId,
      part: ScreenTree,
      id: NodeId,
      depth: number,
      faint: boolean,
    ) => {
      const node = part.nodes.get(id);
      if (node === undefined) return;
      const inner = `${instance}/${id}`;
      const key = innerKey(listed.file, identity, inner);
      if (key === null) return;
      const rowOpen = input.open.has(key);
      // What this use says of it (Hide, Lock) stands in its set for it, named as the component names it.
      const named = node.attributes.get("data-name");
      const use = tree.nodes.get(instance);
      const set =
        named === undefined || use === undefined
          ? undefined
          : setsOf(tree, use).find((each) => each.attributes.get("name") === named);
      const hidden = set?.attributes.has("hidden") ?? isHidden(node);
      const dim = faint || hidden || node.layer.undrawn;
      // Words this use gives it, by its prop (`{title}`) or in its set, name its row as they show.
      const prop = /^\{([\w-]+)\}$/u.exec(node.text?.trim() ?? "")?.[1];
      const given =
        (prop === undefined ? undefined : use?.attributes.get(prop)) ??
        (set?.text?.trim() || undefined);
      push({
        key,
        screen: listed.file,
        node: inner,
        depth,
        label: given ?? input.shown(node) ?? node.label,
        written: node.label,
        words: null,
        changed: false,
        kind: node.layer.kind,
        drawn: node.layer.drawn ?? null,
        open: rowOpen,
        hasChildren: node.children.length > 0,
        hidden,
        faint: dim,
        locked: set?.attributes.has("data-locked") ?? false,
        absolute: node.layer.absolute,
        shownIf: isShownIf(node),
        within: false,
        version: false,
        height: elementRow,
      });
      if (rowOpen)
        for (const child of node.children) visitInner(instance, part, child, depth + 1, dim);
    };
    for (const child of under) visit(child, base + 1, false, false);
  }
  for (const block of blocks.toSorted((a, b) => a.rank - b.rank))
    for (const row of block.rows) push(row);
  return rows;
}

const NONE: ReadonlySet<NodeId> = new Set();

/** The row at a height of the list, by halving; -1 for an empty list. */
export function rowAt(rows: ReadonlyArray<LayerRow>, y: number): number {
  let low = 0;
  let high = rows.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (rows[middle]!.top <= y) low = middle;
    else high = middle - 1;
  }
  return rows.length === 0 ? -1 : low;
}

/** The keys that must stand open for an element's row to be in the list: its screen and what holds it. */
export function keysAbove(
  identity: RowIdentity,
  screen: string,
  node: NodeId,
  listing: LayerListing,
  /** The component a use inside `node` draws, for an element inside a use. */
  part?: ScreenTree | null,
): ReadonlyArray<string> {
  // Inside a use: its use's rows, the use's own, then the rows in the component above it.
  const [instance, inner] = node.split("/");
  if (instance !== undefined && inner !== undefined && part != null) {
    const keys = [
      ...keysAbove(identity, screen, instance, listing),
      rowKey(screen, identity.uidOf.get(instance) ?? null),
    ];
    const root = part.nodes.get(part.body)?.children[0];
    const above: string[] = [];
    for (
      let at = part.nodes.get(inner)?.parent ?? null;
      at !== null && at !== root && at !== part.body;
      at = part.nodes.get(at)?.parent ?? null
    ) {
      const key = innerKey(screen, identity, `${instance}/${at}`);
      if (key !== null) above.unshift(key);
    }
    return [...keys, ...above];
  }
  const keys = [rowKey(screen, null)];
  for (
    let at = layerParent(identity.tree, node, listing);
    at !== null;
    at = layerParent(identity.tree, at, listing)
  ) {
    keys.push(rowKey(screen, identity.uidOf.get(at) ?? null));
  }
  return keys;
}

/**
 * The row that stands for an element in the list as it is now: its own, else the nearest row
 * above it that is listed (a closed one that holds it), else its screen's.
 */
export function rowFor(
  index: ReadonlyMap<string, number>,
  identity: RowIdentity | null,
  screen: string,
  node: NodeId | null,
): string | null {
  const own = rowKey(screen, null);
  if (identity === null) return index.has(own) ? own : null;
  // Inside a use: its own row when listed, else the use's.
  if (node !== null && insideUse(node)) {
    const key = innerKey(screen, identity, node);
    if (key !== null && index.has(key)) return key;
    return rowFor(index, identity, screen, node.split("/")[0] ?? null);
  }
  for (let at: NodeId | null = node; at !== null && at !== identity.tree.body;) {
    const key = rowKey(screen, identity.uidOf.get(at) ?? null);
    if (index.has(key)) return key;
    at = identity.tree.nodes.get(at)?.parent ?? null;
  }
  return index.has(own) ? own : null;
}

/** Every key inside a row, itself too: what ⌥ opens or closes with one press. */
export function keysInside(
  identity: RowIdentity,
  screen: string,
  node: NodeId | null,
  listing: LayerListing,
): ReadonlyArray<string> {
  const keys: string[] = [];
  const visit = (id: NodeId) => {
    const children = layerChildren(identity.tree, id, listing);
    if (children.length === 0) return;
    keys.push(rowKey(screen, id === identity.tree.body ? null : (identity.uidOf.get(id) ?? null)));
    for (const child of children) visit(child);
  };
  visit(node ?? identity.tree.body);
  return keys;
}

/**
 * Where a write landed in a screen: the innermost element holding the first byte that changed, or
 * the last element when the write stands after all of them. null when nothing changed.
 */
export function writtenIn(before: string | null, after: string, tree: ScreenTree): NodeId | null {
  let at = 0;
  if (before !== null) {
    const shortest = Math.min(before.length, after.length);
    while (at < shortest && before[at] === after[at]) at += 1;
    if (at === shortest && before.length === after.length) return null;
  }
  let found: NodeId | null = null;
  let width = Infinity;
  for (const node of tree.nodes.values()) {
    if (node.id === tree.body) continue;
    const [from, to] = node.range;
    if (from <= at && at <= to && to - from < width) {
      found = node.id;
      width = to - from;
    }
  }
  return found ?? tree.nodes.get(tree.body)?.children.at(-1) ?? null;
}
