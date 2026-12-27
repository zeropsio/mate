import { expect, it } from "vite-plus/test";

import { type Heard, sayOnce, type ToldLine, toldLinesAfter } from "./toldOnce";

/** What each teller's hearing comes to, in turn: `line`, `more`, `press` or `nothing`. */
const said = (hearings: ReadonlyArray<Heard & { readonly closed?: true }>) => {
  let told: ReadonlyArray<ToldLine> = [];
  return hearings.map(({ closed, ...heard }) => {
    // She closed the lines on screen before this one came.
    if (closed) told = told.map((one) => ({ ...one, away: true }));
    const say = sayOnce(told, heard);
    told = toldLinesAfter(
      told,
      heard,
      say,
      say.kind === "press" || (say.kind !== "nothing" && heard.press),
    );
    return say.kind === "more" || say.kind === "line"
      ? `${say.kind} ${say.things.join(",")}`
      : say.kind;
  });
};

const F = "home.html";
/** The agent's take, step 7 of the Mate's seat; the change that brought it, from 6 to 7. */
const mate = (at: number, things: ReadonlyArray<string>, clock = 7): Heard => ({
  file: F,
  step: { seat: "id-Juno", clock },
  things,
  press: false,
  at,
});
const canvas = (
  at: number,
  things: ReadonlyArray<string>,
  press: boolean,
  to = 7,
  from = 6,
): Heard => ({
  file: F,
  range: { from, to },
  things,
  press,
  at,
});
const s = 1000;

// witness: apps/web/src/components/zerops/designs/people/toldOnce.ts |       line.steps.some((key) => holds(range, clockOf(key))) || →       false ||
it("PPL-ONELINE: One write that took something of hers is one line, whoever tells it first, the Mate by the step that took it or her canvas by the change that brought that step: the second adds its Bring it back while the line stands, which it does until then for 20 s, or the things it alone names, to the same line while it stands and in a line of their own once it is gone; two writes are two lines; a word with no step is said as it comes; breaks: she reads that the agent changed her words twice for one write, or reads that her box went and finds no way back", () => {
  const rows: ReadonlyArray<
    readonly [string, ReadonlyArray<Heard & { readonly closed?: true }>, ReadonlyArray<string>]
  > = [
    [
      "box, Mate first, canvas 1 s later",
      [mate(0, ["k1"]), canvas(1 * s, ["k1"], true)],
      ["line k1", "press"],
    ],
    [
      "box, Mate first, canvas 5 s later",
      [mate(0, ["k1"]), canvas(5 * s, ["k1"], true)],
      ["line k1", "press"],
    ],
    [
      "box, Mate first, canvas 15 s later",
      [mate(0, ["k1"]), canvas(15 * s, ["k1"], true)],
      ["line k1", "press"],
    ],
    [
      "box, Mate first, canvas 25 s later: the line is gone",
      [mate(0, ["k1"]), canvas(25 * s, ["k1"], true)],
      ["line k1", "nothing"],
    ],
    [
      "box, canvas first, Mate 1 s later",
      [canvas(0, ["k1"], true), mate(1 * s, ["k1"])],
      ["line k1", "nothing"],
    ],
    [
      "words, Mate first, canvas 5 s later",
      [mate(0, ["h1"]), canvas(5 * s, ["h1"], false)],
      ["line h1", "nothing"],
    ],
    [
      "words, canvas first, Mate 5 s later",
      [canvas(0, ["h1"], false), mate(5 * s, ["h1"])],
      ["line h1", "nothing"],
    ],
    [
      "look, Mate first, canvas 15 s later",
      [mate(0, ["h1"]), canvas(15 * s, ["h1"], false)],
      ["line h1", "nothing"],
    ],
    [
      "look, Mate first, she closed the line, canvas 5 s later with the press",
      [mate(0, ["h1"]), { ...canvas(5 * s, ["h1"], true), closed: true }],
      ["line h1", "nothing"],
    ],
    [
      "two things of one write, the line standing",
      [mate(0, ["k1"]), canvas(1 * s, ["k1", "k2"], true)],
      ["line k1", "more k1,k2"],
    ],
    [
      "two things of one write, the line closed",
      [mate(0, ["k1"]), { ...canvas(5 * s, ["k1", "k2"], true), closed: true }],
      ["line k1", "line k2"],
    ],
    [
      "two writes in a row on one thing",
      [mate(0, ["h1"], 7), mate(1 * s, ["h1"], 9)],
      ["line h1", "line h1"],
    ],
    [
      "two writes in a row, each with its change",
      [
        mate(0, ["h1"], 7),
        canvas(1 * s, ["h1"], false, 7, 6),
        mate(2 * s, ["h1"], 9),
        canvas(3 * s, ["h1"], false, 9, 7),
      ],
      ["line h1", "nothing", "line h1", "nothing"],
    ],
    [
      "one change brings the take and a step after it",
      [canvas(0, ["h1"], false, 9, 6), mate(1 * s, ["h1"], 7)],
      ["line h1", "nothing"],
    ],
    [
      "a take by another seat, in the change",
      [
        canvas(0, ["k1"], true, 9, 6),
        { ...mate(1 * s, ["k1"], 8), step: { seat: "id-Jade", clock: 8 } },
      ],
      ["line k1", "nothing"],
    ],
    [
      "a word with no step",
      [
        { file: F, things: ["h1"], press: false, at: 0 },
        { file: F, things: ["h1"], press: false, at: 1 * s },
      ],
      ["line h1", "line h1"],
    ],
    [
      "another file",
      [mate(0, ["k1"]), { ...canvas(1 * s, ["k1"], true), file: "book.html" }],
      ["line k1", "line k1"],
    ],
  ];
  for (const [name, hearings, want] of rows) expect(said(hearings), name).toEqual(want);
});
