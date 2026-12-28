/**
 * Whether the words of the element written in stand in `now` as the open field was laid on them in
 * `was`: the same element (followed, not made anew) holding the same words with the same marks
 * among them (a break, an inline element by its tag, a thing kept). Then nothing is laid into the
 * field: a colleague's change elsewhere on the page, or of the element's look or place, leaves her
 * caret, what she chose and what she is composing as they are.
 */
import { runsOf } from "@t3tools/shared/design/edit";
import type { NodeId, ScreenTree, WordRun } from "@t3tools/shared/design/model";
import { followNodes, readScreen } from "@t3tools/shared/design/tree";

type Marked = string | { readonly br: true } | { readonly tag: string; readonly runs: Marked[] };

const marked = (runs: ReadonlyArray<WordRun>, tree: ScreenTree): Marked[] =>
  runs.map((run) =>
    typeof run === "string"
      ? run
      : "break" in run
        ? { br: true }
        : {
            tag: `${tree.nodes.get(run.node)?.tag ?? ""}${run.kept === true ? ":kept" : ""}`,
            runs: marked(run.runs, tree),
          },
  );

export function fieldWordsStand(was: string, wasNode: NodeId, now: string, node: NodeId): boolean {
  const [before, after] = [readScreen(was), readScreen(now)];
  if (!before.nodes.has(wasNode) || !after.nodes.has(node)) return false;
  if (followNodes(before, after, [wasNode]).get(wasNode) !== node) return false;
  return (
    JSON.stringify(marked(runsOf(was, before, wasNode), before)) ===
    JSON.stringify(marked(runsOf(now, after, node), after))
  );
}
