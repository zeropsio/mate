import { expect, it } from "vite-plus/test";

import {
  PLACE_WORDS,
  showsWorkNumber,
  WORK_PLACE_WORDS,
  WORK_PRESS_WORDS,
  type WorkStop,
} from "./phaseWords.ts";

// witness: packages/client-runtime/src/zerops/phaseWords.ts | first: "Not live yet", → first: "Production",
it("ZV510: The place words distinguish Stage at the live version from first production", () => {
  expect([
    WORK_PLACE_WORDS.ahead(3, "v2"),
    WORK_PLACE_WORDS.building,
    WORK_PLACE_WORDS.same("v2"),
    WORK_PLACE_WORDS.none,
    WORK_PLACE_WORDS.live("v2", "1 Dec, 19:44"),
    WORK_PLACE_WORDS.release("v2"),
    WORK_PLACE_WORDS.first,
    WORK_PRESS_WORDS.first,
  ]).toEqual([
    "3 merged since v2",
    "takes the merge",
    "runs v2, the same as production",
    "not added",
    "v2 · since 1 Dec, 19:44",
    "Production runs v2",
    "Not live yet",
    "Put it live…",
  ]);
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | dev: "Dev", → dev: "Draft",
it("ZV571: The place words name Dev, the Mates' own projects, apart from Draft, Preview, Stage and Production; breaks: the band holding each Mate's Draft and Preview reads as one of the places it holds or follows", () => {
  const places = ["dev", "draft", "preview", "stage", "production"] as const;
  expect(Object.keys(PLACE_WORDS).toSorted()).toEqual([...places].toSorted());
  expect(new Set(places.map((place) => PLACE_WORDS[place])).size).toBe(places.length);
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | export const showsWorkNumber = (phase: WorkStop | null): boolean => phase !== null && phase !== 0; → export const showsWorkNumber = (phase: WorkStop | null): boolean => phase !== null && phase !== 0 && phase !== 4;
it("ZV576: A change keeps its number from its first push through In review, Merged and Live, and a Backlog task or an ended one has none; breaks: a live change's row drops its #N, so the person loses which change went from Draft to production", () => {
  const stops: ReadonlyArray<WorkStop | null> = [0, 1, 2, 3, 4, null];
  expect(stops.map(showsWorkNumber)).toEqual([false, true, true, true, true, false]);
});
