import { expect, it } from "vite-plus/test";

import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import { photoPictureIn } from "./PhotoEdit";

/** A page of the canvas: its text and its elements' ids in their order. */
const page = (...elements: ReadonlyArray<readonly [string, string]>) => {
  const file: DesignText = {
    file: "home.html",
    revision: "",
    text: `<title>Home</title>\n<body>\n${elements.map(([, html]) => `  ${html}\n`).join("")}</body>\n`,
    ids: elements.map(([id]) => id),
  };
  return { files: new Map([[file.file, file]]), tree: () => readScreen(file.text) };
};
const HEAD = ["s:ann:3:0", "<h1>Birds</h1>"] as const;
const EGRET = ["s:ann:4:0", '<img src="assets/egret.jpg">'] as const;
const MIRAS = ["s:mira:9:0", "<p>Seen at dusk</p>"] as const;

// witness: apps/web/src/components/zerops/designs/pictures/PhotoEdit.tsx | const node = elementOfId(page, screen, element); → const node = (page.tree(screen)?.nodes.has("n2") ? "n2" : null) as NodeId | null;
it("PIC-DONEBYID: Ann's Done points the egret she opened at its new picture though Mira put a line above it while the editor was open: by its lasting id, never by the place it stood at; breaks: the new picture goes onto Mira's line, or Done says the picture is gone", () => {
  const opened = page(HEAD, EGRET);
  const shown = page(HEAD, MIRAS, EGRET);
  const at = (p: typeof opened, anyway: boolean) =>
    photoPictureIn(p, "home.html", EGRET[0], "assets/egret.jpg", anyway);
  expect(at(opened, false)).toBe("n2");
  expect(at(shown, false)).toBe("n3");
  expect(at(shown, true)).toBe("n3");
  // Gone from the page: nothing is pointed, even when Put mine is pressed.
  expect(at(page(HEAD, MIRAS), true)).toBeNull();
});
