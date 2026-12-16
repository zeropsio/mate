import { expect, it } from "vite-plus/test";

import { productionSlotOf } from "../../zerops/putLive.logic.ts";

// witness: apps/web/src/zerops/putLive.logic.ts |         (input.production.state === "other" && !input.production.serves) →         (input.production.state !== "releasing" && !input.production.serves)
it("MN-SLOT-RELEASE-STATE: Production's row waits for the reader's review only until its release is on its way, and from then on, failed or live included, says what production's line says, whatever HQ's Put it live still reads as; breaks: the project page says Waits for your review while the menu and the app bar say Releasing, or after the release went live or failed", () => {
  const review = { standing: { kind: "review" }, offer: "none" } as const;
  expect(productionSlotOf(review).kind).toBe("review");
  const line = (state: "releasing" | "failed" | "other", serves: boolean) =>
    productionSlotOf({ ...review, production: { state, serves } }).kind;
  expect(line("other", false)).toBe("review");
  // Released from its review: on its way, failed there, or live while the sheet still stands open.
  expect([line("releasing", false), line("failed", false), line("other", true)]).toEqual([
    "place",
    "place",
    "place",
  ]);
});
