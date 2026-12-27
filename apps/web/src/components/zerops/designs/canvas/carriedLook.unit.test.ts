import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { carryLook } from "@t3tools/shared/design/carry";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";
import { landedLook, lookChanges } from "./carriedLook";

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
