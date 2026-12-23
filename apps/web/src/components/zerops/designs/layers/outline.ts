/**
 * The layers list as rows: every screen, and under an open one its elements as a list of the page
 * shows them (`naming.ts`), or, while something is looked for, only what matches, flat under its
 * screen. Pure: the panel draws these rows and nothing decides in it.
 *
 * A row is known by an identity that outlives a write (`RowIdentity`): an element keeps its row,
 * and whether the row stands open, while an agent writes around it, though its node name in the
 * file's new text is another.
 */
import type { LayerKind, NodeId, ScreenNode, ScreenTree } from "@t3tools/shared/design/model";
import { layerChildren, layerParent, type LayerListing } from "@t3tools/shared/design/naming";
import { followNodes } from "@t3tools/shared/design/tree";

export const SCREEN_ROW = 44;
export const ELEMENT_ROW = 28;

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
};

// ── Identity ───────────────────────────────────────────────────────────────────────────────────

/** A screen's elements by a number that stays theirs from one text of the file to the next. */
export interface RowIdentity {
  readonly tree: ScreenTree;
  /** The file's text the tree was read from: a moved element is known again by its own source. */
  readonly text: string;
  readonly uidOf: ReadonlyMap<NodeId, number>;
  readonly nodeOf: ReadonlyMap<number, NodeId>;
}

/**
 * The identities in a screen's new text: an element found again keeps its number, a new one takes
 * the next. Found again means where it stood (`followNodes`, which reads the file in order), or,
 * for what that leaves over, the same source standing elsewhere: an element that was moved, with
 * all it holds. `next` hands out numbers, one counter for the whole list.
 */
export function followIdentity(
  before: RowIdentity | null,
  tree: ScreenTree,
  text: string,
  next: () => number,
): RowIdentity {
  if (before?.tree === tree) return before;
  const kept = new Map<NodeId, number>();
  if (before !== null) {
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
  return { tree, text, uidOf, nodeOf };
}

/** A row's key: its screen and its element's identity; the screen's own row has none. */
export const rowKey = (screen: string, uid: number | null) => `${screen}\u0000${uid ?? ""}`;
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
  readonly kind: LayerKind | "screen";
  readonly open: boolean;
  readonly hasChildren: boolean;
  /** Hidden by the person, which the eye takes back. */
  readonly hidden: boolean;
  /** Drawn faint: hidden, inside something hidden, or not drawn on a screen this wide. */
  readonly faint: boolean;
  readonly locked: boolean;
  readonly absolute: boolean;
  /** Inside an element that is selected. */
  readonly within: boolean;
  /** A screen that is a version of the one above it. */
  readonly version: boolean;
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
const DEVICE_TAIL = /[-_.](?:phone|mobile|tablet)$/iu;
const stemOf = (file: string) => file.replace(/\.html?$/iu, "");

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
  const placed = bases
    .filter((file) => places.has(file))
    .toSorted((a, b) => places.get(a)!.y - places.get(b)!.y);
  const ordered: string[] = [];
  for (let from = 0; from < placed.length;) {
    const top = places.get(placed[from]!)!.y;
    let to = from;
    while (to < placed.length && places.get(placed[to]!)!.y <= top + ROW_BAND) to += 1;
    ordered.push(...placed.slice(from, to).toSorted((a, b) => places.get(a)!.x - places.get(b)!.x));
    from = to;
  }
  ordered.push(...bases.filter((file) => !places.has(file)));
  // A phone's screen follows its desktop's.
  const stems = new Map(ordered.map((file) => [stemOf(file).toLowerCase(), file]));
  const after = new Map<string, string[]>();
  const kept = ordered.filter((file) => {
    const stem = stemOf(file);
    const desktop = DEVICE_TAIL.test(stem)
      ? stems.get(stem.replace(DEVICE_TAIL, "").toLowerCase())
      : undefined;
    if (desktop === undefined || desktop === file) return true;
    after.set(desktop, [...(after.get(desktop) ?? []), file]);
    return false;
  });
  const withVersions = (file: string): ListedScreen[] => [
    { file, version: false },
    ...(under.get(file) ?? []).map((member) => ({ file: member, version: true })),
  ];
  return kept.flatMap((file) => [
    ...withVersions(file),
    ...(after.get(file) ?? []).flatMap(withVersions),
  ]);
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
  /** Asked only for a screen whose elements are listed: identities cost a pass over its elements. */
  readonly identity: (screen: string) => RowIdentity | null;
  /** Row keys that stand open. */
  readonly open: ReadonlySet<string>;
  readonly everything: boolean;
  /** What is selected: its elements show whatever they are, and what they hold is marked. */
  readonly selected: { readonly screen: string; readonly nodes: ReadonlySet<NodeId> } | null;
  readonly filter: LayerFilter;
}

const isHidden = (node: ScreenNode) => node.attributes.has("hidden");

/** A component instance is named by its component: the words it holds tell two of them apart. */
const wordsBeside = (node: ScreenNode): string | null =>
  node.layer.kind === "component" && node.text !== null && node.text !== node.label
    ? node.text
    : null;

export function outlineRows(input: OutlineInput): ReadonlyArray<LayerRow> {
  const rows: LayerRow[] = [];
  let top = 0;
  const push = (row: Omit<LayerRow, "top">) => {
    rows.push({ ...row, top });
    top += row.height;
  };
  const flat = filtering(input.filter);
  const needle = input.filter.find.trim().toLowerCase();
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
      kind: "screen",
      hidden: false,
      faint: false,
      locked: false,
      absolute: false,
      within: false,
      version: listed.version,
      height: SCREEN_ROW,
    } as const;

    if (flat) {
      const identity = input.identity(listed.file);
      if (identity === null) continue;
      const found: Array<Omit<LayerRow, "top">> = [];
      for (const node of tree.nodes.values()) {
        if (node.id === tree.body) continue;
        if (!input.everything && node.layer.folded !== null && !selected.has(node.id)) continue;
        // By its name or by the words it says: a button is looked for by what stands on it.
        if (
          needle !== "" &&
          !node.label.toLowerCase().includes(needle) &&
          !(node.text ?? "").toLowerCase().includes(needle)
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
          label: node.label,
          written: node.label,
          words: wordsBeside(node),
          kind: node.layer.kind,
          open: false,
          hasChildren: false,
          hidden: isHidden(node),
          faint: isHidden(node) || node.layer.undrawn,
          locked: node.attributes.has("data-locked"),
          absolute: node.layer.absolute,
          within: false,
          version: false,
          height: ELEMENT_ROW,
        });
      }
      if (found.length === 0) continue;
      push({ ...head, open: true, hasChildren: true });
      for (const row of found) push(row);
      continue;
    }

    const under = layerChildren(tree, tree.body, listing);
    const open = input.open.has(key);
    push({ ...head, open, hasChildren: under.length > 0 });
    const identity = open ? input.identity(listed.file) : null;
    if (identity === null) continue;
    const visit = (id: NodeId, depth: number, faint: boolean, within: boolean) => {
      const node = tree.nodes.get(id);
      if (node === undefined) return;
      const rowOpen = input.open.has(rowKey(listed.file, identity.uidOf.get(id) ?? null));
      const children = layerChildren(tree, id, listing);
      const dim = faint || isHidden(node) || node.layer.undrawn;
      push({
        key: rowKey(listed.file, identity.uidOf.get(id) ?? null),
        screen: listed.file,
        node: id,
        depth,
        label: node.label,
        written: node.label,
        words: wordsBeside(node),
        kind: node.layer.kind,
        open: rowOpen,
        hasChildren: children.length > 0,
        hidden: isHidden(node),
        faint: dim,
        locked: node.attributes.has("data-locked"),
        absolute: node.layer.absolute,
        within,
        version: false,
        height: ELEMENT_ROW,
      });
      if (!rowOpen) return;
      const inside = within || selected.has(id);
      for (const child of children) visit(child, depth + 1, dim, inside);
    };
    for (const child of under) visit(child, base + 1, false, false);
  }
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
): ReadonlyArray<string> {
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
