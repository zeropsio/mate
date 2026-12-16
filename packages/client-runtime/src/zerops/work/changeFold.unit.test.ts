import { expect, it } from "vite-plus/test";

import { changeFolds, foldLead } from "./changeFold.ts";

// witness: packages/client-runtime/src/zerops/work/changeFold.ts |     const into = change.heldBy ?? holders.get(change.number); →     const into = holders.get(change.number) ?? change.heldBy;
it("WSA-FOLDED: An open Draft is folded into the open Draft its own record names as its holder, whatever order HQ lists the application's changes in, and a Draft another holds only as its base is folded into nothing; breaks: in a stack of three Drafts HQ lists newest first, the bottom one reads as folded into the top one, and its chip leads past the Draft that holds it", () => {
  // #9 holds #8 and #7 combined, #8 holds #7 combined, and #9 starts from #2's Accepted version.
  const stack = [
    {
      number: 9,
      holds: [
        { number: 2, admitted: "base" },
        { number: 8, admitted: "combined" },
        { number: 7, admitted: "combined" },
      ],
    },
    { number: 8, heldBy: 9, holds: [{ number: 7, admitted: "combined" }] },
    { number: 7, heldBy: 8 },
    { number: 2 },
  ] as const;
  const folded = { 7: { into: 8 }, 8: { into: 9 } };
  expect(changeFolds(stack)).toEqual(folded);
  expect(changeFolds([...stack].reverse())).toEqual(folded);
});

// witness: packages/client-runtime/src/zerops/work/changeFold.ts |       folds[change.number] = { into: change.landedWith, carried: true }; →       folds[change.number] = { into: change.landedWith };
it("WSA-CARRIED: A change HQ closed because another change's landing carried it went out merged with that change, and the change that landed on its own is folded into nothing; breaks: a change built beneath a merged one reads as still going on in a Draft, or reads Dropped in its message's chip", () => {
  const folds = changeFolds([
    { number: 3, mergedAt: null, landedWith: 1 },
    { number: 1, mergedAt: "2026-12-16T10:00:00Z" },
  ]);
  expect(folds).toEqual({ 3: { into: 1, carried: true } });
});

// witness: packages/client-runtime/src/zerops/work/changeFold.ts |   return fold?.carried === true ? fold.into : number; →   return fold?.into ?? number;
it("WSA-LEAD: A press on a Draft another open Draft holds leads to its own card, and one another's landing carried leads to that change; breaks: an open held Draft's chip and token skip its own card, which says what holds it, and land on the holder's", () => {
  expect([
    foldLead(7, { into: 8 }),
    foldLead(7, { into: 8, carried: true }),
    foldLead(7, undefined),
  ]).toEqual([7, 8, 7]);
});
