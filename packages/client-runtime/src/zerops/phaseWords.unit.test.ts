import { expect, it } from "vite-plus/test";

import {
  WORK_BATCH_WORDS,
  WORK_COUNT_WORDS,
  WORK_EMPTY_WORDS,
  WORK_GROUP_WORDS,
  WORK_PLACE_WORDS,
  WORK_PRESS_WORDS,
  workActivityWords,
  workStepWords,
  workWords,
} from "./phaseWords.ts";

const states = [
  [
    { state: "notStarted", actor: "you", queuePosition: 2 },
    "put by you",
    "Not started · 2 in line",
    "",
  ],
  [{ state: "making" }, undefined, "Making", "In the making"],
  [{ state: "making", ask: "accept" }, "ready", "Ready", "Ready"],
  [{ state: "making", ask: "answer" }, "asks you", "Asks you", "Asks you"],
  [
    { state: "making", ask: "asks-other", actor: "Robin" },
    "asks Robin",
    "Asks Robin",
    "Asks Robin",
  ],
  [
    { state: "checked", ask: "merge", actor: "you", askedOf: "you", at: "08:23" },
    "accepted by you",
    "Accepted by you 08:23",
    "Checked",
  ],
  [{ state: "checked", ask: "merge" }, "accepted", "Accepted", "Checked"],
  [
    { state: "checked", actor: "Dana", askedOf: "Robin", at: "2h" },
    "asked Robin to merge",
    "Asked Robin to merge · 2h",
    "Checked",
  ],
  [
    { state: "checked", ask: "merge-main" },
    "conflicts with main",
    "Conflicts with main",
    "Conflicts with main",
  ],
  [
    { state: "checked", ask: "merge-after-check" },
    "then it merges",
    "Checking · then it merges",
    "Checking",
  ],
  [
    { state: "merged", actor: "you", at: "08:14" },
    undefined,
    "Merged by you 08:14 · on Stage",
    "Merged",
  ],
  [{ state: "live", tag: "v2" }, undefined, "Live in v2", "Live · v2"],
  [
    { state: "from-a-newer-hq" },
    "Work status unavailable",
    "Work status unavailable",
    "Work status unavailable",
  ],
] as const;

// witness: packages/client-runtime/src/zerops/phaseWords.ts | ...(actor == null ? {} : { row: `put by ${actor}` }), → ...{},
it("ZV505: A row can leave out the phase already named by its head", () => {
  expect(states.map(([facts]) => workWords(facts).row)).toEqual(states.map(([, row]) => row));
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | bar: tag == null ? PHASE_WORDS.production : `Live in ${WORK_PLACE_WORDS.live(tag, at)}`, → bar: tag == null ? PHASE_WORDS.production : `Live in ${tag}`,
it("ZV506: A Work bar names the accepted actor or the live version and its recorded time", () => {
  expect(states.map(([facts]) => workWords(facts).bar)).toEqual(states.map(([, , bar]) => bar));
  const release = { state: "live", tag: "v2", at: "1 Dec, 19:44" };
  const bar = workWords(release).bar;
  expect(bar).toContain(release.tag);
  expect(bar).toContain(release.at);
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | const words = sentence(`asked ${askedOf} to merge`, PHASE_WORDS.preview); → const words = sentence(`asked ${askedOf} to merge`);
it("ZV507: The menu's Work wording can fit both an ask and a version", () => {
  expect(states.map(([facts]) => workWords(facts).menu)).toEqual(
    states.map(([, , , menu]) => menu),
  );
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | return tag === undefined ? "Putting work live" : `Putting ${tag} live`; → return "Putting work live";
it("ZV508: The Work activity words name the action and the target release", () => {
  expect(
    ["making", "preview", "merging", "stage", "release", "future"].map((kind) =>
      workActivityWords(kind, false, "v2"),
    ),
  ).toEqual([
    "Making",
    "Checking",
    "Merging",
    "Building Stage",
    "Putting v2 live",
    "Work status unavailable",
  ]);
  expect(workStepWords(2, 5)).toBe("step 2 of 5");
  expect(workStepWords(2, 5, true)).toBe("2 of 5");
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | return tag === undefined ? "Release did not go live" : `${tag} didn’t go live`; → return "Release did not go live";
it("ZV509: A Work failure names what failed, including the target release", () => {
  expect(
    ["check", "draft", "merge", "stage", "release", "future"].map((kind) =>
      workActivityWords(kind, true, "v2"),
    ),
  ).toEqual([
    "Check did not pass",
    "Draft could not be prepared",
    "Merge was refused",
    "Stage build did not pass",
    "v2 didn’t go live",
    "Work status unavailable",
  ]);
  expect([WORK_PRESS_WORDS.check, WORK_PRESS_WORDS.fix("Robin"), WORK_PRESS_WORDS.seeWhy]).toEqual([
    "Let it try again",
    "Ask Robin to fix it",
    "See why",
  ]);
});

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
    WORK_BATCH_WORDS.merge.press,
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
    "Merge all",
  ]);
});
