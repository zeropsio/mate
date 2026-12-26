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

// witness: apps/web/src/components/zerops/designs/designSession.ts | said !== null && onAPage(said) ? said : (pageNamedBy(hand, pages) ?? null); → said !== null && onAPage(said) ? said : null;
it("PPL-NAMEDPAGE: A subagent started for one page that stands (Draw Lumi Rooms page) stands on that page from its start, before its first write, and one whose words name no page, or several, waits beside the design; Room and Rooms are two pages; the Mate waiting for its subagents waits nowhere; breaks: every helper's pointer stands in one stack under the first page until its write lands", () => {
  const files = new Map(
    [
      { file: "design.json", text: "{}" },
      { file: "home.html", text: page("Home") },
      { file: "rooms.html", text: page("Rooms") },
      { file: "room.html", text: page("Room") },
    ].map((file) => [file.file, { ...file, revision: "r0" }]),
  );
  const hands: ReadonlyArray<DesignHand> = [
    hand("juno", { by: "mate", of: null, waiting: true }),
    hand("home", { words: "Draw Lumi Home page" }),
    hand("rooms", { words: "Draw Lumi Rooms page" }),
    hand("room", { words: "Draw Lumi Room page" }),
    hand("photos", { words: "Find photos of glass domes" }),
    hand("both", { words: "Compare Home and Rooms" }),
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
  const { hands: placed, waitingHands } = store.getState();
  expect(placed.map(({ id, screen }) => [id, screen])).toEqual([
    ["home", "home.html"],
    ["rooms", "rooms.html"],
    ["room", "room.html"],
  ]);
  expect(waitingHands.map(({ id }) => id)).toEqual(["photos", "both"]);
});
