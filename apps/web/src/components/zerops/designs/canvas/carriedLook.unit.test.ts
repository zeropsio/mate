import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { carryLook } from "@t3tools/shared/design/carry";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";
import { incomingTaker } from "../io/bringIn";
import { landedLook, lookArrives, lookChanges, LOOK_TYPE } from "./carriedLook";

const HOME = "home.html";
const PAGE = '<title>Home</title>\n<body>\n  <main class="p-4"></main>\n</body>\n';
const SOURCE_THEME = `@import url("https://fonts.googleapis.com/css2?family=Anybody&display=swap");

@theme {
  --color-brand: oklch(0.5 0.195 6);
  --font-display: "Anybody", serif;
}

[data-theme="dark"] {
  --color-brand: oklch(0.7 0.15 6);
}
`;
const PIECE = '<section class="bg-brand font-display"><x-site-header></x-site-header></section>';

const design = (theme: string | null) => {
  const told = mateNamedFiles();
  const source: DesignSource = {
    path: "app/design/bench",
    state: "live",
    files: new Map([
      [HOME, told(HOME, PAGE)],
      ...(theme === null ? [] : [["theme.css", told("theme.css", theme)] as const]),
    ]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  return store;
};

// witness: apps/web/src/components/zerops/designs/canvas/carriedLook.ts |     ...(landed.theme === null →     ...(true
it("CNV-PASTELOOKUNDO: A piece pasted from another design with what it brought (a theme where the design had none, or only its import line; a component) is one step: one undo takes back the piece, the theme and the component, and leaves the design as it was; breaks: after ⌘V and one ⌘Z into an empty design its six colours and two faces stay, and undo says nothing is left", () => {
  const look = carryLook({
    markup: PIECE,
    theme: SOURCE_THEME,
    parts: new Map([
      ["parts/site-header.html", '<template><header class="text-brand">Kiln</header></template>'],
    ]),
    defaults: "",
    around: [],
    own: ["bg-brand", "font-display"],
  });
  for (const theme of [
    null,
    '@import url("https://fonts.googleapis.com/css2?family=Inter&display=swap");\n',
  ]) {
    const store = design(theme);
    const before = [...store.getState().files].map(([file, one]) => [file, one.text]);
    const landed = landedLook(store.getState(), look, null);
    const body = store.getState().tree(HOME)!.body;
    const made = store.getState().changeDesign({
      files: lookChanges(landed, theme),
      screen: {
        file: HOME,
        edits: [{ kind: "insert", parent: body, index: 0, html: landed.markup(PIECE) }],
      },
    });
    expect(made).not.toBeNull();
    expect(store.getState().files.get("theme.css")?.text).toContain("--color-brand");
    store.getState().undoChange();
    expect([...store.getState().files].map(([file, one]) => [file, one.text])).toEqual(before);
  }
});

// witness: apps/web/src/components/zerops/designs/io/bringIn.ts | ...(entry.own ? brought : [])]; → ...[]];
it("CNV-PASTELOOKANYWAY: A piece from another design pasted with nothing chosen (a page of its own) comes with its look as any paste does: into a design with no theme its theme comes, into one whose theme says other values under the same names they come under free names its markup then says, the design's own values stay; one undo leaves every file as before; breaks: change the tab, ⌘V, and the section comes with the design's system face, grey lines and black words", async () => {
  const look = JSON.stringify(
    carryLook({
      markup: PIECE,
      theme: SOURCE_THEME,
      parts: new Map([
        ["parts/site-header.html", '<template><header class="text-brand">Kiln</header></template>'],
      ]),
      defaults: "",
      around: [],
      own: ["bg-brand", "font-display"],
    }),
  );
  const other = "@theme {\n  --color-brand: oklch(0.6 0.2 250);\n}\n";
  for (const theme of [null, other]) {
    const store = design(theme);
    const before = [...store.getState().files].map(([file, one]) => [file, one.text]);
    const transfer = {
      files: [],
      words: { "text/html": PIECE, "text/plain": PIECE, [LOOK_TYPE]: look },
    };
    const taken = incomingTaker({})(store, {
      kind: "paste",
      transfer: lookArrives(store.getState(), transfer, null),
      place: null,
      at: { x: 0, y: 0 },
    });
    expect(taken).toBe(true);
    // Brought in its turn: the page stands once its change went in.
    await expect.poll(() => store.getState().files.size > before.length).toBe(true);
    const files = store.getState().files;
    const page = [...files.keys()].find(
      (file) => file !== HOME && file.endsWith(".html") && !file.startsWith("parts/"),
    );
    const brand = theme === null ? "bg-brand" : "bg-brand-2";
    expect(files.get(page ?? "")?.text).toContain(`class="${brand} font-display"`);
    expect(files.get("theme.css")?.text).toContain(
      theme === null
        ? "--color-brand: oklch(0.5 0.195 6);"
        : "--color-brand-2: oklch(0.5 0.195 6);",
    );
    if (theme !== null)
      expect(files.get("theme.css")?.text).toContain("--color-brand: oklch(0.6 0.2 250);");
    expect(files.has("parts/site-header.html")).toBe(true);
    store.getState().undoChange();
    expect([...store.getState().files].map(([file, one]) => [file, one.text])).toEqual(before);
  }
});
