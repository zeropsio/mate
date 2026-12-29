import { expect, it } from "vite-plus/test";

import type { DesignSource } from "../source";
import { clashWords, takenWords } from "./clashLines";
import { wentApart } from "./fileLine";

type Clash = NonNullable<DesignSource["clashes"]>["list"][number];

const ANA = { kind: "person", id: "ana", name: "Ana" } as const;
const BEN = { kind: "person", id: "ben", name: "Ben" } as const;
/** Ana here, at Juno; herself at Hearth. */
const ANA_AT_HEARTH = { ...ANA, mate: "hearth" } as const;
const MATES = { own: "juno", nameOf: (id: string) => (id === "hearth" ? "Hearth" : null) };
const clash = (
  kind: Clash["kind"],
  label: string,
  who: ReadonlyArray<Clash["who"][number]> = [BEN],
): Clash => ({
  file: "home.html",
  of: "look",
  label,
  tag: "div",
  kind,
  who,
  lost: [ANA],
});
/** What Ana is told of these clashes on Home. */
const told = (...clashes: ReadonlyArray<Clash>) => {
  const { mine, news } = clashWords(clashes, () => "Home", ANA.id, [], MATES);
  return [...mine.map(({ line }) => line), ...news];
};

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts | label === "" ? `something on ${place}` : `“${short(label)}”`; → `“${short(label)}”`;
it("PPL-CLASHWORDS: What happened to my change is said in one sentence by its kind, the thing by its name or, unnamed, by its page, and nobody named only where the Mate names nobody; breaks: an empty “” in a note, or a happening told in the words of another", () => {
  expect(
    (["both", "kept", "gone", "undone", "since", "unplaced"] as const).flatMap((kind) => [
      ...told(clash(kind, "Card")),
      ...told(clash(kind, "")),
    ]),
  ).toEqual([
    "Ben changed the look of “Card” on Home as you did, and theirs stands.",
    "Ben changed the look of Home's text as you did, and theirs stands.",
    "Ben changed “Card”, which you deleted, so it stands.",
    "Ben changed something on Home, which you deleted, so it stands.",
    "Ben deleted “Card”, which you changed.",
    "Ben deleted something on Home, which you changed.",
    "Ben took back “Card”, which you changed.",
    "Ben took back something on Home, which you changed.",
    "Not taken back: Ben changed “Card” after you.",
    "Not taken back: Ben changed something on Home after you.",
    "“Card” could not be put in place.",
    "Your change could not be put in place.",
  ]);
  expect([
    ...told(clash("gone", "Card"), clash("gone", "Hero")),
    ...told(clash("undone", "Card"), clash("undone", "Hero")),
    ...told(clash("gone", "Card"), clash("undone", "Hero"), clash("gone", "Logo")),
    ...told(clash("gone", "Card", [ANA_AT_HEARTH])),
    ...told(clash("undone", "Card", [ANA_AT_HEARTH])),
    ...told(clash("gone", "Card", [ANA_AT_HEARTH]), clash("gone", "Hero", [ANA_AT_HEARTH])),
    ...told(clash("undone", "Card", [ANA_AT_HEARTH]), clash("undone", "Hero", [ANA_AT_HEARTH])),
    ...told(clash("gone", "Card", [ANA_AT_HEARTH]), clash("undone", "Hero", [ANA_AT_HEARTH])),
    ...told(clash("gone", "Card", [])),
    ...told(clash("since", "Card", [])),
    // Herself through a Mate not named, or named nowhere: never as if here.
    ...told(clash("undone", "Card", [ANA])),
    ...told(clash("undone", "Card", [{ ...ANA, mate: "nowhere" }])),
    // Her own other tab at this same Mate: one person, and her own taking away is no loss.
    ...told(clash("gone", "Card", [{ ...ANA, mate: "juno" }])),
  ]).toEqual([
    "Ben deleted “Card” and “Hero”, which you changed.",
    "Ben took back “Card” and “Hero”, which you changed.",
    "Ben removed “Card”, “Hero” and “Logo”, which you changed.",
    "You deleted “Card” with Hearth, which you had changed here.",
    "You took back “Card” with Hearth, which you had changed here.",
    "You deleted “Card” and “Hero” with Hearth, which you had changed here.",
    "You took back “Card” and “Hero” with Hearth, which you had changed here.",
    "You removed “Card” and “Hero” with Hearth, which you had changed here.",
    "Someone deleted “Card”, which you changed.",
    "“Card” can't be taken back any more.",
    "You took back “Card” elsewhere, which you had changed here.",
    "You took back “Card” elsewhere, which you had changed here.",
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts |     (clash) => (clash.kind === "both" && clash.after !== true) || clash.kind === "kept", →     (clash) => clash.kind !== "unplaced" && clash.kind !== "since" && clash.after !== true,
it("PPL-GONEKEPT: A thing Ben deleted with my change in it and a thing I deleted that Ben changed are told apart, each once: gone says it is gone, kept says it stands; breaks: one is said in the other's words, or twice", () => {
  expect(told(clash("gone", "Card"))).toEqual(["Ben deleted “Card”, which you changed."]);
  expect(told(clash("kept", "Card"))).toEqual([
    "Ben changed “Card”, which you deleted, so it stands.",
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts |   if (gone) →   if (false)
it("PPL-NOTHINGBACK: An undo the Mate did not take back is said as what is true now: of a thing not there now, that there is nothing to take back and who deleted it, else who changed it after her; the two never in one line; breaks: Ana reads that her undo was refused for a box Ben deleted, and the box later comes back as she wished", () => {
  const gone = (label: string, who: ReadonlyArray<Clash["who"][number]> = [BEN]): Clash => ({
    ...clash("since", label, who),
    gone: true,
  });
  expect([
    ...told(gone("Card")),
    ...told(gone("")),
    ...told(gone("Card", [ANA])),
    ...told(gone("Card", [])),
    ...told(clash("since", "Card")),
    ...told(gone("Card"), clash("since", "Hero")),
  ]).toEqual([
    "Nothing to take back: Ben deleted “Card”.",
    "Nothing to take back: Ben deleted something on Home.",
    "Nothing to take back: you deleted “Card”.",
    "Nothing to take back: somebody deleted “Card”.",
    "Not taken back: Ben changed “Card” after you.",
    "Nothing to take back: Ben deleted “Card”.",
    "Not taken back: Ben changed “Hero” after you.",
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts |     line === undefined ? named(label, page) : `the words of ${page}'s ${kindOfTag(line)}`; →     named(label, page);
it("PPL-NOTBACKLINE: An undo of her look the Mate did not take back, Ben's typing beside it in the line keeping it, names the line's words, never her look's; his typing in her look names her look; breaks: Ana reads that Ben changed “By pi”, her bold, which he never touched", () => {
  expect([
    ...told({ ...clash("since", "By pi cture bent1"), of: "words", tag: "h1" }),
    ...told({ ...clash("since", "By pi bent1"), of: "all", tag: "strong" }),
  ]).toEqual([
    "Not taken back: Ben changed the words of Home's heading after you.",
    "Not taken back: Ben changed “By pi bent1” after you.",
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts |   const unsaved = clashes.filter((clash) => clash.kind === "unplaced" && clash.unsaved === true); →   const unsaved = clashes.filter((clash) => clash.kind === "nothing");
it("PPL-NOTSAVED: What a change of hers was on, made at a Mate that stopped before saving it, is said by its maker, never as something that could not be put in place, and that her change comes back if it does: one thing, several, its maker not known here; breaks: Ana reads that Ben's box could not be put in place, nobody named, and her change seems lost for good", () => {
  const lost = (label: string, who: ReadonlyArray<Clash["who"][number]> = [BEN]): Clash => ({
    ...clash("unplaced", label, who),
    unsaved: true,
  });
  expect([
    ...told(lost("Card")),
    ...told(lost("Card"), lost("Hero"), lost("Logo"), lost("Menu")),
    ...told(lost("Card", [])),
    ...told(lost("Card", []), lost("Hero", [])),
    ...told(lost("")),
  ]).toEqual([
    "Ben's “Card” was not saved: their Mate stopped. Your change comes back if it does.",
    "Ben's 4 things were not saved: their Mate stopped. Your changes come back if they do.",
    "“Card” was not saved: the Mate it was drawn at stopped. Your change comes back if it does.",
    "“Card” and “Hero” were not saved: the Mate they were drawn at stopped. Your changes come back if they do.",
    "Something of Ben's on Home was not saved: their Mate stopped. Your change comes back if it does.",
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts |   const anew = clashes.filter((clash) => clash.anew === true && clash.lost.some(self)); →   const anew = clashes.filter(() => false);
it("PPL-WROTEANEW: A page of hers a Mate's agent wrote anew without reading it is said once a page and Mate, by that Mate, hers in History, never as things deleted to bring back; breaks: Ana reads that Juno deleted her box and presses Bring it back into a page that is no longer hers, or her page is replaced without a word", () => {
  const JUNO = { kind: "mate", id: "juno", name: "Juno" } as const;
  const MIRA = { kind: "mate", id: "mira", name: "Mira" } as const;
  const anew = (who: Clash["who"][number], file = "home.html"): Clash => ({
    ...clash("gone", "", [who]),
    file,
    of: "all",
    anew: true,
  });
  expect([
    ...told(anew(JUNO)),
    ...told(anew(JUNO), anew(JUNO)),
    ...told(anew(JUNO), anew(MIRA)),
    ...told({ ...anew(JUNO), lost: [BEN] }),
    wentApart([anew(JUNO)], ANA.id).went.length,
  ]).toEqual([
    "Juno wrote Home anew. Yours is in History.",
    "Juno wrote Home anew. Yours is in History.",
    "Juno wrote Home anew. Yours is in History.",
    "Mira wrote Home anew. Yours is in History.",
    0,
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts | const things = thingsOf(here).length; → const things = here.length;
it('PPL-CLASHCOUNT: A thing whose two changes of mine both went is one thing in the note; things are named each, up to three, and only past three counted; breaks: one box I drew and recoloured is said as two things, or Ana reads "Fern deleted 2 things" and never which', () => {
  const fill = { ...clash("gone", "Card"), of: "look" as const };
  const made = { ...clash("gone", "Card"), of: "all" as const };
  expect(told(made, fill)).toEqual(["Ben deleted “Card”, which you changed."]);
  expect(told(made, fill, clash("gone", "Hero"), clash("gone", "Logo"))).toEqual([
    "Ben deleted “Card”, “Hero” and “Logo”, which you changed.",
  ]);
  expect(told(made, clash("gone", "Hero"), clash("gone", "Logo"), clash("gone", "Menu"))).toEqual([
    "Ben deleted 4 things you changed.",
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts |       const counted = things > NAMED || labels.length < things; →       const counted = things > NAMED;
it("PPL-THREEGONE: Three things of one name that went are three in the note, counted by what they are, never by their equal names; breaks: three boxes of hers called Rectangle go in one write and she reads that one Rectangle went", () => {
  const box = (id: string) => ({ ...clash("gone", "Rectangle"), id });
  expect(told(box("k1"), box("k2"), box("k3"))).toEqual(["Ben deleted 3 things you changed."]);
  // The same thing twice (two of her changes on it) stays one.
  expect(told(box("k1"), { ...box("k1"), of: "all" as const })).toEqual([
    "Ben deleted “Rectangle”, which you changed.",
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts | if (broughtBack.length > 0) { → if (false) {
it("PPL-TAKENWORDS: What another's change did to my own work is said as what is known of it: a thing deleted, a thing I deleted brought back, else only that they changed the page after me; never took back unless somebody did; breaks: a deletion or a bring back is told as taken back", () => {
  const said = (
    deleted: ReadonlyArray<string>,
    broughtBack: ReadonlyArray<string>,
    self: { readonly mate: string | null } | null = null,
  ) => {
    const { line, press } = takenWords(
      { file: "home.html", met: [], deleted, broughtBack },
      () => "Home",
      "Ben",
      self,
    )!;
    return [line, press ?? null];
  };
  expect([said(["k0"], []), said(["k0", "k1"], []), said([], ["Card"]), said([], [])]).toEqual([
    ["Ben deleted “k0”, which you changed.", "Bring it back"],
    ["Ben deleted 2 things you changed.", "Bring them back"],
    ["Ben brought back “Card”, which you deleted.", "Delete it"],
    ["Ben changed Home after you did.", null],
  ]);
  const mira = { mate: "Mira" };
  expect([
    said(["k0"], [], mira),
    said(["k0", "k1"], [], mira),
    said([], ["Card"], mira),
    said([], [], mira),
  ]).toEqual([
    ["You deleted “k0” with Mira, which you had changed here.", "Bring it back"],
    ["You deleted 2 things with Mira, which you had changed here.", "Bring them back"],
    ["You brought back “Card” with Mira, which you had deleted here.", "Delete it"],
    ["You changed Home with Mira after that.", null],
  ]);
  // Herself through a Mate whose name is not known: never as if it were here.
  expect(said(["k0"], [], { mate: null })).toEqual([
    "You deleted “k0” elsewhere, which you had changed here.",
    "Bring it back",
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts |     (clash) => (clash.kind === "both" && clash.after !== true) || clash.kind === "kept", →     (clash) => clash.kind === "both" || clash.kind === "kept",
it("PPL-AFTERWORDS: What of mine Ben set otherwise after my change is said once, as his after mine, by the thing's name, never as at once nor offered as overruled; breaks: Ana reads that Ben changed her box as she did, and is offered hers back by the Mate's word", () => {
  expect([
    told({ ...clash("both", "Card"), after: true }),
    told({ ...clash("both", "Card"), after: true }, { ...clash("both", "Hero"), after: true }),
  ]).toEqual([
    ["Ben changed the look of “Card” on Home after you did."],
    ["Ben changed the look of “Card” on Home and the look of “Hero” on Home after you did."],
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts |       if (me !== undefined && me.mate === mates.own) continue; →       if (me !== undefined && me.mate === mates.own) break;
it("PPL-HANDSAPART: Deletions told of one file in one moment are said by whose hand each was: Ben's of my words in k12 as his, mine at Hearth as mine there, mine at this Mate not at all, whichever comes first; breaks: Ben deletes k12 as I type in it, my other tab deletes a box in the same moment, and I am never told k12 went", () => {
  const mineHere = clash("gone", "Text block", [{ ...ANA, mate: "juno" }]);
  const mineThere = clash("gone", "h4", [ANA_AT_HEARTH]);
  const bens = clash("gone", "k12");
  expect([told(mineHere, bens, mineThere), told(bens, mineHere)]).toEqual([
    [
      "Ben deleted “k12”, which you changed.",
      "You deleted “h4” with Hearth, which you had changed here.",
    ],
    ["Ben deleted “k12”, which you changed."],
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts |     for (const here of byHand(after.filter((clash) => fileOf(clash) === file))) →     for (const here of [after.filter((clash) => fileOf(clash) === file)])
it("PPL-NAMEBYHAND: Every name in a note stands only beside what that hand did: Fern's look of k43 and an unnamed Mate's looks of Button and the photo, told in one moment, are two lines, one naming Fern, one the other Mate; the same for undos not taken; breaks: Ana reads that Fern changed Button and the photo, which Ben's Mate spread", () => {
  const another = { kind: "mate", id: "m-2", name: "Another Mate" } as const;
  const fern = { kind: "person", id: "fern", name: "Fern" } as const;
  const after = (label: string, who: Clash["who"][number]): Clash => ({
    ...clash("both", label, [who]),
    after: true,
  });
  const since = (label: string, who: Clash["who"][number]): Clash => ({
    ...clash("since", label, [who]),
  });
  expect([
    told(after("Button", another), after("photo157-tala.png", another), after("k43", fern)),
    told(since("k43", fern), since("Button", another)),
  ]).toEqual([
    [
      "Another Mate changed the look of “Button” on Home and the look of “photo157-tala.png” on Home after you did.",
      "Fern changed the look of “k43” on Home after you did.",
    ],
    [
      "Not taken back: Fern changed “k43” after you.",
      "Not taken back: Another Mate changed “Button” after you.",
    ],
  ]);
});
