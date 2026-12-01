import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { originAskAnswer, originAskState, originCopied } from "./origin/originAsk.logic";

const ASK = { url: "https://github.com/acme/docs", repo: "docs" };

function listed(syncedAt: string | null): ReadonlyArray<RepoListEntry> {
  return [
    {
      name: "docs",
      remote: {
        url: "https://github.com/acme/docs.git",
        via: "app",
        keptAt: "2026-12-01T00:33:14Z",
        keptBy: "u-ada",
        expiresAt: null,
        invalidSince: null,
        githubAppId: 1,
      },
      mirror: { syncedAt, divergedSince: null },
      mainHead: null,
      updatedAt: "2026-12-01T00:33:14Z",
    } as RepoListEntry,
  ];
}

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | return originConnected(ask, repos) && entry?.mirror?.syncedAt != null; → return originConnected(ask, repos);
it("MN296: Kept on GitHub reaches the Mate only once HQ holds the repository's main from GitHub, never the moment it is mounted; the card says the code is being brought in meanwhile; breaks: the Mate wakes to an empty repository and tells the person a person made it empty", () => {
  expect(originCopied(ASK, listed(null))).toBe(false);
  expect(originAskAnswer("open", null, originCopied(ASK, listed(null)))).toBe(null);
  expect(originCopied(ASK, listed("2026-12-01T00:33:38Z"))).toBe(true);
  expect(originAskAnswer("open", null, originCopied(ASK, listed("2026-12-01T00:33:38Z")))).toBe(
    "connected",
  );
  const copying = originAskState({
    state: "open",
    pending: null,
    connected: true,
    copied: false,
    mateName: "Ezra",
    by: null,
    at: null,
  });
  expect(copying).toEqual({
    kind: "working",
    words: "Bringing the code in from GitHub…",
    pressed: null,
  });
});
