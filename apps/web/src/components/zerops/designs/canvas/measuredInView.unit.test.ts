import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const page = (name: string) => `<title>${name}</title>\n<body>\n  <p>${name}</p>\n</body>\n`;

const twoRows = (): DesignSource => ({
  path: "app/design/shop",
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
  hands: [],
  write: () => Promise.reject(new Error("nothing is written here")),
  putAsset: () => Promise.reject(new Error("no pictures here")),
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (!same) store.setState({ view }); → if (same) store.setState({ view });
it("CNV-KEPT-LOOK-HOLDS: A design opened at the look the person left holds that look while its room settles after the opening (bars and cards coming), until they move the view; breaks: after a reload the page they looked at stands half a bar lower", () => {
  const source = twoRows();
  const store = createDesignSession(source, {
    seen: { page: null, look: { s: "news.html", x: 100, y: 100, z: 0.5 } },
  });
  store.getState().sync(source);
  const state = () => store.getState();
  const middle = () => state().view.y + (state().places.get("news.html")!.y + 100) * 0.5;
  state().setViewport({ width: 2000, height: 1072 });
  state().openView();
  state().showCanvas(true);
  expect(middle()).toBeCloseTo(536);

  state().setViewport({ width: 2000, height: 1000 });
  expect(middle()).toBeCloseTo(500);

  state().panBy(0, 40);
  state().setViewport({ width: 2000, height: 900 });
  expect(middle()).toBeCloseTo(540);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | (screen) => state.heights.has(screen) && state.heights.get(screen) !== heights.get(screen), → (screen) => state.heights.get(screen) !== heights.get(screen),
it("CNV-MEASURED-STAYS: As the pages' heights come in (after a reload) every page takes its true place at once, and the view holds the page in its middle where it stands on the screen; breaks: pages slide under the person's eyes, or keep a guessed order, a second after a reload", () => {
  const source = twoRows();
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
