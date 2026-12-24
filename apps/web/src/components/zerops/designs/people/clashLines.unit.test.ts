import { expect, it } from "vite-plus/test";

import type { DesignSource } from "../source";
import { clashWords } from "./clashLines";

type Clash = NonNullable<DesignSource["clashes"]>["list"][number];

const ANA = { kind: "person", id: "ana", name: "Ana" } as const;
const BEN = { kind: "person", id: "ben", name: "Ben" } as const;
/** What Ana is told of one clash on Home's card, named "Card" or not named at all. */
const told = (kind: Clash["kind"], label: string, who: ReadonlyArray<typeof BEN> = [BEN]) => {
  const clash: Clash = { file: "home.html", of: "look", label, tag: "div", kind, who, lost: [ANA] };
  const { mine, news } = clashWords([clash], () => "Home", ANA.id);
  return [...mine.map(({ line }) => line), ...news];
};

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts | label === "" ? `something on ${place}` : `“${short(label)}”`; → `“${short(label)}”`;
it("PPL-CLASHWORDS: What happened to my change is said in one sentence by its kind, the thing by its name or, unnamed, by its page, and nobody named only where the Mate names nobody; breaks: an empty “” in a note, or a happening told in the words of another", () => {
  expect(
    (["both", "kept", "gone", "since", "unplaced"] as const).flatMap((kind) => [
      ...told(kind, "Card"),
      ...told(kind, ""),
    ]),
  ).toEqual([
    "Ben changed the look of “Card” on Home as you did, and theirs stands.",
    "Ben changed the look of Home's text as you did, and theirs stands.",
    "Ben changed “Card”, which you deleted, so it stands.",
    "Ben changed something on Home, which you deleted, so it stands.",
    "Ben deleted “Card”, which you changed.",
    "Ben deleted something on Home, which you changed.",
    "Not taken back: Ben changed “Card” on Home after you.",
    "Not taken back: Ben changed Home after you.",
    "“Card” could not be put in place.",
    "Your change could not be put in place.",
  ]);
  expect([...told("gone", "Card", []), ...told("since", "Card", [])]).toEqual([
    "Someone deleted “Card”, which you changed.",
    "Not taken back: someone changed “Card” on Home after you.",
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/clashLines.ts | const placed = clashes.filter((clash) => clash.kind === "both" || clash.kind === "kept"); → const placed = clashes.filter((clash) => clash.kind !== "unplaced" && clash.kind !== "since");
it("PPL-GONEKEPT: A thing Ben deleted with my change in it and a thing I deleted that Ben changed are told apart, each once: gone says it is gone, kept says it stands; breaks: one is said in the other's words, or twice", () => {
  expect(told("gone", "Card")).toEqual(["Ben deleted “Card”, which you changed."]);
  expect(told("kept", "Card")).toEqual(["Ben changed “Card”, which you deleted, so it stands."]);
});
