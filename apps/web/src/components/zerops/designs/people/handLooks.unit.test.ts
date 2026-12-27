import { expect, it } from "vite-plus/test";

import { valuesAt } from "./handLooks";

// witness: apps/web/src/components/zerops/designs/people/handLooks.ts | return String(Math.round((x + (y - x) * share) * 100) / 100); → return String(Math.round(x * 100) / 100);
it("PPL-LOOKVALUES: What somebody drags by hand passes through the values between two they said, number by number, a hex colour too, while pressed values step at the moment each was said and values of two shapes step; breaks: a resize seen by the others jumps twenty times a second, or a nudge glides where it was pressed", () => {
  const said = [
    [{ width: "100px", height: "40px", background: "#000000", inset: "auto" }],
    [{ width: "200px", height: "60px", background: "#ffffff", inset: "10px" }],
  ];
  expect(valuesAt(said, 0.25, true)).toEqual([
    { width: "125px", height: "45px", background: "rgb(63.75 63.75 63.75)", inset: "auto" },
  ]);
  expect(valuesAt(said, 0.999, false)).toEqual(said[0]);
  expect(valuesAt(said, 1, false)).toEqual(said[1]);
  expect(valuesAt(said, 7, true)).toEqual(said[1]);
});
