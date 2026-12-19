import type { FileTree } from "@pierre/trees";

type ListedTree = Pick<
  FileTree,
  | "closeSearch"
  | "focusPath"
  | "getFocusedPath"
  | "getItem"
  | "getSearchValue"
  | "isSearchOpen"
  | "resetPaths"
  | "setSearch"
>;

/** Folders the Files tree opens by itself, by depth: its top folders. */
export const FILES_TREE_OPEN_DEPTH = 1;

/** Every folder a listing holds, named or known only as the parent of what it lists. */
function foldersOf(paths: readonly string[]): Set<string> {
  const folders = new Set<string>();
  for (const path of paths) {
    let end = path.endsWith("/") ? path.length - 1 : path.lastIndexOf("/");
    while (end > 0) {
      const folder = path.slice(0, end + 1);
      if (folders.has(folder)) break;
      folders.add(folder);
      end = path.lastIndexOf("/", end - 1);
    }
  }
  return folders;
}

const depthOf = (folder: string): number => folder.split("/").length - 1;

/**
 * Gives the tree a new listing of the workspace (`next`, after `previous`) without moving the
 * person's place in it; a listing that says what the last one said changes nothing. A folder of
 * the old listing stays open or closed as it was, where the tree would otherwise rebuild with
 * only its default folders open; a new folder takes the default. An open search is closed first,
 * which returns the folders to how they were before it, and asked again over the new listing, so
 * clearing it later returns to those folders and not to a snapshot of a listing that is gone (a
 * search typed while the first listing still loads would otherwise close every folder). The row
 * the person had focused keeps the focus the search would move to its first match.
 */
export function replaceTreePaths(
  tree: ListedTree,
  previous: readonly string[],
  next: readonly string[],
): void {
  if (previous.length === next.length && previous.every((path, index) => path === next[index]))
    return;
  const focused = tree.getFocusedPath();
  const search = tree.isSearchOpen() ? tree.getSearchValue() : null;
  if (search !== null) tree.closeSearch();
  const open: string[] = [];
  const closedByDefault: string[] = [];
  for (const folder of foldersOf(previous)) {
    const item = tree.getItem(folder);
    if (item === null || !("isExpanded" in item)) continue;
    if (item.isExpanded()) open.push(folder);
    else if (depthOf(folder) <= FILES_TREE_OPEN_DEPTH) closedByDefault.push(folder);
  }
  tree.resetPaths(next, { initialExpandedPaths: open });
  // The rebuilt tree opens its default folders again; one the person closed stays closed.
  for (const folder of closedByDefault) {
    const item = tree.getItem(folder);
    if (item !== null && "collapse" in item && item.isExpanded()) item.collapse();
  }
  if (search === null) return;
  tree.setSearch(search);
  if (focused !== null && tree.getFocusedPath() !== focused && tree.getItem(focused) !== null)
    tree.focusPath(focused);
}
