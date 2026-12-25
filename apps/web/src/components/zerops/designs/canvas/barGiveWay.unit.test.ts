import { expect, it } from "vite-plus/test";

import {
  BARS_APART,
  FACES_FOLDED,
  giveWayStep,
  NEW_FOLDED,
  NOTHING_GIVEN,
  SIGN_FOLDED,
  ZOOM_BEHIND,
  type GiveWay,
} from "./barGiveWay";

/**
 * The bars of a narrow panel, as measured: how far apart they stand with nothing given way (here
 * the new pages' word lies 120 px over three faces at work, the Stop, Share and Play), and what
 * each step frees: the zoom's number, the standing's words, the faces to +n, the word to +4.
 */
const FREES = [30, 70, 20, 70];
const freeAt = (whole: number, level: number) =>
  whole + FREES.slice(0, level).reduce((sum, each) => sum + each, 0);

/** The bars as they settle: each step read again as it stands, as the canvas does. */
function settle(from: GiveWay, whole: number): GiveWay {
  let now = from;
  for (let read = 0; read < 12; read += 1) now = giveWayStep(now, freeAt(whole, now.level));
  return now;
}

// witness: apps/web/src/components/zerops/designs/canvas/barGiveWay.ts | if (free < BARS_APART + 1 && now.level < NEW_FOLDED) → if (free < BARS_APART + 1 && now.level < FACES_FOLDED)
it("CNV-BARSAPART: With many faces at work, the new pages' word, Stop, Share, Play and the standing at once in the narrowest panel the corner bars give way until they stand apart, the standing's words before the faces fold to +n and those before the word to its number; widened, each comes back only with room for it; breaks: +12 new pages lies over the faces and the Stop", () => {
  const narrow = settle(NOTHING_GIVEN, -120);
  expect(narrow.level).toBe(NEW_FOLDED);
  expect(freeAt(-120, narrow.level)).toBeGreaterThanOrEqual(BARS_APART);
  // A little less narrow: the faces fold, the word stays.
  expect(settle(NOTHING_GIVEN, -100).level).toBe(FACES_FOLDED);
  expect(settle(NOTHING_GIVEN, -40).level).toBe(SIGN_FOLDED);
  expect(settle(NOTHING_GIVEN, -10).level).toBe(ZOOM_BEHIND);
  // Widened by 40 px: the faces come back, the standing's words need more.
  const wider = settle(narrow, -80);
  expect(wider.level).toBe(SIGN_FOLDED);
  expect(freeAt(-80, wider.level)).toBeGreaterThanOrEqual(BARS_APART);
});
