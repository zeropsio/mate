import { FileTree } from "@pierre/trees";
import { expect, it } from "vite-plus/test";

import { replaceTreePaths } from "./files/fileTreePaths";

const LISTING = [
  "AGENTS.md",
  "appdev/",
  "appdev/package.json",
  "appdev/src/",
  "appdev/src/a.ts",
  "appdev/src/b.ts",
];

/** The Files panel's tree: its top folders open by default, a search hiding what does not match. */
function filesTree() {
  return new FileTree({
    paths: [],
    flattenEmptyDirectories: true,
    initialExpansion: 1,
    fileTreeSearchMode: "hide-non-matches",
  });
}

function isOpen(tree: FileTree, folder: string): boolean {
  const item = tree.getItem(folder);
  return item !== null && "isExpanded" in item && item.isExpanded();
}

// witness: apps/web/src/components/files/fileTreePaths.ts | const search = tree.isSearchOpen() ? tree.getSearchValue() : null; → const search = false ? tree.getSearchValue() : null;
it("RPB-SEARCHLISTING: A search typed before the workspace listing arrives stays open over it, and clearing it leaves the listing's open folders open; breaks: clearing the Files search collapses a top folder the tree showed open", () => {
  const tree = filesTree();
  replaceTreePaths(tree, [], []);
  tree.setSearch("a.ts");
  replaceTreePaths(tree, [], LISTING);
  expect(tree.isSearchOpen()).toBe(true);
  expect(tree.getSearchValue()).toBe("a.ts");
  tree.closeSearch();
  expect(isOpen(tree, "appdev/")).toBe(true);
});

// witness: apps/web/src/components/files/fileTreePaths.ts | tree.resetPaths(next, { initialExpandedPaths: open }); → tree.resetPaths(next, { initialExpandedPaths: [] });
it("RPB-LISTINGOPEN: A new workspace listing keeps open the folders the person opened, and closed the top folder they closed; breaks: every Files refresh folds the tree back to its first look", () => {
  const tree = filesTree();
  replaceTreePaths(tree, [], LISTING);
  const folder = tree.getItem("appdev/src/");
  if (folder === null || !("expand" in folder)) throw new Error("appdev/src/ is listed");
  folder.expand();
  const refreshed = LISTING.filter((path) => path !== "appdev/src/b.ts");
  replaceTreePaths(tree, LISTING, refreshed);
  expect(isOpen(tree, "appdev/src/")).toBe(true);

  const top = tree.getItem("appdev/");
  if (top === null || !("collapse" in top)) throw new Error("appdev/ is listed");
  top.collapse();
  replaceTreePaths(tree, refreshed, LISTING);
  expect(isOpen(tree, "appdev/")).toBe(false);
});
