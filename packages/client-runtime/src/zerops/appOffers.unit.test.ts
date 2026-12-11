import { expect, it } from "vite-plus/test";

import { releaseAskOf, releaserOf } from "./appOffers.ts";

// witness: packages/client-runtime/src/zerops/appOffers.ts | const releaser = app?.releaseOffer?.releaser; → const releaser = app?.releaseOffer?.gate;
it("ZV-RELEASER: Who may release or roll back Production is HQ's releaser for the reader, whatever the offer holds, its refusal in HQ's words; while HQ says nothing of it nothing is claimed; breaks: a reader who may roll back is told someone else must, because nothing new waits to release", () => {
  const nothingNew = { allow: false, reason: "Production already runs what is merged." } as const;
  // The offer as HQ sends it: its gate closed for the release itself, which says nothing of the reader.
  const read = (releaser?: { allow: true } | { allow: false; reason: string }) => {
    const app = {
      releaseOffer: { gate: nothingNew, ...(releaser === undefined ? {} : { releaser }) },
    };
    return releaserOf(app);
  };
  const may = read({ allow: true });
  const mayNot = read({
    allow: false,
    reason: "Your role does not allow releasing to Production.",
  });
  const unsaid = read();
  expect([may, mayNot, unsaid]).toEqual([
    { allowed: true },
    {
      allowed: false,
      reason: "Your role does not allow releasing to Production.",
      refusedBy: "hq",
    },
    undefined,
  ]);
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
