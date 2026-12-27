/**
 * A loose thing: a rectangle, an ellipse, a star or a text made on the empty ground stands as a page
 * of its own holding it alone, and is one thing to the person: its page's place and size are its place and
 * size. Whether a page is one is read from what its file says, never from a mark beside it: a Mate
 * that reads or writes the file sees the same thing the canvas does, and no mark can disagree.
 */
import type { NodeId, ScreenTree } from "./model.ts";
import { writtenValue } from "./edit.ts";

/** A length as the file writes it (`0px`, `0`), in pixels; null where it says none in pixels. */
const pixels = (value: string | null): number | null => {
  const found = /^(-?\d*\.?\d+)(px)?$/u.exec(value ?? "");
  return found === null ? null : Number(found[1]);
};

/**
 * The page's loose thing: its body holds one shape, drawing or text and no words of its own,
 * standing free at the page's top left corner, as large as the page; a text whose width or height
 * the file leaves to its words hugs them, and its page is as large as they are drawn
 * (`hugsWords`). Null where the page is a page, a frame with one box in it included.
 */
export function looseThingOf(tree: ScreenTree, theme: string | null): NodeId | null {
  const body = tree.nodes.get(tree.body);
  const only = body?.children.length === 1 ? tree.nodes.get(body.children[0]!) : undefined;
  if (only === undefined || (body?.text ?? "").trim() !== "") return null;
  const words = only.typable && only.layer.kind === "text";
  if (
    !words &&
    only.layer.kind !== "shape" &&
    only.layer.kind !== "line" &&
    only.layer.drawn === undefined
  )
    return null;
  const said = (property: string) =>
    writtenValue(only.attributes, property, theme, tree.head.width);
  const length = (property: string) => pixels(said(property));
  if (said("position") !== "absolute" || length("left") !== 0 || length("top") !== 0) return null;
  const fits = (property: "width" | "height") => {
    const written = length(property);
    return written === tree.head[property] || (words && written === null);
  };
  return fits("width") && fits("height") ? only.id : null;
}

/** Whether a loose text's page takes its size from its words as drawn: it writes no size. */
export function hugsWords(tree: ScreenTree, node: NodeId, theme: string | null): boolean {
  const element = tree.nodes.get(node);
  if (!element?.typable) return false;
  const said = (property: string) =>
    writtenValue(element.attributes, property, theme, tree.head.width);
  return said("width") === null || said("height") === null;
}

/** Where a loose page's thing stands within it and how large, as its file writes them. */
export function writtenBox(
  tree: ScreenTree,
  node: NodeId,
  theme: string | null,
): { x: number; y: number; width: number | null; height: number | null } | null {
  const element = tree.nodes.get(node);
  if (!element) return null;
  const length = (property: string) =>
    pixels(writtenValue(element.attributes, property, theme, tree.head.width));
  const x = length("left");
  const y = length("top");
  return x === null || y === null
    ? null
    : { x, y, width: length("width"), height: length("height") };
}
