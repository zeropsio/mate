/**
 * Masks, as a design writes them: the lowest of the selected elements (the first in reading order;
 * alone, it and every later sibling) gives its outline to a new group around them, and is kept in
 * it unseen. A shape gives its box and its corners (`clip-path`), a picture its own outline, its
 * transparency included (`mask-image`): CSS any browser draws, an export too. Releasing takes the
 * group away and shows the shape again.
 */
import type { Box, NodeId, ScreenNode, ScreenTree } from "@t3tools/shared/design/model";

import type { DesignSession, DesignSessionStore } from "../designSession";
import type { NodeLook } from "../frame/protocol";

/** What a mask is drawn from: a picture's file, or a shape's box and corner radius. */
export type MaskSource =
  | { readonly kind: "picture"; readonly file: string; readonly box: Box }
  | { readonly kind: "shape"; readonly box: Box; readonly radius: number };

const px = (value: number) => `${Math.round(value * 10) / 10}px`;

/** The group's own CSS for a mask of `source`, the group standing over `group` (screen pixels). */
export function maskStyle(source: MaskSource, group: Box): Record<string, string> {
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

/** What a selected element masks with: a picture by its file, anything else by its box. */
function sourceOf(node: ScreenNode, look: NodeLook): MaskSource {
  const file = node.tag === "img" ? node.attributes.get("src")?.trim() : undefined;
  if (file) return { kind: "picture", file, box: look.box };
  return {
    kind: "shape",
    box: look.box,
    radius: Number.parseFloat(look.style["border-top-left-radius"] ?? "") || 0,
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
  if (isMaskGroup(node, tree)) return { screen, group: node };
  const parent = node.parent === null ? undefined : tree.nodes.get(node.parent);
  return parent !== undefined && isMaskGroup(parent, tree) ? { screen, group: parent } : null;
}

/** A group masked by its first child, which stands unseen in it. */
function isMaskGroup(node: ScreenNode, tree: ScreenTree): boolean {
  const classes = node.attributes.get("class") ?? "";
  if (!/\[(?:mask-image|clip-path):/u.test(classes)) return false;
  const first = tree.nodes.get(node.children[0] ?? "");
  return (
    first !== undefined && /(?:^|\s)invisible(?:\s|$)/u.test(first.attributes.get("class") ?? "")
  );
}

/** Makes the mask: the shape unseen, and a group around the masked ones that takes its outline. */
export async function makeMask(store: DesignSessionStore): Promise<void> {
  const session = store.getState();
  const masked = maskedOf(session);
  if (!masked) return;
  const looks = (await session.frame(masked.screen)?.looks(masked.nodes)) ?? [];
  const byNode = new Map(looks.map((look) => [look.node, look]));
  const tree = session.tree(masked.screen);
  const mask = tree?.nodes.get(masked.nodes[0]!);
  const maskLook = byNode.get(masked.nodes[0]!);
  if (!tree || !mask || !maskLook || looks.length !== masked.nodes.length) return;
  const group = around(looks.map((look) => look.box));
  store.getState().edit(masked.screen, [
    { kind: "style", nodes: [mask.id], set: { visibility: "hidden" } },
    { kind: "wrap", nodes: masked.nodes, style: maskStyle(sourceOf(mask, maskLook), group) },
  ]);
}

/** Releases the mask: its group taken away, its shape seen again. */
export function releaseMask(store: DesignSessionStore): void {
  const session = store.getState();
  const found = maskGroupOf(session);
  const first = found?.group.children[0];
  if (!found || first === undefined) return;
  store.getState().edit(found.screen, [
    { kind: "style", nodes: [first], set: { visibility: null } },
    { kind: "unwrap", node: found.group.id },
  ]);
}
