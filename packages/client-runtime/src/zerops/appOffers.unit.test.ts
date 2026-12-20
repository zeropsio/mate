import { expect, it } from "vite-plus/test";

import {
  firstReleaseAsks,
  firstReleaseEmpty,
  releaseAskOf,
  releaseOfferWords,
  releaserOf,
} from "./appOffers.ts";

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

// witness: packages/client-runtime/src/zerops/appOffers.ts | const code = codeOf(decision); → const code = decision.reason;
it("ZV-GATE-CODE: A release HQ refuses reads in the web's words from the code HQ sends beside its sentence: the Board's gate says why, a reader under the application's merge limit is told who releases by name, a developer HQ refuses may ask, and a code the web does not word keeps HQ's sentence; breaks: a closed release reads HQ's sentence where the web has its own words, and a developer is never offered the ask", () => {
  const closed = (code: string, reason = "HQ's sentence.") => ({
    gate: { allow: false, reason, code } as const,
  });
  expect(releaseOfferWords(closed("nothing-merged"))).toBe("Nothing is merged to release.");
  expect(releaseOfferWords(closed("git-unsettled"))).toBe(
    "The last production hand-over needs to be settled.",
  );
  const mergers = {
    mergers: { people: ["u1"] },
    nameOf: (id: string) => (id === "u1" ? "Ada" : undefined),
  };
  expect(releaseOfferWords(closed("not_app_merger"), mergers)).toBe(
    "Only Ada and the organization's Owner and Admins release here.",
  );
  expect(
    releaserOf({ releaseOffer: { releaser: closed("not_app_merger").gate } }, mergers),
  ).toMatchObject({
    allowed: false,
    reason: "Only Ada and the organization's Owner and Admins release here.",
  });
  expect(
    releaseAskOf(closed("not_releaser", "Your role does not allow releasing to Production.")),
  ).toEqual({
    kind: "ask",
  });
  expect(releaseOfferWords(closed("a-later-code", "A later HQ's sentence."))).toBe(
    "A later HQ's sentence.",
  );
  // An HQ before the code sends its sentence alone, which is read as it is.
  expect(
    releaseOfferWords({
      gate: { allow: false, reason: "Production already runs what is merged." },
    }),
  ).toBe("Production already runs what is merged.");
});

// witness: packages/client-runtime/src/zerops/appOffers.ts |   if (code === "nothing-new" && offer.otherTiers === true) return RELEASE_OTHER_TIERS; →   if (code === "nothing-new" && offer.otherTiers === false) return RELEASE_OTHER_TIERS;
it("ZV-GATE-OTHER-TIERS: A release gate closed because what is merged since the last release changes only other tiers than Production's says the next release takes it along, never that Production already runs it; breaks: a merged Stage-only setup change reads as running in Production", () => {
  const gate = { allow: false, reason: "HQ's sentence.", code: "nothing-new" } as const;
  expect([releaseOfferWords({ gate, otherTiers: true }), releaseOfferWords({ gate })]).toEqual([
    "What's merged since the last release changes nothing Production runs; the next release takes it along.",
    "Production already runs what is merged.",
  ]);
});

// witness: packages/client-runtime/src/zerops/appOffers.ts | return putLive !== undefined && !putLive.allow && FIRST_ASKING_REFUSALS.has(codeOf(putLive)); → return putLive !== undefined && !putLive.allow;
it("ZV-FIRSTASK: Before Production, a developer HQ's Put it live refuses on authority alone (their role may not create projects, or they are outside the merge limit) may ask for the first release, and one it refuses for what main holds or a reader's role may not; breaks: a reader is offered an ask HQ refuses, or a developer outside the limit has no way to ask for the first release", () => {
  const refused = (code: string) => ({ allow: false, reason: "HQ's sentence.", code }) as const;
  expect({
    role: firstReleaseAsks(refused("cannot_create_projects")),
    limit: firstReleaseAsks(refused("not_app_merger")),
    reader: firstReleaseAsks(refused("not_app_developer")),
    empty: firstReleaseAsks(refused("nothing_merged")),
    allowed: firstReleaseAsks({ allow: true }),
    unsaid: firstReleaseAsks(undefined),
  }).toEqual({
    role: true,
    limit: true,
    reader: false,
    empty: false,
    allowed: false,
    unsaid: false,
  });
});

// witness: packages/client-runtime/src/zerops/appOffers.ts |     : !putLive.allow && codeOf(putLive) === "nothing_merged"; →     : count === 0;
it("ZV-FIRSTEMPTY: Before Production, that nothing waits for the first release is HQ's Put it live verdict (nothing_merged), not the change count, which leaves out a commit outside any change; only while HQ says nothing of it, no change counted; breaks: a first release HQ would make and take an ask for reads Merge a change into main first", () => {
  const refused = (code: string) => ({ allow: false, reason: "HQ's sentence.", code }) as const;
  expect({
    outside: firstReleaseEmpty(refused("not_app_merger"), 0),
    allowed: firstReleaseEmpty({ allow: true }, 0),
    nothing: firstReleaseEmpty(refused("nothing_merged"), 0),
    unsaid: firstReleaseEmpty(undefined, 0),
    counted: firstReleaseEmpty(undefined, 2),
  }).toEqual({ outside: false, allowed: false, nothing: true, unsaid: true, counted: false });
});
