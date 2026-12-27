import { expect, it } from "vite-plus/test";
import type { DesignPlace, DesignSummary } from "@t3tools/contracts";

import { designStanding } from "./designStanding.ts";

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

// witness: packages/client-runtime/src/zerops/designStanding.ts | if (moment?.writing === true && mayDraw) return saving(); → void moment;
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

// witness: packages/client-runtime/src/zerops/designStanding.ts | if (unread.length > 0) → if (false)
it("ZV-DESIGNUNREAD: A design whose Mate cannot read some of its files is not said as saved: it says which pages or pictures, by their shown names, in one plain line, and offers no merge; breaks: the sign says Saved while Home's changes reach nobody", () => {
  const stood = (unread: ReadonlyArray<string>) => ({
    saved: {
      _tag: "saved" as const,
      at: null,
      by: [],
      place: { main: "new" as const },
      ...(unread.length === 0 ? {} : { unread }),
    },
  });
  const moment = {
    now: 0,
    drawing: null,
    nameOf: (file: string) =>
      ({ "home.html": "Home", "plans.html": "Plans" } as Record<string, string>)[file] ?? file,
  };
  expect(
    [
      designStanding(stood(["home.html"]), "Juno", true, moment),
      designStanding(stood(["home.html", "plans.html"]), "Juno", true, moment),
      designStanding(stood(["assets/photo43-tala.png"]), "Juno", true, {
        ...moment,
        nameOf: undefined,
      }),
    ].map((one) => [one?.word, one?.line, one?.step?.label ?? null]),
  ).toEqual([
    ["Not saved yet", "Juno can't read Home, so its changes aren't saved.", null],
    ["Not saved yet", "Juno can't read Home and Plans, so their changes aren't saved.", null],
    ["Not saved yet", "Juno can't read photo43-tala, so its changes aren't saved.", null],
  ]);
  expect(designStanding(stood([]), "Juno", true, moment)?.word).toBe("Not merged yet");
});

// witness: packages/client-runtime/src/zerops/designStanding.ts | main: place.main === "same" ? "ahead" : place.main === "behind" ? "apart" : place.main, → main: place.main,
it("ZV-DRAWNON: Drawn on, a design says at once what will be true once that is saved: Newer than its Draft where the Draft held it, Newer than merged where the merged code did, and Merged one changed too where the merged code was newer; a word that stays true stays; breaks: Ana nudges a box on a design In Draft #12 and its sign goes on saying In Draft #12", () => {
  const cases: ReadonlyArray<readonly [DesignPlace, string]> = [
    [{ main: "new", draft: draft(true, false) }, "Newer than Draft #12"],
    [{ main: "new", draft: draft(true, true) }, "Newer than Draft #12"],
    [{ main: "new", draft: draft(false, false) }, "Not in Draft #12"],
    [{ main: "same" }, "Newer than merged"],
    [{ main: "behind" }, "Merged one changed too"],
    [{ main: "new" }, "Not merged yet"],
    [{ main: "ahead" }, "Newer than merged"],
  ];
  for (const [place, said] of cases) {
    const saved = { _tag: "saved" as const, at: null, by: [], place };
    const moment = { now: 0, drawing: null, drawnOn: true };
    expect(designStanding({ saved }, "Juno", true, moment)?.word, JSON.stringify(place)).toBe(said);
  }
});
