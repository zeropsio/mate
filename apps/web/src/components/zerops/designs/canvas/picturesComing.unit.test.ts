import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";
import { picturesComing } from "./picturesComing";

const page = (pictures: ReadonlyArray<string>) =>
  `<title>Home</title>\n<body>\n${pictures.map((one) => `  <img src="${one}" alt="">\n`).join("")}</body>\n`;

// witness: apps/web/src/components/zerops/designs/canvas/picturesComing.ts |   if (was.length === now.length) →   if (was.length !== now.length)
it("CNV-PICTURECOMING: A page's change naming pictures the design does not hold yet says each is coming, and one that took the place of a picture held stands in by that one, also in a srcset or a css url; a picture added where none stood is coming with no stand-in; one held is nothing; breaks: a colleague's replaced photo is an empty box until its save comes", () => {
  const held = (file: string) => ["assets/old.png", "assets/side.png"].includes(file);
  const read = (before: string | null, after: string) => {
    const { coming, standIns } = picturesComing(before, after, held);
    return [coming, [...standIns]];
  };
  expect([
    read(page(["assets/old.png", "assets/side.png"]), page(["assets/new.png", "assets/side.png"])),
    read(
      `<img srcset="./assets/old.png 1x, assets/side.png 2x">`,
      `<img srcset="./assets/new.png 1x, assets/side.png 2x">`,
    ),
    read(
      `<style>.a { background: url('assets/old.png') }</style>`,
      `<style>.a { background: url('assets/new.png') }</style>`,
    ),
    read(page(["assets/side.png"]), page(["assets/side.png", "assets/added.png"])),
    read(page(["assets/side.png"]), page(["assets/old.png"])),
  ]).toEqual([
    [["assets/new.png"], [["assets/new.png", "assets/old.png"]]],
    [["assets/new.png"], [["assets/new.png", "assets/old.png"]]],
    [["assets/new.png"], [["assets/new.png", "assets/old.png"]]],
    [["assets/added.png"], []],
    [[], []],
  ]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | endComing(assetsNamed(now).filter((one) => !next.assets.has(one))); → endComing(assetsNamed(now).filter((one) => next.assets.has(one)));
it("CNV-STANDINENDS: A colleague's replaced picture stands in by the old one and is no missing file while its save is coming; it ends as its file comes, and at once where a save of its page came without it, the page then naming a file that did not load; breaks: a picture its save never brought stays drawn as the old one for good, with no word", () => {
  const asset = (file: string) =>
    [file, { url: `https://mate.test/${file}`, revision: file }] as const;
  const text = (file: string, pictures: ReadonlyArray<string>, revision: string, saved = false) =>
    [
      file,
      {
        file,
        text: page(pictures),
        revision,
        ...(saved ? { by: "project" as const } : {}),
        who: [{ kind: "person" as const, id: "ana", name: "Ana", mate: "juno" }],
      },
    ] as const;
  let files: DesignSource["files"] = new Map([
    text("home.html", ["assets/a.png", "assets/b.png"], "r0"),
    text("rooms.html", ["assets/d.png"], "r0"),
  ]);
  let assets: DesignSource["assets"] = new Map(
    ["assets/a.png", "assets/b.png", "assets/d.png"].map(asset),
  );
  const source = (): DesignSource => ({
    path: "app/design/lodge",
    state: "live",
    files,
    assets,
    mayEdit: true,
    order: { seat: "ben", clock: 0 },
    hands: [],
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  const standing = () => [...store.getState().standIns].map(([file, old]) => `${file}<-${old}`);
  // Ana replaces all three by live steps; their files come with her save.
  files = new Map([
    text("home.html", ["assets/a2.png", "assets/b2.png"], "r1"),
    text("rooms.html", ["assets/d2.png"], "r1"),
  ]);
  store.getState().sync(source());
  const coming = [standing(), [...store.getState().assetsComing].toSorted()];
  // a2's file comes; then her save of Home comes holding a2 and not b2; Rooms' save is not here yet.
  assets = new Map([...assets, asset("assets/a2.png")]);
  store.getState().sync(source());
  const came = standing();
  files = new Map([...files, text("home.html", ["assets/a2.png", "assets/b2.png"], "r2", true)]);
  store.getState().sync(source());
  const savedWithout = [standing(), [...store.getState().assetsComing]];
  expect([coming, came, savedWithout]).toEqual([
    [
      ["assets/a2.png<-assets/a.png", "assets/b2.png<-assets/b.png", "assets/d2.png<-assets/d.png"],
      ["assets/a2.png", "assets/b2.png", "assets/d2.png"],
    ],
    ["assets/b2.png<-assets/b.png", "assets/d2.png<-assets/d.png"],
    [["assets/d2.png<-assets/d.png"], ["assets/d2.png"]],
  ]);
});
