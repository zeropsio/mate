import { flowReleaseOf, releaseRow } from "./release.ts";
import type { CompareResponse } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import type { HqJob } from "./hq/environments.ts";

import {
  type CompareRead,
  compareReadKey,
  movedCommits,
  productionRuns,
  runsRelease,
} from "./releaseCompare.ts";
import { productionCommit } from "./serviceRun.ts";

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

// witness: packages/client-runtime/src/zerops/serviceRun.ts | : (runCommit(run) ?? deployedCommit(state.appVersionName)); → : deployedCommit(state.appVersionName);
it("ZV-RUNS-ONECOMMIT: The release sheet and the offer name the same commit of a production service, whether its version's name spells one, was typed by hand or is not read; breaks: the offer says a service has no commit the sheet compares from", () => {
  const live = {
    id: "1",
    kind: "deploy",
    service: "api",
    sha: sha("a"),
    ref: "v1.0.0",
    state: "live",
    cause: "release",
    reason: null,
    appVersionId: "v1",
    processId: null,
    requestedBy: null,
    at: "2026-12-29T08:00:00Z",
    endedAt: "2026-12-29T08:05:00Z",
    supersededBy: null,
  } as const satisfies HqJob;
  const deploy = { latest: live, live };
  const sheet = (activeId: string, name: string) =>
    productionRuns({
      services: [{ hostname: "api", serviceId: "s1" }],
      stated: new Map([
        ["s1", { state: "known", value: { activeId, name, source: "CLI" } }],
      ]) as unknown as Parameters<typeof productionRuns>[0]["stated"],
      named: [],
      deploys: new Map([["api", deploy]]),
      releases: [{ entries: [{ service: "api", commit: sha("b") }] }] as unknown as Parameters<
        typeof productionRuns
      >[0]["releases"],
    })?.get("api");
  const offer = (activeVersionId: string | undefined, appVersionName?: string) =>
    productionCommit({ activeVersionId, appVersionName, deploy });
  expect([sheet("v1", "renamed"), offer("v1", "renamed")]).toEqual([
    { kind: "commit", sha: sha("a") },
    sha("a"),
  ]);
  expect([sheet("v0", "v0.9.0 bbbbbbb"), offer("v0", "v0.9.0 bbbbbbb")]).toEqual([
    { kind: "commit", sha: sha("b") },
    "bbbbbbb",
  ]);
  expect([sheet("v0", "by hand"), offer("v0", "by hand")]).toEqual([{ kind: "untold" }, undefined]);
  expect(offer(undefined)).toBe(sha("a"));
});

// witness: packages/client-runtime/src/zerops/releaseCompare.ts | release.entries.every( → release.entries.some(
it("ZV-WHOLE-RELEASE: One service at another version prevents a whole-release Live", () => {
  const services = ["api", "web"].map((hostname) => {
    const job = {
      id: hostname,
      service: hostname,
      kind: "deploy",
      state: "live",
      cause: "release",
      sha: sha("a"),
      ref: "v1.0.0",
      reason: null,
      appVersionId: hostname,
      processId: null,
      requestedBy: null,
      at: "2026-12-29T08:00:00Z",
      endedAt: null,
      supersededBy: null,
    } as const satisfies HqJob;
    return {
      hostname,
      serviceId: hostname,
      repository: "code",
      activeVersionId: hostname,
      appVersionName: "v1.0.0 aaaaaaa",
      deploy: { latest: job, live: job },
    };
  });
  const made = flowReleaseOf({
    tag: "v1.0.0",
    sha: sha("1"),
    state: "approved",
    reason: null,
    rollbackOf: null,
    by: "u",
    at: "2026-12-29T08:00:00Z",
    effects: [],
    standing: { word: "live", at: null, why: null, parts: [] },
    entries: services.map(({ hostname }) => ({ service: hostname, sha: sha("a") })),
    tags: [{ repo: "code", sha: sha("a"), github: null }],
  });
  const row = (production: Parameters<typeof runsRelease>[1]) =>
    releaseRow(made, { current: runsRelease(made, production) });
  const [api, web] = [services[0]!, services[1]!];
  expect(row([api, { ...web, activeVersionId: "hand" }]).word).toBe("Went live");
  expect(row([api, { ...web, repository: "other" }]).word).toBe("Went live");
  expect(row([api]).word).toBe("Went live");
  expect(row([api, { ...web, repository: undefined }]).word).toBe("Live");
  expect(row(services)).toMatchObject({ word: "Live", line: "Production runs v1.0.0." });
});
