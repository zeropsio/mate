/**
 * Screens that arrived while the person had moved the view away: each stays new until it has been
 * in view, and the canvas names the new ones out of view at the edge they lie past, one press per
 * edge, which goes to them.
 */
import type { Box } from "@t3tools/shared/design/model";

export type ViewEdge = "left" | "right" | "top" | "bottom";

export interface NewScreensMark {
  readonly edge: ViewEdge;
  readonly screens: ReadonlyArray<string>;
}

const EDGES: ReadonlyArray<ViewEdge> = ["left", "right", "top", "bottom"];

const meets = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The edge a box out of view lies past: across before up or down. */
const edgeOf = (box: Box, view: Box): ViewEdge => {
  if (box.x >= view.x + view.width) return "right";
  if (box.x + box.width <= view.x) return "left";
  return box.y >= view.y + view.height ? "bottom" : "top";
};

/**
 * Of the new screens (their world boxes), those now in view are seen; the rest are marked at their
 * edge, in the order given.
 */
export function newScreenMarks(
  unseen: ReadonlyArray<{ readonly screen: string; readonly box: Box }>,
  view: Box,
): { readonly seen: ReadonlyArray<string>; readonly marks: ReadonlyArray<NewScreensMark> } {
  const seen: string[] = [];
  const byEdge = new Map<ViewEdge, string[]>();
  for (const { screen, box } of unseen) {
    if (meets(box, view)) {
      seen.push(screen);
      continue;
    }
    const edge = edgeOf(box, view);
    byEdge.set(edge, [...(byEdge.get(edge) ?? []), screen]);
  }
  return {
    seen,
    marks: EDGES.flatMap((edge) => {
      const screens = byEdge.get(edge);
      return screens ? [{ edge, screens }] : [];
    }),
  };
}
