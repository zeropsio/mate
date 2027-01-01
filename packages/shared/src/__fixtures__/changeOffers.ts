import type { HqChangeOffer, HqChangePress } from "../hqChanges.ts";

// Written by hand from the change wire agreement.
export const now = {
  word: "ready",
  label: "Ready",
  line: "Look first.",
  tone: "info",
  moving: false,
  since: null,
  seen: null,
} as const;
export const facts = { side: "draft" } as const;
export const review = { act: "review" } as const;
export const accept = { act: "accept", basis: "opaque" } as const;
export const drop = {
  pulls: "one",
  deletes: true,
  stage: true,
  goes: false,
  endTask: true,
} as const;
export const close = { act: "drop", basis: "close" } as const;
export const dim = { act: "merge", not: "rights", line: "Wait." } as const;
export const said = { now, facts, seat: "accept", may: [accept, review] } as const;

export function handOffers(...acts: HqChangePress[]) {
  return {
    ...said,
    seat:
      acts.find((act) =>
        [
          "accept",
          "accept-merge",
          "merge",
          "rebuild",
          "rebuild-merge",
          "send-back",
          "try-again",
        ].includes(act),
      ) ?? null,
    ...(acts.includes("drop") ? { drop } : {}),
    may: acts.map((act) =>
      act === "review" ? { act } : { act, basis: act === "try-again" ? "1" : act },
    ),
  };
}
export const handDraft = {
  appId: "app",
  number: 2,
  mateProjectId: "m",
  repos: [],
  title: "Update",
  body: "",
  state: "open",
  openedAt: "2026-12-30T12:00:00Z",
  updatedAt: "2026-12-30T12:00:00Z",
  mergedAt: null,
  closedAt: null,
  comments: 0,
  standing: { draft: { kind: "ready" }, change: null },
  asks: true,
  open: null,
  said,
} as const;
export const handDecline = (basis: string) =>
  ({
    kind: "merge",
    since: handDraft.updatedAt,
    by: "a",
    decline: { act: "decline-ask", basis },
  }) as const;

// Written by hand for cases that also check the old display fields.
export function withHandOffers<T extends { readonly may: readonly HqChangeOffer[] }>(
  answer: T,
): Omit<T, "said"> & { readonly said: ReturnType<typeof handOffers> } {
  return { ...answer, said: handOffers(...answer.may.filter((act) => act !== "end-task")) };
}

// Written by hand from the change request shapes.
export const handBuildId = "9fccdfe1-c544-4c44-9695-4c4529b61fa3";
export const handRequests = {
  accept: { basis: "accept", wish: "change" },
  acceptAndMerge: { basis: "accept-merge", wish: "merge" as const },
  notNow: { basis: "not-now" },
  tryAgain: { basis: "1" },
  stop: { basis: "stop", buildId: handBuildId },
  stopRebuild: { basis: "stop-rebuild", buildId: handBuildId },
  rebuild: { basis: "rebuild" },
  merge: { basis: "merge" },
  mergeRecipe: { basis: "setup" },
  ask: { basis: "ask", userIds: ["user-9"] },
  takeBack: { basis: "take-back" },
  notNowToAsk: { basis: "decline-ask" },
  sendBack: { note: "Keep the old prices on the menu.", basis: "send-back" },
} as const;
