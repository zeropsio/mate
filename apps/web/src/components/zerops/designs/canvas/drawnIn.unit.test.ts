import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignHand, DesignSource } from "../source";

const outline = (name: string) =>
  `<title>${name}</title>\n<body>\n  <section class="h-64"></section>\n</body>\n`;
const whole = (name: string) =>
  `<title>${name}</title>\n<body>\n  <h1>${name}</h1>\n  <p>Sleep under the sky.</p>\n</body>\n`;

const helper = (page: string): DesignHand => ({
  id: page.toLowerCase(),
  name: page,
  face: "coral",
  screen: null,
  looking: false,
  words: `Draw Lumi ${page} page`,
  by: "subagent",
  of: "Juno",
  copy: false,
  writing: false,
  waiting: false,
  conversation: "juno",
  alone: null,
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | !get().framed.includes(file) && → true &&
it("CNV-DRAWN-IN: A page a hand writes whole while it is only a picture opens its frame on what it showed, so the write is drawn in; a page whose frame stands takes the write as it comes, and once the frame opened, or the turn ended, a page opens as it stands; breaks: a helper's page goes from outline to finished in one frame, with no walk and no pointer", () => {
  let files = new Map(
    [
      { file: "design.json", text: "{}" },
      { file: "home.html", text: outline("Home") },
      { file: "rooms.html", text: outline("Rooms") },
    ].map((file) => [file.file, { ...file, revision: "r0" }]),
  );
  let hands: ReadonlyArray<DesignHand> = [helper("Home"), helper("Rooms")];
  const source = (): DesignSource => ({
    path: "app/design/lumi",
    state: "live",
    files,
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands,
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const write = (file: string, text: string, revision: string) => {
    files = new Map(files).set(file, { file, text, revision });
    store.getState().sync(source());
  };
  const store = createDesignSession(source());
  store.getState().sync(source());
  // Rooms stands live in its frame; Home is a picture.
  store.getState().setLive(["rooms.html"]);

  write("home.html", whole("Home"), "r1");
  write("rooms.html", whole("Rooms"), "r1");
  expect(store.getState().drawnFrom("home.html")).toBe(outline("Home"));
  expect(store.getState().drawnFrom("rooms.html")).toBe(null);

  // A second write before its frame opened: the frame still opens on what the picture showed.
  write("home.html", `${whole("Home")}<footer></footer>\n`, "r2");
  expect(store.getState().drawnFrom("home.html")).toBe(outline("Home"));
  store.getState().openedOn("home.html");
  expect(store.getState().drawnFrom("home.html")).toBe(null);

  write("home.html", whole("Home"), "r3");
  hands = [];
  store.getState().sync(source());
  expect(store.getState().drawnFrom("home.html")).toBe(null);
});
