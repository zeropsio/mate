import { expect, it } from "vite-plus/test";

import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import type { DesignSessionStore } from "../designSession";
import { textMark, textsSeen } from "./roomNames";

const HOME = "home.html";
const box = (left: number) => `<div class="absolute left-[${String(left)}px] top-6 size-10"></div>`;
const page = (...lefts: ReadonlyArray<number>) =>
  `<body class="relative">${lefts.map(box).join("")}</body>`;
const boxes = (text: string) =>
  [...readScreen(text).nodes.values()].filter((one) => one.tag === "div").map((one) => one.id);

// witness: apps/web/src/components/zerops/designs/people/roomNames.ts | { tree, ids: state.files.get(screen)?.ids }, → { tree, ids: undefined },
it("PPL-ROOMBYIDS: Ana types into a box Ben deletes, and he draws a new one where it stood: her letters are laid nowhere at his canvas, never in his new box; the box after it, which moved up, is still the one she names; breaks: for some seconds her letters stand in another box at his canvas and at a third person's", () => {
  const hers = page(10, 60, 110);
  const his = page(60, 110, 10);
  let files = new Map<string, DesignText>([
    [HOME, { file: HOME, revision: "r0", text: hers, ids: ["a", "b", "c"] }],
  ]);
  const store = {
    getState: () => ({ files, tree: (file: string) => readScreen(files.get(file)!.text) }),
  } as unknown as DesignSessionStore;
  const seen = textsSeen();
  seen.keep(files, null);
  const before = files;
  files = new Map([[HOME, { file: HOME, revision: "r1", text: his, ids: ["b", "c", "new"] }]]);
  seen.keep(files, before);
  const [deleted, after] = boxes(hers);
  expect(seen.now(store, HOME, textMark(hers), [deleted!])).toBeNull();
  expect(seen.now(store, HOME, textMark(hers), [after!])).toEqual([boxes(his)[0]]);
});
