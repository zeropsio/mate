import { expect, it } from "vite-plus/test";

import { LAST_FEW, liveScreens, MOST_LIVE } from "./liveScreens";

const seen = (shares: Record<string, number>) => new Map(Object.entries(shares));

// witness: apps/web/src/components/zerops/designs/stage/liveScreens.ts | const room = () => live.length < inHand + MOST_LIVE; → const room = () => true;
it("STG-LIVE: Live are the pages in hand, always; then the one under a resting pointer, those large on screen and the last few still in sight, MOST_LIVE beside what is in hand; breaks: a design zoomed out over a thousand pages keeps every large one live", () => {
  // In hand first, whatever the room; then the resting pointer's page.
  expect(
    liveScreens({
      held: ["a", "b"],
      unpictured: [],
      coarse: [],
      resting: "c",
      seen: seen({}),
      before: [],
    }),
  ).toEqual(["a", "b", "c"]);
  // Large on screen, the largest first; a page under the share is a picture.
  expect(
    liveScreens({
      held: [],
      unpictured: [],
      coarse: [],
      resting: null,
      seen: seen({ s: 0.1, m: 0.3, l: 0.6 }),
      before: [],
    }),
  ).toEqual(["l", "m"]);
  // The last few that were live stay while in sight; out of sight they go.
  expect(
    liveScreens({
      held: [],
      unpictured: [],
      coarse: [],
      resting: null,
      seen: seen({ p: 0.01, q: 0.01, r: 0.01, s: 0.01 }),
      before: ["gone", "p", "q", "r", "s"],
    }),
  ).toEqual(["p", "q", "r", "s"].slice(0, LAST_FEW));
  // However many are large, at most MOST_LIVE beside what is in hand.
  const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`p${String(i)}`, 0.5]));
  const live = liveScreens({
    held: ["h"],
    unpictured: [],
    coarse: [],
    resting: null,
    seen: seen(many),
    before: [],
  });
  expect(live.length).toBe(1 + MOST_LIVE);
  expect(live[0]).toBe("h");
});

// witness: apps/web/src/components/zerops/designs/stage/liveScreens.ts | for (const screen of unpictured) if (room()) add(screen); → void unpictured;
it("STG-UNPICTURED: A page seen live that has no picture of itself keeps its frame while in sight, after what is in hand and before what is large, within MOST_LIVE; breaks: a page whose picture failed turns to a blank ground under the person's eyes", () => {
  const ask = {
    held: ["h"],
    unpictured: ["u"],
    coarse: [],
    resting: null,
    seen: seen({ u: 0.01, l: 0.6 }),
    before: [],
  };
  expect(liveScreens(ask)).toEqual(["h", "u", "l"]);
  // Past the limit, it goes to its ground and name.
  const full = Object.fromEntries(
    Array.from({ length: MOST_LIVE }, (_, i) => [`x${String(i)}`, 1]),
  );
  const many = liveScreens({ ...ask, unpictured: [...Object.keys(full), "u"], seen: seen(full) });
  expect(many).not.toContain("u");
});

// witness: apps/web/src/components/zerops/designs/stage/liveScreens.ts | for (const screen of coarse) if (room()) add(screen); → void coarse;
it("STG-COARSE: A page shown at more pixels than its picture holds, where no sharper one comes, is live after what is large, within MOST_LIVE; breaks: a design handed on reads soft at any size its folder's picture is smaller than", () => {
  const ask = {
    held: [],
    unpictured: [],
    coarse: ["c"],
    resting: null,
    seen: seen({ c: 0.08, l: 0.6 }),
    before: [],
  };
  expect(liveScreens(ask)).toEqual(["l", "c"]);
});
