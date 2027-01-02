import { HqEnvironmentId } from "@t3tools/contracts";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import type { Release } from "@t3tools/shared/hqRelease";
import type { HqPushNavigationJob } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import { type GitDeliveryEnvironment, gitDeliveryOf, gitDeliveryOfRelease } from "./gitDelivery.ts";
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
    standing: { word: "failed", at: AT, why: null, parts: [] },
    leftOut: [],
    requestedBy: "user-1",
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
      refused: production.release.reason,
      board: board?.text,
    };
  };
  expect(read(null)).toEqual({
    stage: "Pushing ccccccc…",
    production: "Pushing v2.0.0…",
    refused: "v2.0.0 is on its way. Release once it ends.",
    board: "Pushing main to main.",
  });
  expect(read(AT)).toEqual({
    stage: "It isn’t known whether main took ccccccc. Check main.",
    production: "It isn’t known whether main took v2.0.0. Check main.",
    refused: "It isn’t known whether main took v2.0.0. Check main.",
    board: "It isn’t known whether main took the push.",
  });
});

// witness: packages/client-runtime/src/zerops/gitDelivery.ts | const token = refusal !== undefined && refusal.remote?.via !== "app"; → const token = refusal !== undefined;
it("ZV-GIT-APP-STOP: A Git release a stopped GitHub app holds says the connection's words and offers no token, a refused token is still replaced, and a push the remote refused before blocks no later release; breaks: a person is sent to replace a token the repository never had, or can never release again after one refused push", () => {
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
  const read = (repo: object, jobs: ReadonlyArray<HqPushNavigationJob>) => {
    const delivery = gitDeliveryOf(environment(jobs), {
      releases: [release],
      repos: [{ name: "api", mainHead: SHA, ...repo } as unknown as RepoListEntry],
    })!;
    return [delivery.release.reason, delivery.release.actions, delivery.nextAction];
  };
  const both = [pushed("api", "v2.0.0"), pushed("web", "v2.0.0")];
  expect(read({ remote: app, connection: suspended }, both)).toEqual([
    "The GitHub connection has stopped, so this release can't go out. Paused · GitHub suspended the GitHub app.",
    ["cancel"],
    "",
  ]);
  expect(read({ remote: { ...app, invalidSince: AT } }, both)[0]).toBe(
    "The GitHub connection has stopped, so this release can't go out.",
  );
  for (const reason of ["credential", "diverged"])
    expect(read({ remote: app }, [{ ...refused, reason }])).toEqual([
      undefined,
      ["release", "cancel"],
      "",
    ]);
  expect(read({ remote: { ...remote, invalidSince: AT } }, both)).toEqual([
    "The remote refused Mate's token, so this release can't go out. Replace the token in this production's settings, then release again.",
    ["replace-token", "cancel"],
    "Replace token",
  ]);
});

// witness: packages/client-runtime/src/zerops/gitDelivery.ts | repo.reason === null || line.includes(repo.reason) → repo.reason === null
it("ZV-GIT-SAID-ONCE: A refused push is told once, in words, with HQ's step beside it only where the line lacks it; breaks: a person reads the same refusal three times, or HQ's own bookkeeping", () => {
  const read = (
    state: HqPushNavigationJob["state"],
    reason: string | null,
    nextActor: "hq" | "person",
    nextAction: string,
  ) => {
    const sent = pushed("api", "v2.0.0");
    const { confirmed: _, ...evidence } = sent.evidence!;
    const delivery = gitDeliveryOf(
      environment([{ ...sent, state, reason, evidence: { ...evidence, nextActor, nextAction } }]),
      { releases: [{ ...release, entries: [{ service: "api", sha: SHA }] }] },
    )!;
    return [delivery.line, delivery.repositories[0]?.words, delivery.nextAction];
  };
  const rules =
    "GitHub refused ccccccc: its rules for main don't allow this push. Let Mate bypass them on GitHub, then release again.";
  // witness: packages/client-runtime/src/zerops/gitDelivery.ts | nextAction: line.includes(nextAction) ? "" : nextAction, → nextAction,
  expect(
    read("refused", rules, "person", "Let Mate bypass them on GitHub, then release again."),
  ).toEqual([`v2.0.0 wasn't pushed: ${rules}`, "Not pushed", ""]);
  expect(read("refused", null, "person", "Inspect the branch on the repository host")).toEqual([
    "v2.0.0 wasn't pushed",
    "Not pushed",
    "Inspect the branch on the repository host",
  ]);
  // witness: packages/client-runtime/src/zerops/gitDelivery.ts | actor === "hq" ? hqStep(step) : step → step
  const pushing = (action: string) => read("submitting", null, "hq", action)[2];
  expect(pushing("Push the fixed commit with its original tip guard")).toBe("");
  const held = 'GitHub holds ccccccc until its required check "ci" passes; Mate pushes again then.';
  expect(pushing(held)).toBe(held);
  expect(
    pushing(
      "The answer to this push was lost; Mate reads the branch again once the box's time for that push has run out",
    ),
  ).toBe("The answer to this push was lost. Mate reads the branch again in a while.");
});

// witness: packages/client-runtime/src/zerops/gitDelivery.ts | delivery.version === tag) return delivery; → tag !== "") return delivery;
it("ZV-GIT-OWN-DELIVERY: A release's sheet shows its own delivery, a push on its way until HQ tells of it, and never another release's; breaks: the sheet of a release just pressed says the one before was pushed", () => {
  const before = gitDeliveryOf(environment([pushed("api", "v2.0.0"), pushed("web", "v2.0.0")]), {
    releases: [release],
  });
  expect(gitDeliveryOfRelease(before, "v2.0.0", false)).toBe(before);
  expect(gitDeliveryOfRelease(before, "v2.1.0", true)).toMatchObject({
    standing: "pushing",
    line: "Pushing v2.1.0…",
    previousVersion: "v2.0.0",
    repositories: [],
  });
  expect(gitDeliveryOfRelease(before, "v1.0.0", false)).toBeUndefined();
});
