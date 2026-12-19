import { FileTree } from "@pierre/trees";
import { expect, it } from "vite-plus/test";

import { FILES_TREE_OPEN_DEPTH, replaceTreePaths } from "./files/fileTreePaths";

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
    initialExpansion: FILES_TREE_OPEN_DEPTH,
    fileTreeSearchMode: "hide-non-matches",
  });
}

function isOpen(tree: FileTree, folder: string): boolean {
  const item = tree.getItem(folder);
  return item !== null && "isExpanded" in item && item.isExpanded();
}

function folder(tree: FileTree, path: string) {
  const item = tree.getItem(path);
  if (item === null || !("expand" in item)) throw new Error(`${path} is a listed folder`);
  return item;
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
it("RPB-LISTINGOPEN: A new workspace listing keeps open a folder the person opened; breaks: every Files refresh closes the folders the person was working in", () => {
  const tree = filesTree();
  replaceTreePaths(tree, [], LISTING);
  folder(tree, "appdev/src/").expand();
  replaceTreePaths(
    tree,
    LISTING,
    LISTING.filter((path) => path !== "appdev/src/b.ts"),
  );
  expect(isOpen(tree, "appdev/src/")).toBe(true);
});

// witness: apps/web/src/components/files/fileTreePaths.ts | else if (depthOf(folder) <= FILES_TREE_OPEN_DEPTH) closedByDefault.push(folder); → else if (depthOf(folder) < FILES_TREE_OPEN_DEPTH) closedByDefault.push(folder);
it("RPB-LISTINGCLOSED: A new workspace listing keeps closed a top folder the person closed, though the tree opens top folders by itself; breaks: every Files refresh reopens a folder the person put away", () => {
  const tree = filesTree();
  replaceTreePaths(tree, [], LISTING);
  folder(tree, "appdev/").collapse();
  replaceTreePaths(tree, LISTING, [...LISTING, "appdev/src/c.ts"]);
  expect(isOpen(tree, "appdev/")).toBe(false);
});

// witness: apps/web/src/components/files/fileTreePaths.ts | let end = path.endsWith("/") ? path.length - 1 : path.lastIndexOf("/"); → let end = path.endsWith("/") ? path.length - 1 : -1;
it("RPB-LISTINGPARENT: A folder a cut-short listing knows only as the parent of its files keeps its state too; breaks: a large repository's Files tree closes its deeper folders on every refresh", () => {
  const listing = ["notes/", "notes/deep/a.md", "notes/deep/b.md"];
  const tree = filesTree();
  replaceTreePaths(tree, [], listing);
  folder(tree, "notes/deep/").expand();
  replaceTreePaths(tree, listing, [...listing, "notes/deep/c.md"]);
  expect(isOpen(tree, "notes/deep/")).toBe(true);
});

// witness: apps/web/src/components/files/fileTreePaths.ts | tree.focusPath(focused); → tree.focusPath(previous[0] ?? focused);
it("RPB-LISTINGFOCUS: A new workspace listing under an open search keeps the row the person focused, not the search's first match; breaks: the Files tree jumps to the first match each time the listing is read again", () => {
  const tree = filesTree();
  replaceTreePaths(tree, [], LISTING);
  tree.setSearch(".ts");
  tree.focusPath("appdev/src/b.ts");
  replaceTreePaths(tree, LISTING, [...LISTING, "appdev/src/c.ts"]);
  expect(tree.getFocusedPath()).toBe("appdev/src/b.ts");
});
