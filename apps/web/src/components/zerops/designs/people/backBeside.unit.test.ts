import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { readManifest } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const PAGE = "aw1.html";
const page = (title: string, ...lines: ReadonlyArray<string>) =>
  `<title>${title}</title>\n<body>\n${lines.map((line) => `  <p>${line}</p>\n`).join("")}</body>\n`;
const ANAS = page("Menu", "Our menu");
const BENS = page("Menu", "Our menu", "Ben's line");
const AGENTS = page("Back", "Back again");
const MANIFEST = `{"rows":{"aw1.html":{"at":1,"n":0},"cart.html":{"at":1,"n":1}}}`;

const source = (aw1: DesignText): DesignSource => ({
  path: "app/design/lumi",
  state: "live",
  files: new Map([
    ["design.json", { file: "design.json", revision: "m0", text: MANIFEST }],
    [PAGE, aw1],
    ["cart.html", { file: "cart.html", revision: "c0", text: page("Cart") }],
  ]),
  assets: new Map(),
  mayEdit: true,
  order: { seat: "ben", clock: 0 },
  hands: [],
  write: () => new Promise(() => {}),
  putAsset: () => Promise.reject(new Error("no pictures here")),
});

/** Ben's canvas, where Ana's page stood with his line and now `standing` stands under its name. */
const pressed = (standing: (told: ReturnType<typeof mateNamedFiles>) => DesignText) => {
  const told = mateNamedFiles();
  const store = createDesignSession(source(told(PAGE, BENS)));
  store.getState().sync(source(told(PAGE, BENS)));
  store.getState().sync(source(standing(told)));
  store.getState().offerBack({
    who: "Ana",
    what: "Menu",
    line: "Ana deleted Menu, which you had changed.",
    change: { file: PAGE, theirs: "", mine: BENS },
  });
  const [offer] = store.getState().offers;
  store.getState().answerOffer(offer!.id, true);
  return store;
};

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (theirs === "" && text !== null && !samePage(file, get().files.get(file)?.ids)) { → if (false) {
it("PPL-BACKBESIDE: Bringing back my page that another deleted, where a new page has been made under its name meanwhile, puts mine back whole beside it under a free name, next to it in the design's rows, the new page untouched, and one Undo takes mine away again; where the page standing there is still the same page, my work is joined into it as before; breaks: my heading and line are written into the agent's new page and even its title becomes mine", () => {
  // The agent's page: another make, none of its elements Ana's.
  const store = pressed(() => mateNamedFiles()(PAGE, AGENTS, "agent"));
  const files = store.getState().files;
  expect(files.get(PAGE)?.text).toBe(AGENTS);
  expect(files.get("aw1-2.html")?.text).toBe(BENS);
  const rows = readManifest(files.get("design.json")?.text ?? null).rows;
  expect(rows["aw1-2.html"]?.at).toBe(1);
  expect(rows["aw1-2.html"]!.n > 0 && rows["aw1-2.html"]!.n < 1).toBe(true);
  store.getState().undoChange();
  expect(store.getState().files.has("aw1-2.html")).toBe(false);
  expect(store.getState().files.get(PAGE)?.text).toBe(AGENTS);

  // Ana's own page back without Ben's line (her undo of the deletion): his line joins it.
  const same = pressed((told) => told(PAGE, ANAS));
  expect(same.getState().files.get(PAGE)?.text).toBe(BENS);
  expect(same.getState().files.has("aw1-2.html")).toBe(false);
});
