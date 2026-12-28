import { expect, it } from "vite-plus/test";

import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const page = (...boxes: ReadonlyArray<string>) =>
  `<title>Home</title>\n<body>\n${boxes.map((box) => `  <div>${box}</div>\n`).join("")}</body>\n`;
const ana = { kind: "person" as const, id: "ana", name: "Ana", mate: "juno" };

/** What Ben's canvas at Mira is told taken, after he draws a box on `first` and `next` comes. */
const takenAfter = (first: DesignText, next: DesignText) => {
  const source = (home: DesignText): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: new Map([[HOME, home]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "mira", clock: 0 },
    hands: [],
    // His Mate has not answered yet: what comes, comes from the others.
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source(first));
  store.getState().sync(source(first));
  store.getState().setPerson("Ben", "ben");
  store.getState().edit(HOME, {
    kind: "insert",
    parent: readScreen(first.text).body,
    index: 0,
    html: "<div>Ben's box</div>",
  });
  store.getState().sync(source(next));
  return store
    .getState()
    .taken.map(({ file, met }) => ({ file, met: met.map(({ kind }) => kind) }));
};

// witness: apps/web/src/components/zerops/designs/designSession.ts |     made !== undefined && made === other; →     made !== undefined;
it("PPL-SAMEMAKE: Ben draws a box on a page that holds nothing yet, as Ana's box on it comes from her Mate, or on a page whose last box Ana then deletes: nothing is told taken from him; a page taken away and made anew under its name in the same read still is told gone; breaks: Ben reads that somebody deleted Home with his work, and its press would put an older page over the newer one", () => {
  // Its Mate tells which make each page is: the project's (`before`) or the step that made it.
  const empty = { file: HOME, revision: "r0", text: page(), ids: [], made: "before" as const };
  const anas = {
    file: HOME,
    revision: "r1",
    text: page("Ana1 box"),
    ids: ["s:juno.ana:3:0"],
    made: "before" as const,
    by: "project" as const,
    who: [ana],
  };
  expect(takenAfter(empty, anas)).toEqual([]);
  expect(
    takenAfter(
      {
        file: HOME,
        revision: "r0",
        text: page("Ana1 box"),
        ids: ["s:juno.ana:3:0"],
        made: "before",
      },
      {
        file: HOME,
        revision: "r1",
        text: page(),
        ids: [],
        made: "before",
        by: "project",
        who: [ana],
      },
    ),
  ).toEqual([]);
  expect(
    takenAfter(
      { file: HOME, revision: "r0", text: page("Menu"), ids: ["c:c1:0"], made: "before" },
      {
        file: HOME,
        revision: "r1",
        text: page("Agent's"),
        ids: ["s:juno.agent:4:0"],
        made: { seat: "juno.agent", clock: 4 },
      },
    ),
  ).toEqual([{ file: HOME, met: ["gone"] }]);
});
