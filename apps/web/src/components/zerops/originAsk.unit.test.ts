import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import {
  originAskAnswer,
  originAskState,
  originKeptWords,
  originOutcome,
} from "./origin/originAsk.logic";

const NOT_BROUGHT = { kind: "none" } as const;
const ASK = { url: "https://github.com/acme/docs", repo: "docs" };

function listed(
  syncedAt: string | null,
  split: { readonly divergedSince?: string; readonly invalidSince?: string } = {},
): ReadonlyArray<RepoListEntry> {
  return [
    {
      name: "docs",
      remote: {
        url: "https://github.com/acme/docs.git",
        via: "app",
        keptAt: "2026-12-01T00:33:14Z",
        keptBy: "u-ada",
        expiresAt: null,
        invalidSince: split.invalidSince ?? null,
        githubAppId: null,
        ...(split.divergedSince === undefined ? {} : { divergedSince: split.divergedSince }),
      },
      mirror: { syncedAt, divergedSince: split.divergedSince ?? null },
      mainHead: null,
      updatedAt: "2026-12-01T00:33:14Z",
    } as RepoListEntry,
  ];
}

const stateOf = (state: "open" | "connected", repos: ReadonlyArray<RepoListEntry>) =>
  originAskState({
    state,
    pending: null,
    bringing: NOT_BROUGHT,
    outcome: originOutcome(ASK, repos),
    url: ASK.url,
    mateName: "Ezra",
    by: state === "connected" ? "Ada" : null,
    at: state === "connected" ? "15:44" : null,
  });

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | return entry.mirror?.syncedAt != null ? { kind: "copied" } : { kind: "copying" }; → return { kind: "copied" };
it("MN296: Kept on GitHub reaches the Mate only once HQ holds the repository's main from GitHub, never the moment it is mounted; the card says the code is being brought in meanwhile; breaks: the Mate wakes to an empty repository and tells the person a person made it empty", () => {
  const copying = originOutcome(ASK, listed(null));
  expect(originAskAnswer("open", null, copying, NOT_BROUGHT, false)).toBe(null);
  const copied = originOutcome(ASK, listed("2026-12-01T00:33:38Z"));
  expect(originAskAnswer("open", null, copied, NOT_BROUGHT, false)).toBe("connected");
  expect(stateOf("open", listed(null))).toEqual({
    kind: "working",
    words: "Bringing the code in from GitHub…",
    pressed: null,
  });
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | if ((entry.remote.divergedSince ?? entry.mirror?.divergedSince ?? null) !== null) → if ((entry.remote.divergedSince ?? entry.mirror?.divergedSince ?? null) === null)
it("MN-ORIGIN-OUTCOME: An origin HQ mounted on GitHub ends copied, paused on mains that differ or refused, and the card never waits on a copy the pause or the refusal rules out: paused, the Mate hears Kept on GitHub so it wakes to the realignment, and the card says to ask it to bring them in step until HQ reports the copy; refused, the card says why and the Mate hears nothing; breaks: the card spins on Bringing the code in forever and the Mate sleeps", () => {
  const split = { divergedSince: "2026-12-12T14:47:58Z" };
  const paused = originOutcome(ASK, listed(null, split));
  expect(paused).toEqual({ kind: "paused" });
  expect(originAskAnswer("open", null, paused, NOT_BROUGHT, false)).toBe("connected");
  const words =
    "Paused: GitHub's main and Mate's differ. Ask Ezra to bring them in step: one change that holds both, merged in Mate.";
  expect(stateOf("open", listed(null, split))).toEqual({ kind: "done", words, told: null });
  expect(stateOf("connected", listed(null, split))).toEqual({ kind: "done", words, told: null });
  expect(stateOf("connected", listed("2026-12-12T16:10:00Z"))).toMatchObject({
    kind: "done",
    told: null,
  });
  expect(stateOf("connected", listed("2026-12-12T16:10:00Z"))).not.toMatchObject({ words });
  const refused = originOutcome(ASK, listed(null, { invalidSince: "2026-12-12T15:00:00Z" }));
  expect(refused.kind).toBe("refused");
  expect(originAskAnswer("open", null, refused, NOT_BROUGHT, false)).toBe(null);
  expect(stateOf("open", listed(null, { invalidSince: "2026-12-12T15:00:00Z" }))).toEqual({
    kind: "failed",
    words:
      "Stopped: Mate can't reach github.com/acme/docs any more. Reconnect it from the project's Code, and Ezra starts from its code.",
  });
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | if (input.outcome.kind === "mounting") → if (input.outcome.kind === "refused")
it("MN-ORIGIN-NOT-MOUNTED: A pick on GitHub HQ holds no mount of (never made, or disconnected since) folds to Not on GitHub now, who picked GitHub and when, the way the project's Code line says it, never Kept on GitHub; while HQ's list is unread the recorded pick stands; breaks: the chat card says Kept on GitHub while the project page says Not on GitHub", () => {
  const none: ReadonlyArray<RepoListEntry> = [
    {
      name: "docs",
      remote: null,
      mirror: null,
      mainHead: null,
      updatedAt: "2026-12-01T00:33:14Z",
    } as RepoListEntry,
  ];
  const state = stateOf("connected", none);
  expect(state).toEqual({
    kind: "done",
    words: "Not on GitHub now · picked GitHub: Ada, 15:44",
    told: null,
  });
  expect(originKeptWords(state)).toBe("Not on GitHub now · picked GitHub: Ada, 15:44");
  expect(originOutcome(ASK, undefined)).toEqual({ kind: "unread" });
  expect(
    originAskState({
      state: "connected",
      pending: null,
      bringing: NOT_BROUGHT,
      outcome: originOutcome(ASK, undefined),
      url: ASK.url,
      mateName: "Ezra",
      by: "Ada",
      at: "15:44",
    }),
  ).toMatchObject({ words: "Kept on GitHub · Ada, 15:44" });
  expect(stateOf("connected", listed("2026-12-12T16:10:00Z"))).toMatchObject({
    words: "Kept on GitHub · Ada, 15:44",
  });
});
