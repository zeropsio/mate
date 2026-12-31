import { readyNext } from "@t3tools/client-runtime/zerops/__fixtures__/nextRelease";
import { expect, it } from "vite-plus/test";

import { releaseOffered } from "./releaseOffer.logic.ts";

const offer = { next: readyNext, offered: true, refused: false, says: "Goes out with 1 change" };
const nothing = { offered: false, reason: undefined, note: undefined, inFlight: undefined };

// witness: apps/web/src/components/zerops/releaseOffer.logic.ts |   const releasing = word === "releasing" || word === "first_making"; →   const releasing = word === "first_making";
it("MN-NOSECONDRELEASE: While a release is on its way, no surface offers a second release nor says what one would take; once none runs, the offer and its refusal or note stand as HQ says; breaks: the Board's Merged lane offers Release beside the release in flight", () => {
  expect([
    releaseOffered({ ...offer, next: { ...readyNext, word: "releasing", inFlight: "v0.1.0" } }),
    releaseOffered(offer),
    releaseOffered({ ...offer, offered: false, refused: true, says: "Nothing merged" }),
  ]).toEqual([
    { ...nothing, releasing: true, inFlight: "v0.1.0" },
    { ...nothing, releasing: false, offered: true, note: "Goes out with 1 change" },
    { ...nothing, releasing: false, reason: "Nothing merged" },
  ]);
});

// witness: apps/web/src/components/zerops/releaseOffer.logic.ts |   const releasing = word === "releasing" || word === "first_making"; →   const releasing = word === "releasing";
it("MN-PUTLIVEOFFER: While a first Put live runs, before HQ tags its release, the offer stands withdrawn as for a release in flight; breaks: the bar said Releasing… while the Board's Merged lane offered a further release", () => {
  expect(releaseOffered({ ...offer, next: { ...readyNext, word: "first_making" } })).toEqual({
    ...nothing,
    releasing: true,
  });
});
