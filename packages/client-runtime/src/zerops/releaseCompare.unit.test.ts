import type { CompareResponse } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import type { HqJob } from "./hq/environments.ts";

import {
  type CompareRead,
  compareReadKey,
  movedCommits,
  productionRuns,
} from "./releaseCompare.ts";

const sha = (digit: string) => digit.repeat(40);

const api: CompareRead = {
  repository: "api",
  query: { base: sha("1"), head: sha("2") },
  services: ["api"],
};
const web: CompareRead = {
  repository: "web",
  query: { base: sha("3"), head: sha("4") },
  services: ["web"],
};

const answer = (base: string, head: string): CompareResponse => ({
  base,
  head,
  commits: [
    { sha: head, subject: "Ship it", authorName: "Nova", at: "2026-11-01T08:00:00Z", change: null },
  ],
  truncated: false,
  total: 1,
});

const stateOf = (answers: ReadonlyArray<readonly [CompareRead, CompareResponse]>) =>
  movedCommits({
    reads: [api, web],
    answers: new Map(answers.map(([read, response]) => [compareReadKey(read), response] as const)),
    failures: new Map(),
  }).state;

// witness: packages/client-runtime/src/zerops/releaseCompare.ts | const same = answer.base === (read.query.base ?? null) && answer.head === read.query.head; → const same = answer.head === read.query.head;
it("ZV146: A release comparison reads as still reading while any comparison is unanswered, never as nothing moving, and an answer for another commit pair is not taken", () => {
  expect(stateOf([[api, answer(sha("1"), sha("2"))]])).toBe("reading");
  expect(
    stateOf([
      [api, answer(sha("1"), sha("2"))],
      [web, answer(sha("5"), sha("4"))],
    ]),
  ).toBe("reading");
  expect(
    stateOf([
      [api, answer(sha("1"), sha("2"))],
      [web, answer(sha("3"), sha("4"))],
    ]),
  ).toBe("known");
});

// witness: packages/client-runtime/src/zerops/releaseCompare.ts |         ? { kind: "nothing" } →         ? { kind: "untold" }
it("ZV-RUNS-RECORDED: A production service the account does not list runs the commit HQ records it last deployed there, nothing where HQ records no live deploy of it, and is untold only where HQ's live deploy holds no commit; breaks: the release a service is created by says it runs a version no release made", () => {
  const live = (service: string, sha: string | null) => {
    const job = {
      id: `job-${service}`,
      kind: "deploy",
      service,
      sha,
      ref: sha,
      state: "live",
      cause: "merge",
      reason: null,
      appVersionId: null,
      processId: null,
      requestedBy: null,
      at: "2026-01-15T08:21:00Z",
      endedAt: "2026-01-15T08:23:00Z",
      supersededBy: null,
    } as const satisfies HqJob;
    return [service, { latest: job, live: job }] as const;
  };
  const runs = productionRuns({
    services: [],
    stated: new Map(),
    named: ["api", "worker", "app"],
    deploys: new Map([live("api", "a".repeat(40)), live("worker", null)]),
    releases: [],
  });
  expect(runs?.get("api")).toEqual({ kind: "commit", sha: "a".repeat(40) });
  expect(runs?.get("worker")).toEqual({ kind: "untold" });
  expect(runs?.get("app")).toEqual({ kind: "nothing" });
});
