import { expect, it } from "vite-plus/test";

import { ownSaving, type OwnSaving } from "./ownSaving";

// witness: apps/web/src/components/zerops/designs/panel/ownSaving.ts | if (saved?._tag !== "saved" || at !== held.at) return null; → if (saved?._tag === "saved" && at !== held.at) return null;
it("DP-OWNSAVING: What a person drew is said as saving from their write until the Mate says it saves or saved anew, or says nothing for the client's bound; never saved between the answer and the Mate's word; breaks: Ana draws a box and takes it back at once, the Mate saves nothing, and her sign says Saving, Merge gone, for twenty seconds", () => {
  const at = (iso: string | null) => ({ _tag: "saved" as const, at: iso, by: [] });
  const saving = { _tag: "saving" as const };
  const T0 = "2026-12-24T20:00:00.000Z";
  const T1 = "2026-12-24T20:00:05.000Z";
  /** Presses through: each moment the canvas writes or not, and what the Mate says, on `path`. */
  const play = (
    moments: ReadonlyArray<{
      readonly writing: boolean;
      readonly saved: Parameters<typeof ownSaving>[1]["saved"];
      readonly now: number;
      readonly path?: string;
    }>,
  ) => {
    let held: OwnSaving | null = null;
    return moments.map((one) => {
      held = ownSaving(held, { path: one.path ?? "design/home", ...one });
      return held !== null;
    });
  };
  // A slow answer: saving all along, then the Mate's own saving, then saved anew.
  expect(
    play([
      { writing: true, saved: at(T0), now: 0 },
      { writing: true, saved: at(T0), now: 5_000 },
      { writing: false, saved: at(T0), now: 6_000 },
      { writing: false, saved: saving, now: 6_500 },
      { writing: false, saved: at(T1), now: 7_000 },
    ]),
  ).toEqual([true, true, true, false, false]);
  // Drawn and taken back: the Mate says saving, finds nothing, says saved at the same moment.
  expect(
    play([
      { writing: true, saved: at(T0), now: 0 },
      { writing: false, saved: at(T0), now: 100 },
      { writing: false, saved: saving, now: 300 },
      { writing: false, saved: at(T0), now: 600 },
    ]),
  ).toEqual([true, true, false, false]);
  // The Mate was saving an earlier step already when the answer came: its word carries it.
  expect(
    play([
      { writing: true, saved: saving, now: 0 },
      { writing: false, saved: saving, now: 100 },
      { writing: false, saved: at(T1), now: 2_000 },
    ]),
  ).toEqual([true, false, false]);
  // The Mate says nothing at all after the answer: held for the bound, then let go.
  expect(
    play([
      { writing: true, saved: at(T0), now: 0 },
      { writing: false, saved: at(T0), now: 100 },
      { writing: false, saved: at(T0), now: 20_099 },
      { writing: false, saved: at(T0), now: 20_101 },
    ]),
  ).toEqual([true, true, true, false]);
  // Another design opened meanwhile: nothing of this one's write is said there.
  expect(
    play([
      { writing: true, saved: at(T0), now: 0 },
      { writing: false, saved: at(T0), now: 100, path: "design/other" },
    ]),
  ).toEqual([true, false]);
});
