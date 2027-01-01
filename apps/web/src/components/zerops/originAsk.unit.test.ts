import { mirrorCopy, mirrorStopped } from "./mirror/mirrorAsk.logic";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import {
  originAskAnswer,
  originAskState,
  originKeptWords,
  originOutcome,
} from "./origin/originAsk.logic";

const NOT_BROUGHT = { kind: "none" } as const;
const NOW = Date.parse("2026-12-12T16:20:00Z");
const ASK = { url: "https://github.com/acme/docs", repo: "docs" };

function listed(
  syncedAt: string | null,
  split: {
    readonly divergedSince?: string;
    readonly invalidSince?: string;
    readonly pauseReason?: string;
    readonly githubState?: string;
  } = {},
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
        ...(split.pauseReason === undefined ? {} : { pauseReason: split.pauseReason }),
        ...(split.githubState === undefined ? {} : { githubState: split.githubState }),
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
    outcome: originOutcome(ASK, repos, NOW),
    url: ASK.url,
    mateName: "Ezra",
    by: state === "connected" ? "Ada" : null,
    at: state === "connected" ? "15:44" : null,
  });

// witness: packages/client-runtime/src/zerops/repoState.ts | return { kind: "copying" }; → return { kind: "copied" };
it("MN296: Kept on GitHub reaches the Mate only once HQ holds the repository's main from GitHub, never the moment it is mounted; the card says the code is being brought in meanwhile; breaks: the Mate wakes to an empty repository and tells the person a person made it empty", () => {
  const copying = originOutcome(ASK, listed(null), NOW);
  expect(originAskAnswer("open", null, copying, NOT_BROUGHT, {})).toBe(null);
  const copied = originOutcome(ASK, listed("2026-12-01T00:33:38Z"), NOW);
  expect(originAskAnswer("open", null, copied, NOT_BROUGHT, {})).toBe("connected");
  expect(stateOf("open", listed(null))).toEqual({
    kind: "working",
    words: "Bringing the code in from GitHub…",
    pressed: null,
  });
});

// witness: packages/client-runtime/src/zerops/repoState.ts | if (mirrorDivergedSince(entry) !== undefined) → if (mirrorDivergedSince(entry) === undefined)
it("MN-ORIGIN-OUTCOME: An origin HQ mounted on GitHub ends copied, paused on mains that differ or refused, and the card never waits on a copy the pause or the refusal rules out: paused, the Mate hears Kept on GitHub so it wakes to the realignment, and the card says to ask it to bring them in step until HQ reports the copy; refused, the card says why and the Mate hears nothing; breaks: the card spins on Bringing the code in forever and the Mate sleeps", () => {
  const split = { divergedSince: "2026-12-12T14:47:58Z" };
  const paused = originOutcome(ASK, listed(null, split), NOW);
  expect(paused).toEqual({ kind: "paused" });
  expect(originAskAnswer("open", null, paused, NOT_BROUGHT, {})).toBe("connected");
  const words =
    "Paused: GitHub's main and Mate's differ. Ask Ezra to bring them in step: one change that holds both, merged in Mate.";
  expect(stateOf("open", listed(null, split))).toEqual({ kind: "done", words, told: null });
  expect(stateOf("connected", listed(null, split))).toEqual({ kind: "done", words, told: null });
  expect(stateOf("connected", listed("2026-12-12T16:10:00Z"))).toMatchObject({
    kind: "done",
    told: null,
  });
  expect(stateOf("connected", listed("2026-12-12T16:10:00Z"))).not.toMatchObject({ words });
  const refused = originOutcome(ASK, listed(null, { invalidSince: "2026-12-12T15:00:00Z" }), NOW);
  expect(refused).toEqual({ kind: "stopped", line: null, retries: false });
  expect(originAskAnswer("open", null, refused, NOT_BROUGHT, {})).toBe(null);
  expect(stateOf("open", listed(null, { invalidSince: "2026-12-12T15:00:00Z" }))).toEqual({
    kind: "failed",
    words:
      "Stopped: Mate can't reach github.com/acme/docs any more. Reconnect it from the project's Code, and Ezra starts from its code.",
  });
});

// witness: packages/client-runtime/src/zerops/repoState.ts | if (pauseReason !== null && pauseReason !== "main_diverged") → if (pauseReason === "main_diverged")
it("MN-ORIGIN-STOPPED: The card explains a stopped copy and a current refusal keeps the ask open even after an earlier sync", () => {
  const stopped = (split: Parameters<typeof listed>[1]) => {
    const outcome = originOutcome(ASK, listed(null, split), NOW);
    expect(outcome.kind).toBe("stopped");
    expect(originAskAnswer("open", null, outcome, NOT_BROUGHT, {})).toBe(null);
    return stateOf("open", listed(null, split));
  };
  expect(stopped({ pauseReason: "main_refused" })).toEqual({
    kind: "failed",
    words:
      "Mate and GitHub aren't in step yet. Paused · GitHub refused Mate's push of main (branch rules). Allow the app on main there, then Check again",
  });
  for (const [pauseReason, says] of [
    ["github_refused", "Check the app's access"],
    ["content_refused", "too large or damaged"],
  ] as const)
    expect(stopped({ pauseReason })).toEqual({
      kind: "failed",
      words: expect.stringContaining(says),
    });
  const archived = stopped({ githubState: "archived", invalidSince: "2026-12-12T15:00:00Z" });
  expect(archived).toEqual({
    kind: "failed",
    words: expect.stringContaining("Unarchive it on GitHub"),
  });
  expect(archived).not.toEqual({ kind: "failed", words: expect.stringContaining("Reconnect") });
  // Mains apart over a dead connection: nobody can bring them in step, so the Mate is not woken.
  expect(
    stopped({
      divergedSince: "2026-12-12T14:47:58Z",
      githubState: "archived",
      invalidSince: "2026-12-12T15:00:00Z",
    }),
  ).toEqual(archived);
  expect(stopped({ pauseReason: "github_unreachable" })).toEqual({
    kind: "working",
    words: expect.stringContaining("Mate retries"),
    pressed: null,
  });
  // Main held back by GitHub, or by HQ until a release, is not there for the Mate yet.
  for (const pauseReason of ["main_refused", "production_branch"]) {
    const held = originOutcome(ASK, listed("2026-12-12T16:10:00Z", { pauseReason }), NOW);
    expect(originAskAnswer("open", null, held, NOT_BROUGHT, {})).toBeNull();
    expect(held.kind).toBe("stopped");
  }
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | if (input.outcome.kind === "mounting") → if (input.outcome.kind === "copying")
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
  expect(originOutcome(ASK, undefined, NOW)).toEqual({ kind: "unread" });
  expect(
    originAskState({
      state: "connected",
      pending: null,
      bringing: NOT_BROUGHT,
      outcome: originOutcome(ASK, undefined, NOW),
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

// witness: packages/client-runtime/src/zerops/repoState.ts | return { kind: "stopped", line, retries: connection?.moving === true, current: true }; → return { kind: "stopped", line: "", retries: connection?.moving === true, current: true };
it("MN-CONNECTIONWORDS: Waiting cards explain a lost installation or a replaced repository even after a successful copy", () => {
  const repos = listed("2026-12-12T16:10:00Z", { invalidSince: "2026-12-12T16:14:00Z" }).map(
    (entry) => ({
      ...entry,
      connection: {
        stands: {
          word: "not_accepted",
          label: "Needs acceptance",
          line: "Waiting.",
          tone: "warning",
          moving: false,
          since: null,
          seen: null,
        },
        turn: "structure-writers",
        githubAppId: "31",
        installationId: "124",
        account: null,
        may: [],
      } as const,
    }),
  );
  const changed = repos.map((entry) => ({
    ...entry,
    connection: {
      ...entry.connection,
      stands: { ...entry.connection.stands, word: "replaced" },
      may: [{ act: "reconnect" }, { act: "disconnect" }],
    },
  }));
  expect(mirrorStopped(mirrorCopy(ASK.repo, changed, NOW)!, "Mate")).toContain(
    "different repository",
  );
  const words = "Stopped · An Owner or Admin must accept the GitHub app in Mate.";
  expect([
    stateOf("open", repos),
    mirrorStopped(mirrorCopy(ASK.repo, repos, NOW)!, "Mate"),
  ]).toMatchObject([{ words }, words]);
});
