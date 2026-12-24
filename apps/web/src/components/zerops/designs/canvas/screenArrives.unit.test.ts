import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignEdit, DesignSource } from "../source";

const page = (name: string) => `<title>${name}</title>\n<body>\n  <p>${name}</p>\n</body>\n`;

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (rowed !== null) { → if (false) {
it("CNV-NEW-ROWED: A screen a person makes with no place of its own (a page pasted from another design, a file brought in) stands from its first moment in a new row under the others, its row written with it in the same write, and the next one made right after stands beside it; breaks: it shows at the end of the last row and jumps under it, out of view, when its row arrives later", async () => {
  const sent: Array<ReadonlyArray<DesignEdit>> = [];
  let onSent = () => {};
  const firstSent = new Promise<void>((done) => {
    onSent = done;
  });
  const files = new Map(
    [
      { file: "design.json", text: `{"rows":{"home.html":{"at":1,"n":0}}}` },
      { file: "home.html", text: page("Home") },
    ].map((file) => [file.file, { ...file, revision: "r0" }]),
  );
  const source: DesignSource = {
    path: "app/design/shop",
    state: "live",
    files,
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: async (edits) => {
      sent.push(edits);
      onSent();
      return {
        kind: "written",
        files: edits.map((edit) => ({ file: edit.file, text: edit.text ?? "", revision: "r1" })),
        version: sent.length,
        took: edits.flatMap((edit) =>
          (edit.steps ?? []).map(({ seat, clock }) => ({ seat, clock })),
        ),
      };
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const at = (file: string) => store.getState().places.get(file)!;
  const home = at("home.html");

  store.getState().createFile("news.html", page("News"));
  const news = at("news.html");
  expect({ x: news.x, under: news.y >= home.y + home.height }).toEqual({ x: home.x, under: true });
  store.getState().createFile("jobs.html", page("Jobs"));
  expect(at("news.html")).toEqual(news);
  expect({ y: at("jobs.html").y, right: at("jobs.html").x > news.x }).toEqual({
    y: news.y,
    right: true,
  });

  await firstSent;
  expect(sent[0]!.map((edit) => edit.file).toSorted()).toEqual(["design.json", "news.html"]);
});
