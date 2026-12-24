import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const page = (name: string) => `<title>${name}</title>\n<body>\n  <p>${name}</p>\n</body>\n`;

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (first.length === 0 || again) return new Map(); → return new Map();
it("CNV-MEASURED-STAYS: A page that measures its height for the first time once the canvas stands (after a reload) moves no page in view: the page under it stays where it is shown until the person moves the view, then takes its place; breaks: pages slide down under the person's eyes a second after a reload", () => {
  const files = new Map(
    [
      {
        file: "design.json",
        text: `{"rows":{"home.html":{"at":1,"n":0},"news.html":{"at":2,"n":0}}}`,
      },
      { file: "home.html", text: page("Home") },
      { file: "news.html", text: page("News") },
    ].map((file) => [file.file, { ...file, revision: "r0" }]),
  );
  const source: DesignSource = {
    path: "app/design/shop",
    state: "live",
    files,
    assets: new Map(),
    mayEdit: true,
    hands: [],
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const state = () => store.getState();
  state().setViewport({ width: 4000, height: 8000 });
  state().setView({ x: 100, y: 100, zoom: 0.5 });
  state().showCanvas(true);
  const news = state().places.get("news.html")!;
  const home = state().places.get("home.html")!;

  state().setHeights(new Map([["home.html", home.height + 2000]]));
  expect(state().places.get("news.html")).toEqual(news);

  state().panBy(10, 0);
  expect(state().places.get("news.html")!.y).toBeGreaterThan(news.y);
});
