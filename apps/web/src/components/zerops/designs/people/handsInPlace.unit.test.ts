import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import type { DesignHand, DesignSource } from "../source";

const page = (name: string) => `<title>${name}</title>\n<body>\n  <p>${name}</p>\n</body>\n`;

const hand = (id: string, patch: Partial<DesignHand>): DesignHand => ({
  id,
  name: id,
  face: "sky",
  screen: null,
  looking: false,
  words: null,
  by: "subagent",
  of: "Juno",
  copy: false,
  writing: false,
  waiting: false,
  conversation: "juno",
  alone: null,
  ...patch,
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |       return said !== null && onAPage(said) ? [{ ...hand, screen: said }] : []; →       return said !== null && onAPage(said) ? [{ ...hand, screen: said }] : standing[0] === undefined ? [] : [{ ...hand, screen: standing[0] }];
it("PPL-HANDSINPLACE: A hand stands on a page only where its own calls named that page; one whose task names a page it has not touched, one that only looks things up, the Mate waiting for its subagents and the theme's writer stand on none, at any zoom: they are at work with no place, faces in the corner bar alone; breaks: two helpers checking other products hang beside the pages, and zoomed in lie on the page's words", () => {
  const files = new Map(
    [
      { file: "design.json", text: "{}" },
      { file: "home.html", text: page("Home") },
      { file: "rooms.html", text: page("Rooms") },
    ].map((file) => [file.file, { ...file, revision: "r0" }]),
  );
  const hands: ReadonlyArray<DesignHand> = [
    hand("juno", { by: "mate", of: null, waiting: true }),
    hand("rooms", { words: "Draw Lumi Rooms page" }),
    hand("compare", { words: "Compare our Home with two other lodges", step: "web" }),
    hand("theme", { screen: "theme.css", writing: true, step: "edit" }),
    hand("home", { screen: "home.html", writing: true, step: "edit" }),
  ];
  const source: DesignSource = {
    path: "app/design/lumi",
    state: "live",
    files,
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands,
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const standing = () => {
    const { hands: placed, unplacedHands } = store.getState();
    return [placed.map(({ id, screen }) => [id, screen]), unplacedHands.map(({ id }) => id)];
  };
  const far = standing();
  store.getState().setView({ zoom: 2.5, x: -900, y: -600 });
  store.getState().sync(source);
  expect([far, standing()]).toEqual([
    [[["home", "home.html"]], ["juno", "rooms", "compare", "theme"]],
    [[["home", "home.html"]], ["juno", "rooms", "compare", "theme"]],
  ]);
});
