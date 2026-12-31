import { HqEnvironmentId } from "@t3tools/contracts";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import type { Release } from "@t3tools/shared/hqRelease";
import type { HqPushNavigationJob } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import { type GitDeliveryEnvironment, gitDeliveryOf } from "./gitDelivery.ts";
import { stageLine } from "./work/stageLine.ts";

const SHA = "c".repeat(40);
const BEFORE = "d".repeat(40);
const AT = "2026-11-01T08:00:00Z";
const target = { kind: "git", branch: "main", delivery: "direct" } as const;
const releaseTarget = { environmentId: HqEnvironmentId.make("prod-git"), createdAt: AT, target };
const remote = {
  url: "https://git.example.test/shop/repo.git",
  repositoryId: "7",
  keptAt: AT,
  keptBy: "keeper",
  expiresAt: null,
  invalidSince: null,
  via: "token" as const,
  githubAppId: null,
};

const release: Release = {
  tag: "v2.0.0",
  sha: SHA,
  entries: [
    { service: "api", sha: SHA },
    { service: "web", sha: SHA },
  ],
  target: "git",
  releaseTarget,
  by: "releaser",
  at: AT,
  state: "approved",
  reason: null,
  rollbackOf: null,
  effects: [],
  tags: [],
};

/** A push HQ confirmed: the branch's head moved to the commit. */
const pushed = (service: string, tag: string): HqPushNavigationJob => ({
  id: `${tag}/${service}`,
  kind: "push",
  service,
  sha: SHA,
  state: "pushed",
  cause: "release",
  ref: tag,
  reason: null,
  appVersionId: null,
  processId: null,
  requestedBy: "releaser",
  at: AT,
  endedAt: AT,
  supersededBy: null,
  evidence: {
    attempt: {
      remote,
      ref: "refs/heads/main",
      sha: SHA,
      before: BEFORE,
      credentialKeptAt: AT,
      phase: "submitting",
    },
    confirmed: {
      remote,
      ref: "refs/heads/main",
      before: BEFORE,
      after: SHA,
      at: AT,
      via: "answer",
    },
    nextActor: "none",
    nextAction: "Nothing to do",
  },
});

const environment = (jobs: ReadonlyArray<HqPushNavigationJob>): GitDeliveryEnvironment => ({
  id: releaseTarget.environmentId,
  target,
  tier: "production",
  jobs,
  release: {
    id: "rollout-v2",
    target: "git",
    releaseTarget,
    tag: "v2.0.0",
    state: "failed",
    endedAt: AT,
    leftOut: [],
    requestedBy: "user-1",
    failed: [],
    steps: [],
    jobs: [],
  },
});

// witness: packages/client-runtime/src/zerops/gitDelivery.ts | (job) => matches(job, repo, sha, accepted?.tag) && job.state !== "superseded", → (job) => matches(job, repo, sha) && job.state !== "superseded",
it("ZV136: A Git release reads pushed only once every repository it takes has confirmed its commit; another release's receipt never completes it", () => {
  const both = gitDeliveryOf(environment([pushed("api", "v2.0.0"), pushed("web", "v2.0.0")]), {
    releases: [release],
  });
  expect([both?.standing, both?.pushed, both?.total]).toEqual(["pushed", 2, 2]);

  const borrowed = gitDeliveryOf(environment([pushed("api", "v2.0.0"), pushed("web", "v1.0.0")]), {
    releases: [release],
  });
  expect([borrowed?.standing, borrowed?.pushed, borrowed?.total]).toEqual(["checking", 1, 2]);
});

// witness: packages/client-runtime/src/zerops/gitDelivery.ts |           ?.filter((repo) => delivers.has(repo.name)) →           ?.filter((repo) => repo.remote != null)
it("ZV-GIT-STAGE-REMOTES: A Git Stage waits only for the repositories HQ says it delivers, and checks until HQ said which; breaks: a repository connected after the Stage was added leaves it on Checking for good, since HQ never pushes that one there", () => {
  const repo = (name: string, more: object = {}) =>
    ({ name, remote: { ...remote, ...more }, mainHead: SHA }) as unknown as RepoListEntry;
  const read = (remotes: GitDeliveryEnvironment["remotes"]) => {
    const { release: _, ...stage } = environment([pushed("api", "main")]);
    const delivery = gitDeliveryOf(
      { ...stage, tier: "stage", ...(remotes === undefined ? {} : { remotes }) },
      { repos: [repo("api"), repo("later", { invalidSince: AT })] },
    );
    return [delivery?.standing, delivery?.pushed, delivery?.total, delivery?.blocked];
  };
  expect({
    delivers: read([{ repo: "api", url: remote.url }]),
    unread: read(undefined)[0],
  }).toEqual({ delivers: ["pushed", 1, 1, false], unread: "checking" });
});

// witness: packages/client-runtime/src/zerops/gitDelivery.ts | job.state === "unresolved" && lastPushed.has(job.service) → job.state === "unresolved" && lastPushed.has(job.sha)
it("ZV-GIT-PUSH-COVERED: Only a newer confirmed push to the same repository clears an ended uncertain push for release", () => {
  const sent = pushed("api", "v1.0.0");
  const lost: HqPushNavigationJob = {
    ...sent,
    sha: BEFORE,
    state: "unresolved",
    evidence: {
      attempt: { ...sent.evidence!.attempt!, sha: BEFORE, before: null, phase: "recovering" },
      nextActor: "person",
      nextAction: "Check main.",
    },
  };
  const api = pushed("api", release.tag);
  const web = pushed("web", release.tag);
  for (const [jobs, standing, allowed] of [
    [[api, web, lost], "pushed", true],
    [[web, lost], "unresolved", false],
    [[web, lost, api], "unresolved", false],
    [[api, web, { ...lost, endedAt: null }], "pushing", false],
  ] as const) {
    const delivery = gitDeliveryOf(environment(jobs), { releases: [release] })!;
    expect([delivery.release.allowed, delivery.standing, delivery.activeVersion]).toEqual([
      allowed,
      standing,
      allowed ? undefined : lost.ref,
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/gitDelivery.ts | job.state === "unresolved" && job.endedAt === null → false
it("ZV-GIT-PUSH-OPEN: A push whose branch HQ still reads is on its way, and one that ended unresolved is not known; breaks: a push HQ is still finding out about reads as one that ended", () => {
  const read = (endedAt: string | null) => {
    const sent = pushed("api", "v2.0.0");
    const { confirmed: _, ...evidence } = sent.evidence!;
    const lost: HqPushNavigationJob = {
      ...sent,
      state: "unresolved",
      endedAt,
      evidence: {
        ...evidence,
        attempt: { ...evidence.attempt!, phase: "recovering" },
        nextAction: "Check main.",
      },
    };
    const stage = gitDeliveryOf(
      { ...environment([lost]), tier: "stage", remotes: [{ repo: "api", url: remote.url }] },
      { repos: [{ name: "api", remote, mainHead: SHA } as unknown as RepoListEntry] },
    )!;
    const pushes = stage.repositories.flatMap(({ job }) => (job === undefined ? [] : [job]));
    const board = stageLine(
      {
        kind: "git",
        place: releaseTarget.environmentId,
        branch: "main",
        pushes,
        complete: true,
        coversRelease: true,
      },
      { kind: "board", canAdd: true },
    );
    const production = gitDeliveryOf(environment([lost]), { releases: [release] })!;
    return {
      stage: stage.line,
      production: production.line,
      blocked: production.blocked,
      board: board?.text,
    };
  };
  expect(read(null)).toEqual({
    stage: "Pushing ccccccc…",
    production: "Pushing v2.0.0…",
    blocked: true,
    board: "Pushing main to main.",
  });
  expect(read(AT)).toEqual({
    stage: "It isn’t known whether main took ccccccc. Check main.",
    production: "It isn’t known whether main took v2.0.0. Check main.",
    blocked: true,
    board: "It isn’t known whether main took the push.",
  });
});

// witness: packages/client-runtime/src/zerops/gitDelivery.ts | (failed?.reason === "credential" && !replaced && !settled) → (failed?.reason === "credential" && !replaced)
// witness: packages/client-runtime/src/zerops/gitDelivery.ts | const token = credential && !app; → const token = credential;
it("ZV-GIT-APP-STOP: A Git release a stopped GitHub app holds says the connection's words and offers no token, one GitHub refused a working app is checked again, and a refused token is still replaced; breaks: a person is sent to replace a token the repository never had", () => {
  const app = { ...remote, via: "app" as const, githubAppId: 31 };
  const suspended = {
    stands: {
      word: "suspended",
      label: "Suspended",
      line: "GitHub suspended the app.",
      tone: "warning",
      moving: false,
      since: null,
      seen: null,
    },
    turn: "structure-writers",
    githubAppId: "31",
    installationId: "124",
    account: null,
  };
  const refused: HqPushNavigationJob = {
    ...pushed("api", "v2.0.0"),
    state: "refused",
    reason: "credential",
    evidence: null,
  };
  const read = (repo: object, jobs: ReadonlyArray<HqPushNavigationJob>, checkedAt?: string) => {
    const delivery = gitDeliveryOf(environment(jobs), {
      releases: [release],
      repos: [{ name: "api", mainHead: SHA, ...repo } as unknown as RepoListEntry],
      ...(checkedAt === undefined
        ? {}
        : {
            preflight: {
              api: {
                repo: "api",
                sha: SHA,
                ref: "refs/heads/main",
                remote: { url: remote.url, keptAt: AT },
                verdict: "ready",
                checkedAt,
              } as never,
            },
          }),
    })!;
    return [
      delivery.release.reason,
      delivery.release.actions,
      delivery.nextAction,
      delivery.recheck,
    ];
  };
  const both = [pushed("api", "v2.0.0"), pushed("web", "v2.0.0")];
  expect(read({ remote: app, connection: suspended }, both)).toEqual([
    "The GitHub connection has stopped, so this release can't go out. Paused · GitHub suspended the GitHub app.",
    ["cancel"],
    "",
    false,
  ]);
  expect(read({ remote: { ...app, invalidSince: AT } }, both)[0]).toBe(
    "The GitHub connection has stopped, so this release can't go out.",
  );
  expect(read({ remote: app }, [refused])).toEqual([
    "GitHub refused Mate's app, so this release can't go out. Check the app's access to api on GitHub, then check again.",
    ["cancel"],
    "",
    true,
  ]);
  expect(read({ remote: app }, [refused], "2026-11-01T09:00:00Z")).toEqual([
    undefined,
    ["release", "cancel"],
    "",
    false,
  ]);
  expect(read({ remote: { ...remote, invalidSince: AT } }, both)).toEqual([
    "The remote refused Mate's token, so this release can't go out. Replace the token in this production's settings, then release again.",
    ["replace-token", "cancel"],
    "Replace token",
    false,
  ]);
});
