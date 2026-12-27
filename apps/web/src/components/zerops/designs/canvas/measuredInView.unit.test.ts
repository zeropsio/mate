import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const page = (name: string) => `<title>${name}</title>\n<body>\n  <p>${name}</p>\n</body>\n`;

// Each case its own design: what a page measured is kept by design and page for the app's life.
const twoRows = (path: string): DesignSource => ({
  path,
  state: "live",
  files: new Map(
    [
      {
        file: "design.json",
        text: `{"rows":{"home.html":{"at":1,"n":0},"news.html":{"at":2,"n":0}}}`,
      },
      { file: "home.html", text: page("Home") },
      { file: "news.html", text: page("News") },
    ].map((file) => [file.file, { ...file, revision: "r0" }]),
  ),
  assets: new Map(),
  mayEdit: true,
  order: { seat: "juno", clock: 0 },
  hands: [],
  write: () => Promise.reject(new Error("nothing is written here")),
  putAsset: () => Promise.reject(new Error("no pictures here")),
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (state.screens.length > 0) { → if (state.screens.length >= 0) {
it("CNV-KEPT-LOOK-HOLDS: A design opened again stands at the look the person left, in the app's own order of events: the canvas stands before the Mate's files come, its room is measured after its first aim, the pages and their heights come later; the look holds through all of it, until the person moves the view; breaks: after a reload the design opens at its fit, or the page they looked at stands half a bar lower", () => {
  const live = twoRows("app/design/kept");
  const source: DesignSource = { ...live, state: "reading", files: new Map() };
  const store = createDesignSession(source, {
    seen: { page: null, look: { s: "news.html", x: 100, y: 100, z: 1 } },
  });
  const state = () => store.getState();
  const looked = () => {
    const news = state().places.get("news.html")!;
    return {
      x: state().view.x + (news.x + 100) * state().view.zoom,
      y: state().view.y + (news.y + 100) * state().view.zoom,
      zoom: state().view.zoom,
    };
  };
  // The first aim is in the canvas's guessed size, with nothing read: then it stands.
  state().openView();
  state().showCanvas(true);
  state().setViewport({ width: 2000, height: 1072 });
  state().sync(live);
  expect(looked()).toEqual({ x: 1000, y: 536, zoom: 1 });

  // The bars come: the room is shorter; the heights come in.
  state().setViewport({ width: 2000, height: 1000 });
  const home = state().places.get("home.html")!;
  state().setHeights(
    new Map([
      ["home.html", home.height + 900],
      ["news.html", 1600],
    ]),
  );
  expect(looked()).toEqual({ x: 1000, y: 500, zoom: 1 });

  // The person's own move ends it.
  state().panBy(0, 40);
  state().setViewport({ width: 2000, height: 900 });
  expect(looked().y).toBeCloseTo(540);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | (screen) => state.heights.has(screen) && state.heights.get(screen) !== heights.get(screen), → (screen) => state.heights.get(screen) !== heights.get(screen),
it("CNV-MEASURED-STAYS: As the pages' heights come in (after a reload) every page takes its true place at once, and the view holds the page in its middle where it stands on the screen; breaks: pages slide under the person's eyes, or keep a guessed order, a second after a reload", () => {
  const source = twoRows("app/design/measured");
  const store = createDesignSession(source);
  store.getState().sync(source);
  const state = () => store.getState();
  const news = state().places.get("news.html")!;
  const home = state().places.get("home.html")!;
  // The view's middle on News, the second row, with Home's bottom in view above it.
  state().setViewport({ width: 2000, height: 1000 });
  state().setView({ x: 1000 - (news.x + 100) * 0.5, y: 500 - (news.y + 100) * 0.5, zoom: 0.5 });
  state().showCanvas(true);
  const onScreen = () => state().view.y + state().places.get("news.html")!.y * state().view.zoom;
  const before = onScreen();

  state().setHeights(new Map([["home.html", home.height + 2000]]));
  expect(state().places.get("news.html")!.y).toBeGreaterThan(news.y + 1000);
  expect(onScreen()).toBeCloseTo(before);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | const owner = pull === null ? {} : fitEnds(); → const owner = {};
it("CNV-PULLENDSFIT: Ben has the whole design fitted in view and Ana pulls a page of it by its name: his view stays where it is, also as the page first measures its height after she lets go; breaks: his view goes after the page, and the page seems to spring back to where she took it", () => {
  const source = twoRows("app/design/pulled");
  const store = createDesignSession(source);
  store.getState().sync(source);
  const state = () => store.getState();
  state().setViewport({ width: 2000, height: 1000 });
  state().showCanvas(true);
  state().fit();
  const fitted = state().view;
  state().pull("ana", { pages: ["home.html"], held: { x: 900, y: 400 } });
  state().setHeights(new Map([["home.html", 1800]]));
  expect(state().view).toEqual(fitted);
});
