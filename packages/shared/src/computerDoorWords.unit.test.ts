import { expect, it } from "vite-plus/test";

import { doorWhy } from "./computerDoorWords.ts";

const now = Date.parse("2026-12-30T15:00:00");
const place = { mate: "Ellis", now, clock: "24-hour" as const };
const two = (part: number) => String(part).padStart(2, "0");
/** A time of the host's own clock: the words are said on it. */
const iso = (day: number, hour: number, minute: number) =>
  `2026-12-${two(day)}T${two(hour)}:${two(minute)}:00`;
const visit = (day: number, hour: number, minute: number, length: number) => ({
  id: `c:1:${String(day)}`,
  address: null,
  began: iso(day, hour, minute),
  seen: iso(day, hour, minute + length),
});

// witness: packages/shared/src/computerDoorWords.ts |     ({ kind }) => kind === "mate_knocked", →     ({ kind }) => kind === "none",
it("SH-DOORWHY: A closed computer tells each kind of what came in plain words with its time; breaks: the person is asked to let the Mate back without knowing what happened", () => {
  const cases: ReadonlyArray<[Parameters<typeof doorWhy>[0], string]> = [
    [
      [{ kind: "mate_entered", at: iso(29, 3, 12), way: "ssh", visits: [visit(29, 3, 12, 4)] }],
      "Somebody connected to Ellis's server yesterday at 03:12, over SSH, for 4 minutes. We can't tell who, or what they changed.",
    ],
    [
      [
        { kind: "mate_entered", at: iso(28, 9, 0), way: "ssh", visits: [visit(28, 9, 0, 1)] },
        {
          kind: "mate_entered",
          at: iso(30, 14, 20),
          way: "zerops",
          visits: [visit(30, 14, 5, 1), visit(30, 14, 20, 1)],
        },
      ],
      "Somebody connected to Ellis's server 3 times, last at 14:20. We can't tell who, or what they changed.",
    ],
    [
      [{ kind: "mate_knocked", at: iso(30, 14, 20), way: "ssh", undecided: true }],
      "Somebody tried to connect to Ellis's server at 14:20, over SSH. We can't tell yet whether they got in.",
    ],
    [
      [
        {
          kind: "browser",
          at: iso(30, 14, 20),
          browser: { standing: "new", name: "Safari on iPhone" },
        },
      ],
      "A new browser, Safari on iPhone, gave Ellis work at 14:20.",
    ],
    [
      [{ kind: "mate_unwatched", at: iso(29, 3, 12), until: iso(29, 5, 40) }],
      "Nobody watched who came into Ellis's server yesterday from 03:12 to 05:40.",
    ],
    [
      [{ kind: "mate_unwatched", at: iso(20, 3, 12), until: iso(30, 5, 40) }],
      "Nobody watched who came into Ellis's server from Dec 20, 03:12 to 05:40.",
    ],
    [
      [{ kind: "a_newer_kind", at: iso(20, 3, 12) }],
      "Something changed at Ellis's server on Dec 20, 03:12.",
    ],
    [[], ""],
  ];
  for (const [reasons, words] of cases) expect(doorWhy(reasons, place)).toBe(words);
});

// witness: packages/shared/src/computerDoorWords.ts |     ...(rest === 0 ? [] : [`${countWords(rest, "more thing")} happened there.`]), →     ...[],
it("SH-DOORWHYMORE: Two kinds are told and the rest is counted, the entry first; breaks: a third reason disappears from the question", () => {
  expect(
    doorWhy(
      [
        { kind: "mate_deployed", at: iso(30, 9, 0) },
        { kind: "mate_deployed", at: iso(30, 9, 30) },
        {
          kind: "mate_variables_changed",
          at: iso(30, 9, 0),
          by: { kind: "person", userId: "jana" },
        },
        { kind: "mate_entered", at: iso(30, 14, 20) },
      ],
      { ...place, nameOf: () => "Jana" },
    ),
  ).toBe(
    "Somebody connected to Ellis's server at 14:20. We can't tell who, or what they changed. Jana changed variables of Ellis's server at 09:00. 2 more things happened there.",
  );
});
