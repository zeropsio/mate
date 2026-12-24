/**
 * Masks, as a design writes them: the lowest of the selected elements (the first in reading order;
 * alone, it and every later sibling) gives its outline to a new group around them, and is kept in
 * it unseen. A shape gives its box and its corners (`clip-path`), a picture its own outline, its
 * transparency included (`mask-image`): CSS any browser draws, an export too. A text or a drawing
 * names itself the mask (`data-mask`) and the page's paint runtime draws its outline, glyph by
 * glyph, as an SVG mask. Releasing takes the group away and shows the mask again.
 */
import type { Box, NodeId, ScreenNode } from "@t3tools/shared/design/model";
import { isMaskGroup, MASK_ATTRIBUTE } from "@t3tools/shared/design/naming";

import type { DesignSession, DesignSessionStore } from "../designSession";
import { unwrapEdits, wrapEdits } from "../canvas/wrapPlaced";
import type { NodeLook } from "../frame/protocol";

/** What a mask is drawn from: a picture's file, or a shape's box and corner radius. */
export type MaskSource =
  | { readonly kind: "picture"; readonly file: string; readonly box: Box }
  | { readonly kind: "shape"; readonly box: Box; readonly radius: number }
  /** Words or a drawing: the runtime draws its own outline. */
  | { readonly kind: "outline" };

const px = (value: number) => `${Math.round(value * 10) / 10}px`;

/** The group's own CSS for a mask of `source`, the group standing over `group` (screen pixels). */
export function maskStyle(source: MaskSource, group: Box): Record<string, string> {
  if (source.kind === "outline") return {};
  const x = source.box.x - group.x;
  const y = source.box.y - group.y;
  if (source.kind === "picture") {
    return {
      "mask-image": `url(${source.file})`,
      "mask-size": `${px(source.box.width)} ${px(source.box.height)}`,
      "mask-position": `${px(x)} ${px(y)}`,
      "mask-repeat": "no-repeat",
    };
  }
  const { width, height } = source.box;
  // A radius that rounds the whole side is an ellipse, as a person drew it.
  if (source.radius >= Math.min(width, height) / 2 - 0.5) {
    return {
      "clip-path": `ellipse(${px(width / 2)} ${px(height / 2)} at ${px(x + width / 2)} ${px(y + height / 2)})`,
    };
  }
  const right = group.width - (x + width);
  const bottom = group.height - (y + height);
  return {
    "clip-path": `inset(${px(y)} ${px(right)} ${px(bottom)} ${px(x)}${source.radius > 0 ? ` round ${px(source.radius)}` : ""})`,
  };
}

/** The smallest box around all of `boxes`. */
const around = (boxes: ReadonlyArray<Box>): Box => {
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
};

/** What a selected element masks with: a picture by its file, words or a drawing by their outline, anything else by its box. */
function sourceOf(node: ScreenNode, look: NodeLook, holdsWords: boolean): MaskSource {
  const file = node.tag === "img" ? node.attributes.get("src")?.trim() : undefined;
  if (file) return { kind: "picture", file, box: look.box };
  if (node.tag === "svg" || holdsWords) return { kind: "outline" };
  // A corner in % (an ellipse is half of each side) is of the shorter side; half or more is round.
  const corner = look.style["border-top-left-radius"] ?? "";
  const shorter = Math.min(look.box.width, look.box.height);
  return {
    kind: "shape",
    box: look.box,
    radius: corner.trim().endsWith("%")
      ? Number.parseFloat(corner) >= 50
        ? shorter / 2
        : (shorter * Number.parseFloat(corner)) / 100
      : Number.parseFloat(corner) || 0,
  };
}

/** The elements a mask would take: the selection as siblings, the mask first; null when it cannot. */
export function maskedOf(session: DesignSession): { screen: string; nodes: NodeId[] } | null {
  if (!session.mayEdit || session.selection.kind !== "nodes") return null;
  const { screen, nodes } = session.selection;
  const tree = session.tree(screen);
  const first = tree?.nodes.get(nodes[0] ?? "");
  const parent = first?.parent == null ? undefined : tree?.nodes.get(first.parent);
  if (!tree || !first || !parent) return null;
  const siblings = parent.children;
  if (!nodes.every((node) => siblings.includes(node))) return null;
  const ordered =
    nodes.length === 1
      ? siblings.slice(siblings.indexOf(first.id))
      : siblings.filter((node) => nodes.includes(node));
  return ordered.length >= 2 ? { screen, nodes: ordered } : null;
}

/** The group a mask made, when the selection is it or stands in it; null for none. */
export function maskGroupOf(session: DesignSession): { screen: string; group: ScreenNode } | null {
  if (!session.mayEdit || session.selection.kind !== "nodes") return null;
  const { screen, nodes } = session.selection;
  const tree = session.tree(screen);
  if (!tree || nodes.length !== 1) return null;
  const node = tree.nodes.get(nodes[0]!);
  if (node === undefined) return null;
  if (isMaskGroup(node, (id) => tree.nodes.get(id))) return { screen, group: node };
  const parent = node.parent === null ? undefined : tree.nodes.get(node.parent);
  return parent !== undefined && isMaskGroup(parent, (id) => tree.nodes.get(id))
    ? { screen, group: parent }
    : null;
}

/** Makes the mask: the shape unseen, and a group around the masked ones that takes its outline. */
export async function makeMask(store: DesignSessionStore): Promise<void> {
  const session = store.getState();
  const masked = maskedOf(session);
  if (!masked) return;
  const looks = (await (await session.wake(masked.screen))?.looks(masked.nodes)) ?? [];
  const byNode = new Map(looks.map((look) => [look.node, look]));
  const tree = session.tree(masked.screen);
  const mask = tree?.nodes.get(masked.nodes[0]!);
  const maskLook = byNode.get(masked.nodes[0]!);
  if (!tree || !mask || !maskLook || looks.length !== masked.nodes.length) return;
  const group = around(looks.map((look) => look.box));
  // A shape holds no words: an element that could take some and has none masks by its box.
  const source = sourceOf(mask, maskLook, mask.typable && (mask.text ?? "").trim() !== "");
  store.getState().edit(masked.screen, [
    { kind: "style", nodes: [mask.id], set: { visibility: "hidden" } },
    ...(source.kind === "outline"
      ? [{ kind: "attribute" as const, nodes: [mask.id], name: MASK_ATTRIBUTE, value: "" }]
      : []),
    // Freely placed things get a group that stands where they stood, as large as `group`.
    ...wrapEdits(looks, masked.nodes, maskStyle(source, group)),
  ]);
}

/** Releases the mask: its group taken away, its shape seen again, everything where it stands. */
export async function releaseMask(store: DesignSessionStore): Promise<void> {
  const session = store.getState();
  const found = maskGroupOf(session);
  const first = found?.group.children[0];
  if (!found || first === undefined) return;
  const looks =
    (await (await session.wake(found.screen))?.looks([found.group.id, ...found.group.children])) ??
    [];
  const byNode = new Map(looks.map((look) => [look.node, look]));
  store.getState().edit(found.screen, [
    { kind: "style", nodes: [first], set: { visibility: null } },
    { kind: "attribute", nodes: [first], name: MASK_ATTRIBUTE, value: null },
    ...unwrapEdits(
      byNode.get(found.group.id),
      found.group.children.flatMap((child) => byNode.get(child) ?? []),
      found.group.id,
    ),
  ]);
}
