import { expect, it } from "vite-plus/test";
import type { DesignPlace, DesignSummary } from "@t3tools/contracts";

import { designStanding, ownSaving, type OwnSaving } from "./designStanding.ts";

const saved = (place?: DesignPlace): Pick<DesignSummary, "saved"> => ({
  saved: { _tag: "saved", at: null, by: [], ...(place === undefined ? {} : { place }) },
});
const draft = (holds: boolean, newer: boolean) => ({
  number: 12,
  title: "Checkout page",
  holds,
  newer,
});

// witness: packages/client-runtime/src/zerops/designStanding.ts | if (holds && !newer) → if (holds)
it("ZV-DESIGNSTEP: A design offers the one press that takes it further: Merge while the merged code holds none or an older one, Add to its Draft while that was handed over without the newest drawing, Move while only this Mate has it, Bring it in while the merged code holds a newer one, and none while its Draft takes it along, HQ is merging it, or the person may only look; breaks: a person merges a design its Draft carries, or finds no way to add to a Draft what they drew after its review began", () => {
  const cases: ReadonlyArray<readonly [Pick<DesignSummary, "saved" | "movable">, string | null]> = [
    [{ movable: true }, "move"],
    [{ saved: { _tag: "saving" } }, null],
    [{ saved: { _tag: "waiting", why: "no-answer" } }, null],
    [saved(), null],
    [saved({ main: "none" }), null],
    [saved({ main: "new" }), "merge"],
    [saved({ main: "ahead" }), "merge"],
    [saved({ main: "same" }), null],
    [saved({ main: "behind" }), "bring-in"],
    [saved({ main: "apart" }), "bring-in"],
    [saved({ main: "ahead", landing: 14 }), null],
    [saved({ main: "new", draft: draft(true, false) }), null],
    [saved({ main: "apart", draft: draft(true, false) }), "bring-in"],
    [saved({ main: "new", draft: draft(true, true) }), "add-to-draft"],
    [saved({ main: "ahead", draft: draft(false, true) }), "add-to-draft"],
  ];
  for (const [design, does] of cases) {
    expect(designStanding(design, "Opal", true)?.step?.does ?? null, JSON.stringify(design)).toBe(
      does,
    );
    expect(designStanding(design, "Opal", false)?.step ?? null).toBeNull();
  }
});

// witness: packages/client-runtime/src/zerops/designStanding.ts | if (moment?.writing === true && mayDraw) return { ...at("Saving"), moving: true }; → void moment;
it("ZV-DESIGNWRITING: While what the person drew is on its way to the Mate, the design says Saving, whatever the Mate said last, and offers no press that rests on a save; one who only looks reads what the Mate says; breaks: Ana draws on a slow link and the sign says saved, Merge pressable, for twenty seconds", () => {
  const stood = {
    saved: {
      _tag: "saved" as const,
      at: "2026-12-24T20:00:00.000Z",
      by: [],
      place: { main: "new" as const },
    },
  };
  const moment = { now: Date.parse("2026-12-24T20:01:00.000Z"), drawing: null };
  expect(
    [
      designStanding(stood, "Juno", true, { ...moment, writing: true }),
      designStanding(stood, "Juno", false, { ...moment, writing: true }),
    ].map((one) => [one?.word, one?.step?.label ?? null]),
  ).toEqual([
    ["Saving", null],
    ["Not merged yet", null],
  ]);
});

// witness: packages/client-runtime/src/zerops/designStanding.ts | if (saved?._tag !== "saved" || at !== held.at) return null; → if (saved?._tag === "saved" && at !== held.at) return null;
it("ZV-OWNSAVING: What a person drew is said as saving from their write until the Mate says it saves or saved anew, or says nothing for the client's bound; never saved between the answer and the Mate's word; breaks: Ana draws a box and takes it back at once, the Mate saves nothing, and her sign says Saving, Merge gone, for twenty seconds", () => {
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
