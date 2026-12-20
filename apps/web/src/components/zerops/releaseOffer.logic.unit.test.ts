import { expect, it } from "vite-plus/test";

import { offerWhileInFlight, releaseInFlightOf } from "./releaseOffer.logic.ts";

// witness: apps/web/src/components/zerops/releaseOffer.logic.ts | if (inFlight !== undefined) return { offered: false, reason: undefined, note: undefined }; → (removed)
it("ZV-NOSECONDRELEASE: While a release is on its way, by the offer's own tag, its Production's or the Work answer's, no surface offers a second release nor says what one would take; once none runs, the offer and its refusal or note stand as HQ says; breaks: the Board's Merged lane offers Release beside the release in flight", () => {
  const offer = { offered: true, refused: false, says: "Goes out with 1 change" };
  expect([
    offerWhileInFlight(offer, releaseInFlightOf(null, undefined, "v0.1.0")),
    offerWhileInFlight(offer, releaseInFlightOf(null, null, null)),
    offerWhileInFlight({ offered: false, refused: true, says: "Nothing merged" }, undefined),
  ]).toEqual([
    { offered: false, reason: undefined, note: undefined },
    { offered: true, reason: undefined, note: "Goes out with 1 change" },
    { offered: false, reason: "Nothing merged", note: undefined },
  ]);
});
