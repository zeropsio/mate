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

// witness: apps/web/src/components/zerops/designs/designSession.ts | next.hands.some((hand) => !hand.copy && hand.drew?.includes(file) === true) && → next.hands.length > 0 &&
it("CNV-FIRSTREAD: A page a running turn drew before the canvas first read its design is drawn in from its empty body all the same, once in a window, and a page that turn did not draw opens as it stands; breaks: an agent's new design opens on its finished page all at once, or every page of a design an agent works in redraws when its tab is opened", () => {
  const files = new Map(
    [
      { file: "home.html", text: whole("Home") },
      { file: "rooms.html", text: whole("Rooms") },
    ].map((file) => [file.file, { ...file, revision: `r-${file.file}` }]),
  );
  const juno: DesignHand = {
    ...helper("Home"),
    id: "juno",
    by: "mate",
    words: null,
    of: null,
    drew: ["home.html"],
  };
  const source: DesignSource = {
    path: "app/design/old-pier",
    state: "live",
    files,
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [juno],
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const opened = createDesignSession(source);
  opened.getState().sync(source);
  expect(opened.getState().drawnFrom("home.html")).toBe("<title>Home</title>\n<body></body>\n");
  expect(opened.getState().drawnFrom("rooms.html")).toBe(null);
  // Its tab opened again in the same window: the page stands as it is.
  const again = createDesignSession(source);
  again.getState().sync(source);
  expect(again.getState().drawnFrom("home.html")).toBe(null);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | const drawer = theirWriter ?? writer; → const drawer = writer;
it("CNV-THEIRNEW: A new page another Mate's agent writes, its hand told on that page, opens on its empty body and is drawn in by that hand; breaks: the second Mate's agent draws a page and the first Mate's people see it come finished in one frame", () => {
  let files: DesignSource["files"] = new Map([
    ["home.html", { file: "home.html", text: whole("Home"), revision: "r0" }],
  ]);
  const source = (): DesignSource => ({
    path: "app/design/harbour",
    state: "live",
    files,
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().hearMates([
    {
      mate: "p-ben",
      name: "Ben",
      face: "coral",
      hands: [
        {
          id: "ben",
          screen: "rooms.html",
          looking: false,
          writing: true,
          waiting: false,
          copy: false,
          helper: false,
          crewmate: null,
        },
      ],
    },
  ]);
  files = new Map(files).set("rooms.html", {
    file: "rooms.html",
    text: whole("Rooms"),
    revision: "r1",
    by: "project",
    who: [{ kind: "mate", id: "p-ben", name: "Ben" }],
  });
  store.getState().sync(source());
  expect(store.getState().drawnFrom("rooms.html")).toBe("<title>Rooms</title>\n<body></body>\n");
});

// witness: apps/web/src/components/zerops/designs/people/whoWrote.ts |   if (conversation === undefined) return whoWrote(hands, file); →   return whoWrote(hands, file);
it("CNV-HANDOFTEXT: Each page a told change brings is walked by the hand of the conversation its Mate names for it, two agents' pages in one change each by its own, whatever their calls named; a text whose Mate names none (a Mate from before) by the hand its calls point to, as before; breaks: Opal's script draws three cards and no pointer comes, or Ronan's piece is walked by Opal's pointer", () => {
  let files: DesignSource["files"] = new Map([
    ["home.html", { file: "home.html", text: whole("Home"), revision: "r0" }],
    ["rooms.html", { file: "rooms.html", text: whole("Rooms"), revision: "r0" }],
    ["about.html", { file: "about.html", text: whole("About"), revision: "r0" }],
  ]);
  const hand = (id: string, conversation: string, screen: string | null): DesignHand => ({
    ...helper("Home"),
    id,
    name: id,
    by: "mate",
    words: null,
    of: null,
    screen,
    conversation,
  });
  const hands = [hand("opal", "c-opal", null), hand("juno", "c-juno", "about.html")];
  const source = (): DesignSource => ({
    path: "app/design/lodge",
    state: "live",
    files,
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands,
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  files = new Map(files)
    .set("home.html", {
      file: "home.html",
      text: `${whole("Home")}<p>Card</p>\n`,
      revision: "r1",
      conversation: "c-opal",
    })
    .set("rooms.html", {
      file: "rooms.html",
      text: `${whole("Rooms")}<p>Sun</p>\n`,
      revision: "r1",
      conversation: "c-juno",
    })
    .set("about.html", {
      file: "about.html",
      text: `${whole("About")}<p>Map</p>\n`,
      revision: "r1",
    });
  store.getState().sync(source());
  expect(["home.html", "rooms.html", "about.html"].map(store.getState().writerOf)).toEqual([
    "opal",
    "juno",
    "juno",
  ]);
});
