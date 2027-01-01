import { expect, it } from "vite-plus/test";

import { keylessNext, RELEASE_HELD, releaseAct, releaseOthersOf, releaserOf } from "./appOffers.ts";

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
it("ZV-GATE-CODE: A merge limit still names who can roll back", () => {
  const releaser = { allow: false, code: "not_app_merger", reason: "Limited." } as const;
  expect(
    releaserOf(
      { releaseOffer: { releaser } },
      { mergers: { people: ["u1"] }, nameOf: () => "Member" },
      "roll back",
    ),
  ).toMatchObject({
    allowed: false,
    reason: expect.stringContaining("Member"),
  });
});

// witness: packages/client-runtime/src/zerops/appOffers.ts | answer.not === undefined && answer.line === undefined → answer.not === undefined
it("ZV-NEXTACT: Only an explicit act without a refusal opens the sheet", () => {
  const read = (
    may: typeof readyNext.may | readonly { act: string; not?: string; line?: string }[],
  ) => releaseAct({ ...readyNext, may }, "review_release").allowed;
  expect([
    read([]),
    read([{ act: "future" }]),
    read([{ act: "review_release", not: "held" }]),
    read([{ act: "review_release", line: "Wait." }]),
    read(readyNext.may),
  ]).toEqual([false, false, false, false, true]);
});

import { failedNext, readyNext } from "./__fixtures__/nextRelease.ts";
import { mergedGateOf, mergedGateView } from "./work/mergedGate.ts";

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | detail: headline.line || null, → detail: null,
it("ZV-TIERHELD: A tier refusal survives zero changes and known releasers", () => {
  const line = "The setup on main says nothing about Production yet. Your Mate can add it.";
  const next = {
    ...readyNext,
    word: "held",
    label: "Can't release yet",
    line,
    tone: "warning",
    changes: 0,
    people: [{ id: "u1" }],
    may: [{ act: "review_release", not: "release_tier_absent", line }],
  } as const;
  const release = {
    next,
    known: true,
    merged: false,
    reading: false,
    mayRelease: true,
    suggestion: null,
    fromRoot: false,
  };
  const gate = mergedGateOf(release, undefined, { id: "u2", nameOf: () => "Member" });
  expect(mergedGateView(gate, 0, "24-hour")).toMatchObject({
    head: next.label,
    detail: line,
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/appOffers.ts | entry.act === "ask_release" → entry.act === "review_release"
// witness: packages/client-runtime/src/zerops/appOffers.ts | KEPT_WORDS.has(next.word) → !KEPT_WORDS.has(next.word)
it("WSA-KEYLESS: While Production has no deploy key that works, the next release is held with that reason, its failed predecessor still named, and nobody is offered a press or an ask; breaks: the card tells the one person who can renew the key that others must answer", () => {
  const reason = "Zerops refused Production's deploy key.";
  const closed = { allow: false, code: "production_key", reason } as const;
  const may = [...readyNext.may, { act: "ask_release" }];
  const held = (next: object) => {
    const keyless = keylessNext({ ...readyNext, ...next, may }, closed);
    return [
      keyless.word,
      keyless.label,
      releaseAct(keyless, "review_release"),
      releaseAct(keyless, "ask_release").allowed,
    ];
  };
  const refused = { allowed: false, reason };
  expect(held({})).toEqual(["held", RELEASE_HELD, refused, false]);
  expect(held(failedNext)).toEqual(["failed", failedNext.label, refused, false]);
  expect(keylessNext(readyNext, { allow: true })).toBe(readyNext);
});
