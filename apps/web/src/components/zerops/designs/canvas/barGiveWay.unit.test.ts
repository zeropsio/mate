import { expect, it } from "vite-plus/test";

import {
  BARS_APART,
  FACES_FOLDED,
  giveWayStep,
  noticePlace,
  NOTHING_GIVEN,
  SIGN_FOLDED,
  ZOOM_BEHIND,
  type GiveWay,
} from "./barGiveWay";

/**
 * The bars of a narrow panel, as measured: how far apart they stand with nothing given way, and
 * what each step frees: the zoom's number, the standing's words, the faces to +n.
 */
const FREES = [30, 70, 60];
const freeAt = (whole: number, level: number) =>
  whole + FREES.slice(0, level).reduce((sum, each) => sum + each, 0);

/** The bars as they settle: each step read again as it stands, as the canvas does. */
function settle(from: GiveWay, whole: number): GiveWay {
  let now = from;
  for (let read = 0; read < 12; read += 1) now = giveWayStep(now, freeAt(whole, now.level));
  return now;
}

// witness: apps/web/src/components/zerops/designs/canvas/barGiveWay.ts | if (free < BARS_APART + 1 && now.level < FACES_FOLDED) → if (free < BARS_APART + 1 && now.level < SIGN_FOLDED)
it("CNV-BARSAPART: With many faces at work, Stop, Share, Play and the standing at once in the narrowest panel the corner bars give way until they stand apart, the zoom's number first, then the standing's words, then the faces fold to +n; widened, each comes back only with room for it; breaks: the bars lie over each other, the faces over the standing", () => {
  const narrow = settle(NOTHING_GIVEN, -150);
  expect(narrow.level).toBe(FACES_FOLDED);
  expect(freeAt(-150, narrow.level)).toBeGreaterThanOrEqual(BARS_APART);
  expect(settle(NOTHING_GIVEN, -40).level).toBe(SIGN_FOLDED);
  expect(settle(NOTHING_GIVEN, -10).level).toBe(ZOOM_BEHIND);
  // Widened by 70 px: the faces come back, the standing's words need more.
  const wider = settle(narrow, -80);
  expect(wider.level).toBe(SIGN_FOLDED);
  expect(freeAt(-80, wider.level)).toBeGreaterThanOrEqual(BARS_APART);
});

// witness: apps/web/src/components/zerops/designs/canvas/barGiveWay.ts | const need = input.width + 2 * BARS_APART + (input.was === "under" ? SLACK : 0); → const need = 2 * BARS_APART + (input.was === "under" ? SLACK : 0);
it("CNV-NOTICEROOM: The notice of new pages stands between the corner bars only where it fits there whole with room on both sides, else on its own under them, in its words; it comes back between them only with a little more room than it needs, so it never flickers at an edge; breaks: 2 new pages lies over the first faces of the right bar in a narrow panel", () => {
  const twoNew = 132;
  const cases: ReadonlyArray<readonly [number, "between" | "under" | null, "between" | "under"]> = [
    // free between the bars, where it stood, where it stands
    [400, null, "between"],
    [twoNew + 2 * BARS_APART, null, "between"],
    [twoNew + 2 * BARS_APART - 1, "between", "under"],
    [60, null, "under"],
    [twoNew + 2 * BARS_APART + 1, "under", "under"],
    [twoNew + 2 * BARS_APART + 8, "under", "between"],
  ];
  for (const [free, was, place] of cases)
    expect([free, was, noticePlace({ free, width: twoNew, was })]).toEqual([free, was, place]);
});
