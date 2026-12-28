/**
 * Whether an open field needs the page's words laid into it (`text-take`): not where its element's
 * words and their marks (a break, an inline element by its tag, a thing kept) stand in `now` as the
 * field was laid on them (`fieldWordsStand`: a colleague's change elsewhere, or of the element's
 * look or place), nor where the field already holds the words `now` has (`fieldHolds`: a
 * colleague's typing heard and shown in it before her saved step came). Then her caret, what she
 * chose and what she is composing stay as they are.
 */
import { runsOf } from "@t3tools/shared/design/edit";
import type { NodeId, ScreenTree, WordRun } from "@t3tools/shared/design/model";
import { followNodes, readScreen } from "@t3tools/shared/design/tree";

type Marked = string | { readonly br: true } | { readonly tag: string; readonly runs: Marked[] };

/** Words with their marks, an inline element by its tag (`tagOf`), a thing kept as one. */
const marked = (runs: ReadonlyArray<WordRun>, tagOf: (node: NodeId) => string): Marked[] =>
  runs.map((run) =>
    typeof run === "string"
      ? run.replace(/[ \t\n\f\r]+/gu, " ")
      : "break" in run
        ? { br: true }
        : run.kept === true
          ? { tag: ":kept", runs: [] }
          : { tag: tagOf(run.node), runs: marked(run.runs, tagOf) },
  );
const inPage = (text: string, tree: ScreenTree, node: NodeId) =>
  JSON.stringify(marked(runsOf(text, tree, node), (one) => tree.nodes.get(one)?.tag ?? ""));

export function fieldWordsStand(was: string, wasNode: NodeId, now: string, node: NodeId): boolean {
  const [before, after] = [readScreen(was), readScreen(now)];
  if (!before.nodes.has(wasNode) || !after.nodes.has(node)) return false;
  if (followNodes(before, after, [wasNode]).get(wasNode) !== node) return false;
  return inPage(was, before, wasNode) === inPage(now, after, node);
}

/**
 * Whether the field's words (`field`, its inline elements by their names in it, `tagOf` their
 * tags) are the words `now` has for its element, with the same marks.
 */
export function fieldHolds(
  field: ReadonlyArray<WordRun>,
  tagOf: (node: NodeId) => string,
  now: string,
  node: NodeId,
): boolean {
  const tree = readScreen(now);
  return tree.nodes.has(node) && JSON.stringify(marked(field, tagOf)) === inPage(now, tree, node);
}
