import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { readManifest } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";

import { createDesignSession, type BringBackOffer } from "../designSession";
import type { DesignSource } from "../source";

const PAGE = "aw1.html";
const page = (title: string, ...lines: ReadonlyArray<string>) =>
  `<title>${title}</title>\n<body>\n${lines.map((line) => `  <p>${line}</p>\n`).join("")}</body>\n`;
const ANAS = page("Menu", "Our menu");
const BENS = page("Menu", "Our menu", "Ben's line");
const AGENTS = page("Back", "Back again");
const MANIFEST = `{"rows":{"aw1.html":{"at":1,"n":0},"cart.html":{"at":1,"n":1}}}`;

const source = (aw1: DesignText | null): DesignSource => ({
  path: "app/design/lumi",
  state: "live",
  files: new Map([
    ["design.json", { file: "design.json", revision: "m0", text: MANIFEST }],
    ...(aw1 === null ? [] : [[PAGE, aw1] as const]),
    ["cart.html", { file: "cart.html", revision: "c0", text: page("Cart") }],
  ]),
  assets: new Map(),
  mayEdit: true,
  order: { seat: "ben", clock: 0 },
  hands: [],
  write: () => new Promise(() => {}),
  putAsset: () => Promise.reject(new Error("no pictures here")),
});

/** The offer of a page taken away whole, as the canvas makes it (`takenWords`, `ownWork`). */
const OFFER: Omit<BringBackOffer, "id"> = {
  who: "Ana",
  what: "Menu, which Ana deleted",
  line: "Ana deleted Menu, with what you changed in it.",
  press: "Bring it back",
  deleted: [],
  change: { file: PAGE, theirs: "", mine: BENS },
};

/** Ben's canvas, where Ana's page stood with his line: the files it is told in turn. */
const canvas = () => {
  const told = mateNamedFiles();
  const store = createDesignSession(source(told(PAGE, BENS)));
  store.getState().sync(source(told(PAGE, BENS)));
  return {
    store,
    gone: () => store.getState().sync(source(null)),
    /** The agent's page: another make, none of its elements Ana's. */
    agents: () => store.getState().sync(source(mateNamedFiles()(PAGE, AGENTS, "agent"))),
    /** Ana's own page again, without Ben's line: her deletion taken back. */
    anas: () => store.getState().sync(source(told(PAGE, ANAS))),
    offer: () => store.getState().offerBack(OFFER),
    press: () => store.getState().answerOffer(store.getState().offers[0]!.id, true),
  };
};

const beside = (store: ReturnType<typeof canvas>["store"]) => {
  const files = store.getState().files;
  const row = readManifest(files.get("design.json")?.text ?? null).rows["aw1-2.html"];
  return {
    standing: files.get(PAGE)?.text,
    back: files.get("aw1-2.html")?.text,
    next: row !== undefined && row.at === 1 && row.n > 0 && row.n < 1,
  };
};

// witness: apps/web/src/components/zerops/designs/designSession.ts | !sameMake(madeOf(offer), makeOf(get().files.get(file)?.made)) → false
it("PPL-BACKBESIDE: Bringing back my page that another deleted, where a new page has been made under its name, puts mine back whole beside it under a free name, next to it in the design's rows, the new page untouched, and one Undo takes mine away again: whether I was offered it before or after the new page came, and whether or not the page was seen gone between; breaks: my heading and line are written into the agent's new page and even its title becomes mine", () => {
  const after = canvas();
  after.gone();
  after.agents();
  after.offer();
  after.press();
  expect(beside(after.store)).toEqual({ standing: AGENTS, back: BENS, next: true });
  after.store.getState().undoChange();
  expect(beside(after.store)).toEqual({ standing: AGENTS, back: undefined, next: false });

  const replaced = canvas();
  replaced.agents();
  replaced.offer();
  replaced.press();
  expect(beside(replaced.store)).toEqual({ standing: AGENTS, back: BENS, next: true });

  const before = canvas();
  before.gone();
  before.offer();
  before.agents();
  before.press();
  expect(beside(before.store)).toEqual({ standing: AGENTS, back: BENS, next: true });
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |     if (change.theirs === "" && !sameMake(made, makeOf(file.made))) return true; →     if (false) return true;
it("PPL-BACKWAITS: The offer to bring back my page another deleted stays while a new page of another make stands under its name, and goes by itself once the page itself stands again (her deletion taken back); breaks: the offer goes without a word as the agent's new page comes, and my page is lost unseen", () => {
  const waits = canvas();
  waits.gone();
  waits.offer();
  waits.agents();
  expect(waits.store.getState().offers.map((offer) => offer.line)).toEqual([OFFER.line]);

  const back = canvas();
  back.gone();
  back.offer();
  back.anas();
  expect(back.store.getState().offers).toEqual([]);
});
