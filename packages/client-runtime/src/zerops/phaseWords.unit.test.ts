import { expect, it } from "vite-plus/test";

import {
  WORK_COUNT_WORDS,
  WORK_EMPTY_WORDS,
  WORK_GROUP_WORDS,
  WORK_PLACE_WORDS,
  WORK_PRESS_WORDS,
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

// witness: packages/client-runtime/src/zerops/phaseWords.ts | total === 1 ? "waits for you" → false ? "waits for you"
it("ZV511: Work headings and counts name the reader's asks and the release boundary", () => {
  expect([
    WORK_GROUP_WORDS.waits,
    WORK_GROUP_WORDS.checking,
    WORK_GROUP_WORDS.making,
    WORK_GROUP_WORDS.others,
    WORK_GROUP_WORDS.queued,
    WORK_GROUP_WORDS.merged("v2"),
    WORK_GROUP_WORDS.live("v2"),
    WORK_EMPTY_WORDS.stage(null),
    WORK_EMPTY_WORDS.stage("v2"),
    WORK_COUNT_WORDS.waits(1),
    WORK_COUNT_WORDS.waits(2),
    WORK_COUNT_WORDS.menu(1, "Ready"),
  ]).toEqual([
    "Waits for you",
    "Checking",
    "In the making",
    "Waits for others",
    "Not started",
    "Merged since v2",
    "In v2",
    "Nothing merged yet",
    "Nothing merged since v2",
    "waits for you",
    "2 wait for you",
    "1 ready",
  ]);
});
