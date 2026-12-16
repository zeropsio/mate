import { expect, it } from "vite-plus/test";

import { changeFolds } from "./changeFold.ts";

// witness: packages/client-runtime/src/zerops/work/changeFold.ts |       if (admitted === "combined" && held(number)) folds[number] = { into: change.number }; →       if (admitted === "base" && held(number)) folds[number] = { into: change.number };
it("WSA-FOLDED: A change is folded into the open Draft that holds it as combined work, whether HQ says so on the folded Draft or only on its holder once its Mate closed it, and a change that merged is folded into nothing; breaks: a setup Draft folded into the next reads Dropped in its message's chip and on the Board while its holder says it includes it", () => {
  const folds = changeFolds([
    // #4 closed by its Mate; #5 still holds its work as combined.
    { number: 4, mergedAt: null },
    { number: 5, holds: [{ number: 4, admitted: "combined" }] },
    // #7 open, HQ names its holder on it.
    { number: 7, heldBy: 8 },
    { number: 8, holds: [{ number: 7, admitted: "combined" }] },
    // #2 is only in #9's base; #6 merged on its own.
    { number: 2 },
    { number: 6, mergedAt: "2026-12-16T10:00:00Z" },
    {
      number: 9,
      holds: [
        { number: 2, admitted: "base" },
        { number: 6, admitted: "combined" },
      ],
    },
  ]);
  expect(folds).toEqual({ 4: { into: 5 }, 7: { into: 8 } });
});

// witness: packages/client-runtime/src/zerops/work/changeFold.ts |       folds[change.number] = { into: change.landedWith, carried: true }; →       folds[change.number] = { into: change.landedWith };
it("WSA-CARRIED: A change HQ closed because another change's landing carried it went out merged with that change, even where a still-open holder names it as combined; breaks: a change built beneath a merged one reads Dropped in its message's chip, or reads as still going on in a Draft", () => {
  const folds = changeFolds([
    { number: 3, mergedAt: null, landedWith: 1 },
    { number: 1, mergedAt: "2026-12-16T10:00:00Z" },
    { number: 9, holds: [{ number: 3, admitted: "combined" }] },
  ]);
  expect(folds).toEqual({ 3: { into: 1, carried: true } });
});
