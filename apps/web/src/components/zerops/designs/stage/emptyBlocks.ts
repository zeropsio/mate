/**
 * Whether a page stands now with a named block of its frame that holds nothing yet, while
 * somebody draws: its live frame draws such a block calm with its name (the frame's runtime), a
 * picture never does (a picture is of the page itself). Such a page keeps its frame, over its
 * picture, so the block is seen far out too. Pure over the session.
 */
import type { DesignSession } from "../designSession";

/** The blocks a frame's outline is made of, as the frame's runtime draws them. */
const BLOCKS = new Set(["section", "header", "footer", "main", "article", "aside", "nav", "form"]);

export function showsEmptyBlocks(
  state: Pick<DesignSession, "working" | "tree">,
  screen: string,
): boolean {
  if (!state.working) return false;
  const tree = state.tree(screen);
  if (tree === null) return false;
  for (const node of tree.nodes.values())
    if (
      BLOCKS.has(node.tag) &&
      node.children.length === 0 &&
      (node.text ?? "") === "" &&
      node.attributes.has("data-name")
    )
      return true;
  return false;
}
