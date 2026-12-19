import type { FileTree } from "@pierre/trees";

type ListedTree = Pick<
  FileTree,
  "closeSearch" | "getItem" | "getSearchValue" | "isSearchOpen" | "resetPaths" | "setSearch"
>;

/**
 * Gives the tree a new listing of the workspace (`next`, after `previous`) without moving the
 * person's place in it. A folder of the old listing stays open or closed as it was, where the
 * tree would otherwise rebuild with only its default folders open; a new folder takes the
 * default. An open search is closed first, which returns the folders to how they were before
 * it, and asked again over the new listing, so clearing it later returns to those folders and
 * not to a snapshot of a listing that is gone (a search typed while the first listing still
 * loads would otherwise close every folder).
 */
export function replaceTreePaths(
  tree: ListedTree,
  previous: readonly string[],
  next: readonly string[],
): void {
  const search = tree.isSearchOpen() ? tree.getSearchValue() : null;
  if (search !== null) tree.closeSearch();
  const open: string[] = [];
  const closed: string[] = [];
  for (const path of previous) {
    const item = path.endsWith("/") ? tree.getItem(path) : null;
    if (item === null || !("isExpanded" in item)) continue;
    (item.isExpanded() ? open : closed).push(path);
  }
  tree.resetPaths(next, { initialExpandedPaths: open });
  // The rebuilt tree opens its default folders again; one the person closed stays closed.
  for (const path of closed) {
    const item = tree.getItem(path);
    if (item !== null && "collapse" in item && item.isExpanded()) item.collapse();
  }
  if (search !== null) tree.setSearch(search);
}
