import { expect, it } from "vite-plus/test";

import {
  firstReleaseByOthers,
  firstReleaseEmpty,
  firstReleaseRefusal,
  releaseOthersOf,
  releaseOfferWords,
  releaserOf,
} from "./appOffers.ts";

// witness: packages/client-runtime/src/zerops/appOffers.ts | const releaser = app?.releaseOffer?.releaser; → const releaser = app?.releaseOffer?.gate;
it("ZV-RELEASER: Who may release or roll back Production is HQ's releaser for the reader, whatever the offer holds, its refusal in HQ's words; with no offer read nothing is claimed; breaks: a reader who may roll back is told someone else must, because nothing new waits to release", () => {
  const nothingNew = { allow: false, reason: "Production already runs what is merged." } as const;
  // The offer as HQ sends it: its gate closed for the release itself, which says nothing of the reader.
  const read = (releaser: { allow: true } | { allow: false; reason: string }) => {
    const releaseOffer = { gate: nothingNew, releaser };
    return releaserOf({ releaseOffer });
  };
  const may = read({ allow: true });
  const mayNot = read({
    allow: false,
    reason: "Your role does not allow releasing to Production.",
  });
  const unsaid = releaserOf({ releaseOffer: null });
  expect([may, mayNot, unsaid]).toEqual([
    { allowed: true },
    {
      allowed: false,
      reason: "Your role does not allow releasing to Production.",
    },
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/appOffers.ts |   return offer.releasers?.length === 0 ? { kind: "nobody" } : { kind: "theirs" }; →   return { kind: "theirs" };
it("ZV590: A release the release permission refuses a developer (not_releaser, not_app_merger) is someone else's; where the merge limit names nobody who may release now it is nobody's; breaks: a developer who may not release is not told it is others', or one under a limit that names nobody is told someone can", () => {
  const refused = (reason: string) => ({ allow: false, reason }) as const;
  expect(releaseOthersOf({ gate: refused("not_releaser") })).toEqual({ kind: "theirs" });
  expect(releaseOthersOf({ gate: refused("not_app_merger"), releasers: ["u1"] })).toEqual({
    kind: "theirs",
  });
  expect(releaseOthersOf({ gate: refused("not_app_merger"), releasers: [] })).toEqual({
    kind: "nobody",
  });
  expect(releaseOthersOf({ gate: { allow: true } })).toEqual({ kind: "none" });
  expect(releaseOthersOf({ gate: refused("Nothing is merged to release.") })).toEqual({
    kind: "none",
  });
  expect(releaseOthersOf(null)).toEqual({ kind: "none" });
});

// witness: packages/client-runtime/src/zerops/appOffers.ts | const code = codeOf(decision); → const code = decision.reason;
it("ZV-GATE-CODE: A release HQ refuses reads in the web's words from the code HQ sends beside its sentence: the Board's gate says why, a reader under the application's merge limit is told who releases by name, a developer HQ refuses reads it as others', and a code the web does not word keeps HQ's sentence; breaks: a closed release reads HQ's sentence where the web has its own words, and a developer is never told whose it is", () => {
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
    releaseOthersOf(closed("not_releaser", "Your role does not allow releasing to Production.")),
  ).toEqual({
    kind: "theirs",
  });
  expect(releaseOfferWords(closed("a-later-code", "A later HQ's sentence."))).toBe(
    "A later HQ's sentence.",
  );
  // A refusal HQ gives no code is read as HQ says it.
  expect(
    releaseOfferWords({
      gate: { allow: false, reason: "Production already runs what is merged." },
    }),
  ).toBe("Production already runs what is merged.");
});

// witness: packages/client-runtime/src/zerops/appOffers.ts |   if (code === "nothing-new" && offer.otherTiers === true) return RELEASE_OTHER_TIERS; →   if (code === "nothing-new" && offer.otherTiers === false) return RELEASE_OTHER_TIERS;
it("ZV-GATE-OTHER-TIERS: A release gate closed because what is merged since the last release changes only other tiers than Production's says it changes nothing Production runs, never that Production already runs it or that a release takes it along; breaks: a merged Stage-only setup change reads as running in Production, or a new value of a variable Production holds as coming with the next release", () => {
  const gate = { allow: false, reason: "HQ's sentence.", code: "nothing-new" } as const;
  expect([releaseOfferWords({ gate, otherTiers: true }), releaseOfferWords({ gate })]).toEqual([
    "What's merged since the last release changes nothing Production runs.",
    "Production already runs what is merged.",
  ]);
});

// witness: packages/client-runtime/src/zerops/appOffers.ts |   return putLive !== undefined && !putLive.allow && FIRST_OTHERS_REFUSALS.has(codeOf(putLive)); →   return putLive !== undefined && !putLive.allow;
it("ZV-FIRSTASK: Before Production, a first release HQ's Put live refuses a developer on authority alone (their role may not create projects, or they are outside the merge limit) is someone else's to make, and not one it refuses for what main holds or a reader's role; breaks: a reader is told someone else makes it where nobody can, or a developer outside the limit is not told", () => {
  const refused = (code: string) => ({ allow: false, reason: "HQ's sentence.", code }) as const;
  expect({
    role: firstReleaseByOthers(refused("cannot_create_projects")),
    limit: firstReleaseByOthers(refused("not_app_merger")),
    reader: firstReleaseByOthers(refused("not_app_developer")),
    empty: firstReleaseByOthers(refused("nothing_merged")),
    allowed: firstReleaseByOthers({ allow: true }),
    unsaid: firstReleaseByOthers(undefined),
  }).toEqual({
    role: true,
    limit: true,
    reader: false,
    empty: false,
    allowed: false,
    unsaid: false,
  });
});

// witness: packages/client-runtime/src/zerops/appOffers.ts |     count === 0 || (putLive !== undefined && !putLive.allow && codeOf(putLive) === "nothing_merged") →     count === 0
it("ZV-FIRSTEMPTY: Before Production, nothing waits for the first release when the candidate carries no change or HQ's Put live refuses it nothing_merged, whatever else it refuses first; breaks: a first release with nothing merged offers a release or an ask HQ refuses", () => {
  const refused = (code: string) => ({ allow: false, reason: "HQ's sentence.", code }) as const;
  expect({
    authority: firstReleaseEmpty(refused("cannot_create_projects"), 0),
    nothing: firstReleaseEmpty(refused("nothing_merged"), 3),
    allowed: firstReleaseEmpty({ allow: true }, 2),
    asks: firstReleaseEmpty(refused("not_app_merger"), 2),
    unsaid: firstReleaseEmpty(undefined, 0),
  }).toEqual({ authority: true, nothing: true, allowed: false, asks: false, unsaid: true });
});

// witness: packages/client-runtime/src/zerops/appOffers.ts |   if (putLive !== undefined && !putLive.allow && codeOf(putLive) === SETUP_NOT_MERGED) return false; →   if (putLive === null) return false;
it("ZV-FIRSTSETUP: Before Production, a Put live HQ refuses setup_not_merged (code on main, the project's setup not yet) is no empty first release, whatever the count, and says what it waits for in HQ's sentence, or in the web's where HQ sends only the code; a refusal for nothing merged or for who releases says no why of its own; breaks: a person whose code is merged is told to merge a change first", () => {
  const refused = (code: string, reason = "HQ's sentence.") =>
    ({ allow: false, reason, code }) as const;
  const named = refused("setup_not_merged", "Waits for Lark's setup to be merged into main.");
  expect({
    empty: firstReleaseEmpty(named, 0),
    named: firstReleaseRefusal(named),
    bare: firstReleaseRefusal(refused("setup_not_merged", "setup_not_merged")),
    nothing: firstReleaseRefusal(refused("nothing_merged")),
    authority: firstReleaseRefusal(refused("cannot_create_projects")),
    allowed: firstReleaseRefusal({ allow: true }),
  }).toEqual({
    empty: false,
    named: "Waits for Lark's setup to be merged into main",
    bare: "Waits for this project's setup to be merged into main",
    nothing: null,
    authority: null,
    allowed: null,
  });
});

// witness: packages/client-runtime/src/zerops/appOffers.ts | if (code === "git-credential") return decision.reason; →
it("ZV-GATE-REPO: A release closed by a repository's stopped connection names the repository and why, as HQ says it; breaks: a person whose GitHub app was suspended is told to replace a token", () => {
  const reason = "web: The organisation removed the GitHub app.";
  expect(releaseOfferWords({ gate: { allow: false, reason, code: "git-credential" } })).toBe(
    reason,
  );
});
