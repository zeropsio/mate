/**
 * A joined shape, as a design's file writes it: one drawing whose first shape is the outline its
 * parts make together, computed and written in the file, and whose other shapes are the parts,
 * kept unseen. Plain SVG that any browser draws as it stands; the parts stay to be changed, and
 * the outline is computed anew from them (`joinedPath.ts`).
 *
 * ```html
 * <svg viewBox="0 0 220 160" data-join="unite" data-name="Union" class="… fill-brand">
 *   <path data-joined="" fill-rule="evenodd" d="M0 0H140…Z" />
 *   <rect data-name="Rectangle" visibility="hidden" x="0" y="0" width="140" height="100" rx="16" />
 *   <ellipse data-name="Ellipse" visibility="hidden" cx="160" cy="100" rx="60" ry="60" />
 * </svg>
 * ```
 *
 * Inside a drawing the same thing is a `<g data-join>`. Subtract takes every later part from the
 * first; intersect keeps what every part covers; exclude what an odd number of them cover.
 */
import type { NodeId, ScreenNode, ScreenTree } from "./model.ts";

/** On the drawing (or group) that is a joined shape: how its parts are joined. */
export const JOIN_ATTRIBUTE = "data-join";
/** On the path that draws a joined shape's outline: its first child. */
export const JOINED_ATTRIBUTE = "data-joined";

export const JOIN_KINDS = ["unite", "subtract", "intersect", "exclude"] as const;
export type JoinKind = (typeof JOIN_KINDS)[number];

/** What a person presses, and the name a joined shape is given. */
export const JOIN_WORDS: Readonly<
  Record<JoinKind, { readonly act: string; readonly name: string }>
> = {
  unite: { act: "Unite", name: "Union" },
  subtract: { act: "Subtract", name: "Subtraction" },
  intersect: { act: "Intersect", name: "Intersection" },
  exclude: { act: "Exclude", name: "Exclusion" },
};

/** How an element joins its parts; null for anything that is no joined shape. */
export const joinKindOf = (node: ScreenNode | undefined): JoinKind | null => {
  const kind = node?.attributes.get(JOIN_ATTRIBUTE)?.trim();
  return (JOIN_KINDS as ReadonlyArray<string>).includes(kind ?? "") ? (kind as JoinKind) : null;
};

/** The outline a joined shape draws: never a part, never a layer of its own. */
export const isJoinedOutline = (node: ScreenNode | undefined): boolean =>
  node?.attributes.has(JOINED_ATTRIBUTE) === true;

/** A joined shape's parts, lowest first. */
export const joinPartsOf = (tree: ScreenTree, join: ScreenNode): ReadonlyArray<NodeId> =>
  join.children.filter((child) => !isJoinedOutline(tree.nodes.get(child)));

/** The joined shape an element is a part of; null for one that is none's. */
export const joinOfPart = (tree: ScreenTree, node: NodeId): ScreenNode | null => {
  const found = tree.nodes.get(node);
  const parent = found?.parent == null ? undefined : tree.nodes.get(found.parent);
  return parent !== undefined && joinKindOf(parent) !== null && !isJoinedOutline(found)
    ? parent
    : null;
};
