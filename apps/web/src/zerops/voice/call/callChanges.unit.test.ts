import { expect, it } from "vite-plus/test";

import { changesTold, type ChangeStands, type ChangeTruth } from "./callChanges";

const stands = (...truths: ReadonlyArray<ChangeTruth>): ReadonlyArray<ChangeStands> => [
  { number: 7, title: "Platba kartou", truths },
];
const check = (build: string, passed: boolean, over: object = {}): ChangeTruth => ({
  is: "check",
  build,
  passed,
  runs: true,
  mergesAlone: false,
  ...over,
});

// witness: apps/web/src/zerops/voice/call/callChanges.ts | before?.has(keyOf(furthest)) === false ? → !before?.has(keyOf(furthest)) ?
it("VCH-BECAME: Of a change made here the call says once that its check ended and why, that it merged and that it is live or its release failed, the furthest alone, and nothing that stood before; breaks: the voice repeats what they heard, or greets them with yesterday's merge", () => {
  const told = changesTold(true);
  const said = (...truths: ReadonlyArray<ChangeTruth>) =>
    told("shop", stands(...truths)).map(({ text }) => text.split(" Řekni mu")[0]);
  expect(said(check("b1", true))).toEqual([]);
  expect(said()).toEqual([]);
  expect(said(check("b2", false, { why: "web did not build.", mergesAlone: true }))).toEqual([
    'Změna "Platba kartou" neprošla kontrolou: web did not build. Po opravě se sama sloučí.',
  ]);
  expect(said(check("b2", false))).toEqual([]);
  expect(said(check("b3", true))).toEqual([
    'Změna "Platba kartou" prošla kontrolou a její Preview běží.',
  ]);
  const clash = { is: "not-merged", why: "Clashes" } as const;
  expect(said(clash, check("b3", true))).toHaveLength(1);
  expect(said(check("b3", true))).toEqual([]);
  expect(said(clash, check("b3", true))).toHaveLength(1);
  expect(said({ is: "live", tag: "v13" }, { is: "merged" })).toEqual([
    'Změna "Platba kartou" je v produkci, vydaná jako v13.',
  ]);
  // Rolled back it is merged still, which is no news.
  expect(said({ is: "merged" })).toEqual([]);
  expect(said({ is: "release-failed" }, { is: "merged" })).toHaveLength(1);
});

// witness: apps/web/src/zerops/voice/call/callChanges.ts | !/^(?:not-merged|release-failed)/u.test(key) → !/^not-merged/u.test(key)
it("VCH-FAILSAGAIN: A release that fails once more after another try is told once more, and one that still stands failed is not; breaks: the second release fails and the voice says nothing", () => {
  const told = changesTold(true);
  const said = (...truths: ReadonlyArray<ChangeTruth>) => told("shop", stands(...truths)).length;
  const failed = [{ is: "release-failed" }, { is: "merged" }] as const;
  expect([said({ is: "merged" }), said(...failed), said(...failed)]).toEqual([0, 1, 0]);
  expect([said({ is: "merged" }), said(...failed)]).toEqual([0, 1]);
});

// witness: apps/web/src/zerops/voice/call/callChanges.ts | truth.runs ? " a její Preview běží" : "" → " a její Preview běží"
it("VCH-NOPREVIEW: A check that passed with nothing of the change to open is told as passed alone; breaks: the voice sends them to a Preview that does not exist", () => {
  const told = changesTold(true);
  told("shop", stands());
  const [news] = told("shop", stands(check("b1", true, { runs: false })));
  expect(news?.text).toContain("prošla kontrolou. ");
  expect(news?.text).not.toContain("Preview");
});

// witness: apps/web/src/zerops/voice/call/callChanges.ts | if (app !== of) { → if (of === undefined) {
it("VCH-BECAMEAPP: Moved to another application, the same number is another change and what stands there is no news; breaks: the voice tells of a merge nobody made here", () => {
  const told = changesTold(false);
  expect(told("shop", stands())).toEqual([]);
  expect(told("blog", stands({ is: "merged" }))).toEqual([]);
  expect(told("blog", stands({ is: "live" }, { is: "merged" }))).toHaveLength(1);
});
