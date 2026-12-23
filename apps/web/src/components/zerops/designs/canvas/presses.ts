/**
 * The prototype's ways the canvas draws: for a selected screen, every element of it that leads to
 * another screen; for selected elements, theirs and those inside them. Each is a line from the
 * element to the screen it leads to (`PressLines`), and the frames measure those elements so the
 * lines stand on them.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import { pressesOf, type PlayPress } from "@t3tools/shared/design/io/play";
import type { NodeId, ScreenTree } from "@t3tools/shared/design/model";

import type { CanvasSelection } from "../designSession";

/** One way from an element to a screen: a go, or a screen opened over this one. */
export interface PressWay {
  readonly screen: string;
  readonly node: NodeId;
  readonly kind: "go" | "open";
  readonly target: string;
}

/** The screens a press can lead to: the design's screens, never a component's card. */
export const pressTargets = (screens: ReadonlyArray<string>): ReadonlyArray<string> =>
  screens.filter((file) => designFileKind(file) === "screen");

const isWay = (press: PlayPress): press is Extract<PlayPress, { readonly kind: "go" | "open" }> =>
  press.kind === "go" || press.kind === "open";

/** The ways the selection shows, in reading order per screen. */
export function selectedWays(
  selection: CanvasSelection,
  treeOf: (screen: string) => ScreenTree | null,
  screens: ReadonlyArray<string>,
): ReadonlyArray<PressWay> {
  const targets = pressTargets(screens);
  const waysOf = (screen: string, keep: (tree: ScreenTree, node: NodeId) => boolean) => {
    const tree = treeOf(screen);
    if (!tree) return [];
    return pressesOf(tree, targets).flatMap(({ node, press }) =>
      isWay(press) && keep(tree, node)
        ? [{ screen, node, kind: press.kind, target: press.screen }]
        : [],
    );
  };
  if (selection.kind === "screens") {
    return selection.screens.flatMap((screen) => waysOf(screen, () => true));
  }
  if (selection.kind === "nodes") {
    const selected = new Set(selection.nodes);
    return waysOf(selection.screen, (tree, node) => {
      for (let at: NodeId | null = node; at !== null; at = tree.nodes.get(at)?.parent ?? null) {
        if (selected.has(at)) return true;
      }
      return false;
    });
  }
  return [];
}
