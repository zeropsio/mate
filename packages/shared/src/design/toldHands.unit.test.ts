import { expect, it } from "vite-plus/test";

import {
  handsToTell,
  readToldHands,
  TOLD_HANDS_BYTES,
  TOLD_HANDS_MOST,
  type HandToTell,
} from "./toldHands.ts";

const hand = (id: string, moved: number, over: Partial<HandToTell["hand"]> = {}): HandToTell => ({
  moved,
  hand: {
    id,
    screen: "home.html",
    looking: false,
    writing: false,
    waiting: false,
    copy: false,
    helper: true,
    crewmate: null,
    ...over,
  },
});

// witness: packages/shared/src/design/toldHands.ts | const kept = ranked.slice(0, TOLD_HANDS_MOST); → const kept = ranked.slice(0);
it("DSG-HANDSTOLD: A Mate tells at most 16 hands of a design in at most 4,096 bytes: past that those writing now stay, then those told last time, then those that moved last, in the order they came, with a crewmate's name cut to its bound; breaks: a Mate with a big crew is cut off from HQ by its own hands, or the hands other canvases see change every moment while nothing does", () => {
  const seventeen = Array.from({ length: 17 }, (_, at) =>
    hand(`h${String(at).padStart(2, "0")}`, at, at === 0 ? { writing: true } : {}),
  );
  const told = handsToTell(seventeen, new Set());
  expect(told).toHaveLength(TOLD_HANDS_MOST);
  // The oldest that does not write is the one left out.
  expect(told.map((one) => one.id)).not.toContain("h01");
  expect(told[0]!.id).toBe("h00");
  // Told before, it stays while a newer one waits outside.
  const before = new Set(told.map((one) => one.id).filter((id) => id !== "h16")).add("h01");
  const again = handsToTell(seventeen, before);
  expect(again.map((one) => one.id)).toContain("h01");
  expect(again.map((one) => one.id)).not.toContain("h16");
  // A long name is cut, and the set still fits HQ's bytes.
  const long = Array.from({ length: 16 }, (_, at) =>
    hand(`w${at}`, at, {
      crewmate: "Mira ".repeat(100),
      screen: `${"pages/".repeat(40)}home.html`,
    }),
  );
  const cut = handsToTell(long, new Set());
  expect(cut.every((one) => (one.crewmate?.length ?? 0) <= 80)).toBe(true);
  expect(new TextEncoder().encode(JSON.stringify(cut)).length).toBeLessThanOrEqual(
    TOLD_HANDS_BYTES,
  );
  expect(cut.length).toBeGreaterThan(0);
  // What another canvas reads of them is what was told.
  expect(readToldHands(JSON.parse(JSON.stringify(cut)))).toEqual(cut);
});
