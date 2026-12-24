/**
 * A shape of a drawing painted by a gradient of the drawing's own (`fill="url(#sun)"`, a
 * `<linearGradient>` or `<radialGradient>` with its `<stop>`s): read as the inspector's gradient,
 * and written back into those stops, so the Fill shows and changes what the shape is painted with.
 */
import type { NodeId, ScreenEdit, ScreenNode, ScreenTree } from "@t3tools/shared/design/model";

import type { Gradient, GradientStop } from "./css.logic";

/** The drawing's gradient a fill names (`url("#sun")`), with its stops; null for any other fill. */
export function drawnGradientOf(
  tree: ScreenTree,
  fill: string,
): {
  readonly node: ScreenNode;
  readonly gradient: Gradient;
  readonly stops: ReadonlyArray<NodeId>;
} | null {
  const id = /^url\(\s*["']?#([^"')]+)["']?\s*\)/u.exec(fill.trim())?.[1];
  if (id === undefined) return null;
  const node = [...tree.nodes.values()].find((each) => each.attributes.get("id") === id);
  const tag = node?.tag.toLowerCase();
  const kind = tag === "lineargradient" ? "linear" : tag === "radialgradient" ? "radial" : null;
  if (node === undefined || kind === null) return null;
  const stopNodes = node.children.flatMap((child) => {
    const stop = tree.nodes.get(child);
    return stop?.tag.toLowerCase() === "stop" ? [stop] : [];
  });
  const stops = stopNodes.map((stop): GradientStop => {
    const offset = stop.attributes.get("offset") ?? "0";
    const at = offset.endsWith("%") ? Number.parseFloat(offset) : Number.parseFloat(offset) * 100;
    const styled = /stop-color\s*:\s*([^;]+)/u.exec(stop.attributes.get("style") ?? "")?.[1];
    return {
      color: (styled ?? stop.attributes.get("stop-color") ?? "#000000").trim(),
      at: Number.isFinite(at) ? Math.min(100, Math.max(0, at)) : 0,
    };
  });
  const number = (name: string, fallback: number) => {
    const value = Number.parseFloat(node.attributes.get(name) ?? "");
    return Number.isFinite(value) ? value : fallback;
  };
  // SVG's direction as CSS says it: 0° to the top, 90° to the right.
  const dx = number("x2", 1) - number("x1", 0);
  const dy = number("y2", 0) - number("y1", 0);
  const angle = Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360);
  return {
    node,
    gradient: { kind, angle: kind === "linear" ? angle : 0, stops },
    stops: stopNodes.map((stop) => stop.id),
  };
}

const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * The edits that make the drawing's gradient this one: its direction (a linear one's ends) and its
 * stops, each one standing changed where it stands (so the shape stays chosen), a new one after
 * them, one no longer there taken away. A kind SVG has no gradient for (angular) keeps the
 * drawing's own.
 */
export function drawnGradientEdits(
  found: { readonly node: ScreenNode; readonly stops: ReadonlyArray<NodeId> },
  gradient: Gradient,
): ReadonlyArray<ScreenEdit> {
  const edits: ScreenEdit[] = [];
  if (found.node.tag.toLowerCase() === "lineargradient") {
    const radians = (gradient.angle * Math.PI) / 180;
    const dx = Math.sin(radians) / 2;
    const dy = -Math.cos(radians) / 2;
    for (const [name, value] of [
      ["x1", 0.5 - dx],
      ["y1", 0.5 - dy],
      ["x2", 0.5 + dx],
      ["y2", 0.5 + dy],
    ] as const) {
      edits.push({ kind: "attribute", nodes: [found.node.id], name, value: String(round(value)) });
    }
  }
  gradient.stops.slice(0, found.stops.length).forEach((stop, index) => {
    const node = found.stops[index]!;
    edits.push(
      { kind: "attribute", nodes: [node], name: "offset", value: String(round(stop.at / 100)) },
      { kind: "attribute", nodes: [node], name: "stop-color", value: stop.color },
      // Its colour said once: a style that said it too would win over the one written.
      { kind: "attribute", nodes: [node], name: "style", value: null },
    );
  });
  const added = gradient.stops.slice(found.stops.length);
  if (added.length > 0) {
    const last = found.stops.at(-1);
    const index = last === undefined ? 0 : found.node.children.indexOf(last) + 1;
    edits.push({
      kind: "insert",
      parent: found.node.id,
      index,
      html: added
        .map((stop) => `<stop offset="${round(stop.at / 100)}" stop-color="${stop.color}"/>`)
        .join(""),
    });
  }
  const gone = found.stops.slice(gradient.stops.length);
  if (gone.length > 0) edits.push({ kind: "remove", nodes: gone });
  return edits;
}
