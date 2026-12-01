import { expect, it } from "vite-plus/test";

import { releaseTitle } from "./ZeropsReleaseRows.logic";

// witness: apps/web/src/components/zerops/ZeropsReleaseRows.logic.ts | changes.length === 1 ? changeTitle(changes[0].title) : `${changes.length} changes` → changeTitle(changes[0].title)
it("MN271: A production release that carries several changes names their count, and a retry of the same set points to the release it retries", () => {
  const first = { repo: "api", number: 1, title: "Add a status page" };
  const second = { repo: "api", number: 2, title: "Replace the application" };
  const live = {
    tag: "v0.1.1",
    verdict: "approved",
    standing: "live",
    history: { ranges: [], changes: [first, second], commitCount: 2, outsideCommitCount: 0 },
  } as const;
  const earlier = {
    ...live,
    tag: "v0.1.0",
    standing: undefined,
    history: { ...live.history, changes: [second] },
  } as const;
  expect(releaseTitle(live, [live, earlier])?.text).toBe("2 changes");
  expect(releaseTitle(earlier, [earlier])?.text).toBe(second.title);
  const failed = { ...live, tag: "v0.1.0", standing: "deploy-failed" } as const;
  expect(releaseTitle(live, [live, failed])?.text).toBe("Same changes as v0.1.0, released again");
});
