import { expect, it } from "vite-plus/test";

import { releaseAskOf, releaseGateOf } from "./appOffers.ts";

// witness: packages/client-runtime/src/zerops/appOffers.ts | return offer.kind === "allowed" → return offer.kind !== "refused"
it("ZV16: Releasing an application's production is offered only where HQ allows it: an application HQ has not said of is not offered it, and one HQ never named has no answer at all", () => {
  expect(releaseGateOf({ releaseOffer: { gate: { allow: true } } })).toEqual({ allowed: true });
  expect(releaseGateOf({})?.allowed).toBe(false);
  expect(releaseGateOf({ releaseOffer: null })?.allowed).toBe(false);
  expect(releaseGateOf(undefined)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/appOffers.ts | ...(offer.kind === "refused" ? { refusedBy: "hq" as const } : {}), → ...({ refusedBy: "hq" as const }),
it("ZV17: A release is told as refused by HQ only where HQ refused it; HQ not having said yet is never told as HQ's refusal", () => {
  const refused = { gate: { allow: false, reason: "not_releaser" } } as const;
  expect(releaseGateOf({ releaseOffer: refused })).toMatchObject({
    allowed: false,
    refusedBy: "hq",
  });
  const gate = releaseGateOf({});
  expect(gate?.allowed).toBe(false);
  expect("refusedBy" in gate!).toBe(false);
});

// witness: packages/client-runtime/src/zerops/appOffers.ts | return offer.releasers?.length === 0 ? { kind: "nobody" } : { kind: "ask" }; → return { kind: "ask" };
it("ZV590: A developer the release permission refuses (not_releaser, not_app_merger) is offered an ask to release while no ask stands; where the merge limit names nobody who may release now there is nobody to ask, and once an ask stands nobody is offered another; breaks: a developer who may not release has no way to ask, or one under a limit that names nobody asks into a refusal", () => {
  const refused = (reason: string) => ({ allow: false, reason }) as const;
  expect(releaseAskOf({ gate: refused("not_releaser") })).toEqual({ kind: "ask" });
  expect(releaseAskOf({ gate: refused("not_app_merger"), releasers: ["u1"] })).toEqual({
    kind: "ask",
  });
  expect(releaseAskOf({ gate: refused("not_app_merger"), releasers: [] })).toEqual({
    kind: "nobody",
  });
  const asked = { by: "u2", at: "2026-12-09T18:00:00.000Z" };
  expect(releaseAskOf({ gate: refused("not_releaser"), asked })).toEqual({
    kind: "asked",
    ...asked,
  });
  expect(releaseAskOf({ gate: { allow: true } })).toEqual({ kind: "none" });
  expect(releaseAskOf({ gate: refused("Nothing is merged to release.") })).toEqual({
    kind: "none",
  });
  expect(releaseAskOf(null)).toEqual({ kind: "none" });
});
