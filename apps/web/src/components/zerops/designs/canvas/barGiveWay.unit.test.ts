import { expect, it } from "vite-plus/test";

import {
  ALL_FOLDED,
  BAR_FOLDED,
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
 * what each step frees: the zoom's number, the standing's words, the faces to +n, the left bar's
 * pages behind its More, people and Mates to one face and +n.
 */
const FREES = [30, 70, 60, 120, 80];
const freeAt = (whole: number, level: number) =>
  whole + FREES.slice(0, level).reduce((sum, each) => sum + each, 0);

/** The bars as they settle: each step read again as it stands, as the canvas does. */
function settle(from: GiveWay, whole: number): GiveWay {
  let now = from;
  for (let read = 0; read < 12; read += 1) now = giveWayStep(now, freeAt(whole, now.level));
  return now;
}

// witness: apps/web/src/components/zerops/designs/canvas/barGiveWay.ts | if (free < BARS_APART + 1 && now.level < BARS_STACKED) → if (free < BARS_APART + 1 && now.level < BAR_FOLDED)
it("CNV-BARSAPART: With people and faces at work, Stop, Share, Play, the way back and the standing at once in the narrowest panel the corner bars give way until they stand apart, the zoom's number first, then the standing's words, then the faces fold to +n, then the left bar puts its pages behind its More, then people and Mates stand as one face and +n; widened, each comes back only with room for it; breaks: the standing's mark slips under the right bar's first face on a phone", () => {
  const phone = settle(NOTHING_GIVEN, -330);
  expect(phone.level).toBe(ALL_FOLDED);
  expect(freeAt(-330, phone.level)).toBeGreaterThanOrEqual(BARS_APART);
  const crowded = settle(NOTHING_GIVEN, -250);
  expect(crowded.level).toBe(BAR_FOLDED);
  expect(freeAt(-250, crowded.level)).toBeGreaterThanOrEqual(BARS_APART);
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
