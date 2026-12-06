import { expect, it } from "vite-plus/test";

import { waitingCards, type CardSide, type WaitSource } from "./waitingCards.ts";

const lark = { id: "lark" };
const pax = { id: "pax" };
const here = { id: "c-main", main: true } as const;

const wait = (
  key: string,
  who: { readonly id: string },
  since: string,
  conversations: ReadonlyArray<string> | null = ["c-main"],
): WaitSource<{ readonly id: string }> => ({
  key,
  who,
  title: key,
  need: "Accept",
  since: `2026-12-06T${since}:00Z`,
  conversations,
});

const tips = wait("tips", lark, "13:20");
const sort = wait("sort", lark, "15:00");
const wrap = wait("wrap", pax, "16:00");

const view = (
  waits: ReadonlyArray<WaitSource<{ readonly id: string }>>,
  sides: Readonly<Record<string, CardSide>>,
  conversation: { readonly id: string; readonly main: boolean } = here,
  order: ReadonlyArray<string> = waits.map((each) => each.key),
) => waitingCards({ conversation, waits, sides, order });

// witness: packages/client-runtime/src/zerops/work/waitingCards.ts |         : conversations.includes(conversation.id); →         : conversations.length > 0;
it("WSA112: The indicator counts each waiting card of the open conversation once, with one face per asker: a card is this conversation's where its Work row lists it, or before HQ sent the row where this is its Mate's main conversation; breaks: another conversation's card is counted here, or a wait counts twice", () => {
  const cases = [
    { waits: [tips, sort, wrap], conversation: here, keys: ["wrap", "sort", "tips"], faces: 2 },
    { waits: [tips, tips], conversation: here, keys: ["tips"], faces: 1 },
    {
      waits: [tips, wait("other", pax, "14:00", ["c-other"])],
      conversation: here,
      keys: ["tips"],
      faces: 1,
      order: ["tips"],
    },
    {
      waits: [wait("unread", pax, "14:00", null)],
      conversation: here,
      keys: ["unread"],
      faces: 1,
      order: [],
    },
    {
      waits: [tips, wait("unread", pax, "14:00", null)],
      conversation: { id: "c-main", main: false },
      keys: ["tips"],
      faces: 1,
      order: ["tips"],
    },
  ];
  for (const { waits, conversation, keys, faces, order } of cases) {
    const seen = view(waits, {}, conversation, order);
    expect(seen?.cards.map((card) => card.key)).toEqual(keys);
    expect(seen?.count).toBe(keys.length);
    expect(seen?.faces).toHaveLength(faces);
  }
  expect(view([wait("other", pax, "14:00", ["c-other"])], {}, here, [])).toBeNull();
});

// witness: packages/client-runtime/src/zerops/work/waitingCards.ts |       if (position.has(key)) return true; →       if (position.has(key)) return false;
it("WSA116: A card the open conversation draws is that conversation's wait, whatever its Work row lists; breaks: a Draft waiting in plain view goes uncounted because HQ names no conversation for it", () => {
  const drawn = wait("drawn", lark, "14:00", []);
  expect(view([drawn], {}, here, ["drawn"])?.cards.map((card) => card.key)).toEqual(["drawn"]);
  expect(view([drawn], {}, { id: "c-other", main: false }, ["drawn"])?.count).toBe(1);
  expect(view([drawn], {}, { id: "c-other", main: false }, [])).toBeNull();
});

// witness: packages/client-runtime/src/zerops/work/waitingCards.ts |       return conversations === null || conversations.length === 0 →       return conversations === null
it("WSA138: Work whose Work row names no conversation waits in its Mate's main conversation whether or not the turns holding its card are read; breaks: the indicator above the composer counts fewer than Needs you holds for the Mate while its earlier turns are not loaded", () => {
  const unnamed = wait("unnamed", lark, "12:00", []);
  expect(view([tips, unnamed], {}, here, ["tips"])?.cards.map((card) => card.key)).toEqual([
    "tips",
    "unnamed",
  ]);
  expect(view([unnamed], {}, { id: "c-other", main: false }, [])).toBeNull();
});

// witness: packages/client-runtime/src/zerops/work/waitingCards.ts |         right.at - left.at || right.since - left.since || left.key.localeCompare(right.key), →         left.at - right.at || left.since - right.since || left.key.localeCompare(right.key),
it("WSA114: The faces and the list run from the conversation's foot up, newest first: cards bottom to top, pieces inside a card from the last, and a card in turns not read yet after them all, the newest first; breaks: the oldest wait leads the list, the order follows when each began to wait, or a face stands out of its card's place", () => {
  const theo = { id: "theo" };
  const edda = { id: "edda" };
  const bolt = wait("bolt", theo, "16:30");
  const seed = wait("seed", edda, "12:00");
  const cases = [
    { order: ["bolt", "seed", "wrap"], keys: ["wrap", "seed", "bolt"] },
    { order: ["seed", "wrap"], keys: ["wrap", "seed", "bolt"] },
    { order: ["wrap"], keys: ["wrap", "bolt", "seed"] },
  ];
  for (const { order, keys } of cases) {
    const seen = view([wrap, seed, bolt], {}, here, order);
    expect(seen?.cards.map((card) => card.key)).toEqual(keys);
    expect(seen?.faces.map((face) => face.who.id)).toEqual(
      keys.map((key) => ({ bolt: "theo", seed: "edda", wrap: "pax" })[key]),
    );
  }
});

// witness: packages/client-runtime/src/zerops/work/waitingCards.ts | way: sideOf(away.key) === "below" ? "down" : "up" → way: sideOf(away.key) === "above" ? "down" : "up"
it("WSA113: The indicator points at the list's first waiting card out of view, up or down, and the attention dot stands on every face with a card out of view; breaks: it points at a card on screen, the arrow points away from the card, or a face on screen wears the dot", () => {
  const cases = [
    {
      sides: { tips: "above", sort: "below", wrap: "here" },
      next: { key: "sort", way: "down" },
      off: { lark: true, pax: false },
    },
    {
      sides: { tips: "above", sort: "here", wrap: "here" },
      next: { key: "tips", way: "up" },
      off: { lark: true, pax: false },
    },
    {
      sides: { tips: "here", sort: "here", wrap: "below" },
      next: { key: "wrap", way: "down" },
      off: { lark: false, pax: true },
    },
  ] as const;
  for (const { sides, next, off } of cases) {
    const seen = view([tips, sort, wrap], sides);
    expect(seen?.next).toEqual(next);
    expect(Object.fromEntries(seen?.faces.map((face) => [face.who.id, face.off]) ?? [])).toEqual(
      off,
    );
  }
});

// witness: packages/client-runtime/src/zerops/work/waitingCards.ts | (sides[key] ?? "above") → (sides[key] ?? "here")
it("WSA111: The indicator is quiet while every waiting card is in view, and a card never drawn counts as above the view; breaks: it lights while all is on screen, or stays quiet for a card in earlier turns", () => {
  expect(view([tips, wrap], { tips: "here", wrap: "here" })?.next).toBeNull();
  expect(view([tips, wrap], { wrap: "here" })?.next).toEqual({ key: "tips", way: "up" });
});

// witness: packages/client-runtime/src/zerops/work/waitingCards.ts |     marked: index === 0, →     marked: key === away?.key,
it("WSA115: The list marks its first row, the newest wait, as the one the person meets next, wherever its card stands; breaks: an older wait is marked, or no row is marked", () => {
  const cases = [
    { sides: { tips: "above", sort: "here", wrap: "here" }, marked: ["wrap"] },
    { sides: { tips: "here", sort: "below", wrap: "above" }, marked: ["wrap"] },
    { sides: { tips: "here", sort: "here", wrap: "here" }, marked: ["wrap"] },
  ] as const;
  for (const { sides, marked } of cases) {
    const seen = view([tips, sort, wrap], sides);
    expect(seen?.cards.filter((card) => card.marked).map((card) => card.key)).toEqual(marked);
  }
});

// witness: packages/client-runtime/src/zerops/work/waitingCards.ts | const sideOf = (key: string): CardSide => (cardless.has(key) ? "here" : (sides[key] ?? "above")); → const sideOf = (key: string): CardSide => sides[key] ?? "above";
it("WSA129: A wait with no card in the conversation, a failed release, counts with its asker's face but never lights the indicator nor becomes the card it goes to; breaks: the failed release lights the dot and points up at a card that is nowhere, or goes uncounted", () => {
  const failed = { ...wait("release:v0.4.2", lark, "16:38"), cardless: true as const };
  const alone = view([failed], {});
  expect(alone?.count).toBe(1);
  expect(alone?.faces).toEqual([{ who: lark, off: false }]);
  expect(alone?.next).toBeNull();
  expect(view([failed, wrap], { wrap: "below" })?.next).toEqual({ key: "wrap", way: "down" });
});
