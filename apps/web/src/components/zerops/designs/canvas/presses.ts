/**
 * The prototype's ways the canvas draws: for a selected screen, every element of it that leads to
 * another screen; for selected elements, theirs and those inside them. Each is a line from the
 * element to the screen it leads to (`PressLines`), and the frames measure those elements so the
 * lines stand on them. A press that waits on a condition says so, and leads to its otherwise too;
 * one whose condition names what the design no longer has says that. Each says what starts it.
 */
import { conditionOf, FORM_CONDITION, otherwiseOf } from "@t3tools/shared/design/io/conditions";
import { designFileKind } from "@t3tools/shared/design/format";
import { pressesOf, screenOf, type PlayPress } from "@t3tools/shared/design/io/play";
import type { NodeId, ScreenTree } from "@t3tools/shared/design/model";
import { startOf, type PlayStart } from "@t3tools/shared/design/io/starts";

import type { CanvasSelection } from "../designSession";

/** One way from an element to a screen: a go, a screen opened over this one, or its otherwise. */
export interface PressWay {
  readonly screen: string;
  readonly node: NodeId;
  readonly kind: "go" | "open" | "otherwise";
  readonly target: string;
  /** It goes only when its condition holds; `gone`: the condition names what is no more. */
  readonly when: "always" | "if" | "gone";
  /** What starts it; from the page's body, it is the page's own. */
  readonly start: PlayStart;
  readonly page: boolean;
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
  // The names the design's elements have: what a condition can still name.
  let names: Set<string> | null = null;
  const named = (name: string) => {
    names ??= new Set(
      targets.flatMap((screen) =>
        [...(treeOf(screen)?.nodes.values() ?? [])].flatMap((node) => {
          const own = node.attributes.get("name")?.trim();
          return own ? [own] : [];
        }),
      ),
    );
    return names.has(name);
  };
  const waysOf = (
    screen: string,
    keep: (tree: ScreenTree, node: NodeId) => boolean,
  ): ReadonlyArray<PressWay> => {
    const tree = treeOf(screen);
    if (!tree) return [];
    return pressesOf(tree, targets).flatMap(({ node, press }): ReadonlyArray<PressWay> => {
      if (!keep(tree, node)) return [];
      const attributes = tree.nodes.get(node)!.attributes;
      const condition = conditionOf(attributes);
      const when: PressWay["when"] =
        condition === null
          ? "always"
          : condition.name === FORM_CONDITION || named(condition.name)
            ? "if"
            : "gone";
      const otherwise =
        condition === null ? null : otherwiseOf(attributes, (way) => screenOf(way, targets));
      const start = startOf(attributes);
      const page = node === tree.body;
      return [
        ...(isWay(press)
          ? [{ screen, node, kind: press.kind, target: press.screen, when, start, page }]
          : []),
        ...(otherwise?.kind === "go" || otherwise?.kind === "open"
          ? [
              {
                screen,
                node,
                kind: "otherwise" as const,
                target: otherwise.screen,
                when,
                start,
                page,
              },
            ]
          : []),
      ];
    });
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
