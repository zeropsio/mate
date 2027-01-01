import { HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import { HqNavigationJob } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import { environmentRowDisplay } from "./groupRows.ts";
import { deployStand, deployWhy } from "./hq/deployEnd.ts";
import { expect, it } from "vite-plus/test";

import type { HqProblem } from "@t3tools/shared/hqProblems";

import {
  driftOf,
  failedDeployOf,
  jobOf,
  releaseNotCreated,
  serviceRows,
  stopFailedDeploys,
  rowsRunningAgain,
  stopRunAgain,
  type StopFailedDeploy,
  type StopServiceRow,
} from "./flow/stopDetail.ts";
import type { HqJob } from "./hq/environments.ts";
import { releaseRow, type FlowReleaseRow } from "./release.ts";
import {
  failedDeployWayOut,
  placeWayOut,
  wayOutInputOf,
  type WayOut,
  type WayOutFacts,
} from "./flow/wayOut.ts";

type Input = Parameters<typeof failedDeployWayOut>[0];

const CODE: Input = {
  busy: false,
  notCreated: false,
  keyGap: undefined,
  cause: "deploy_failed",
  runAgain: { heldBy: undefined },
  fixer: true,
  log: true,
};

// witness: packages/client-runtime/src/zerops/flow/wayOut.ts |   const platform = input.cause === DEPLOY_NOT_BUILT; →   const platform = false;
it("ZV-WAY-OUT: A failed deploy offers Run again first and no Mate where Zerops built nothing, the person's own Mate first with its log and a quiet Run again where the code failed, only the key's renewal on a key gap, who may press where HQ holds Run again, and nothing while a release runs or a deploy runs there; breaks: a platform pause sends the person to ask their Mate to fix code that never ran, or a Work page and a release sheet offer different ways out of one failure", () => {
  const cases: ReadonlyArray<readonly [string, Input, WayOut]> = [
    [
      "not built",
      { ...CODE, cause: "deploy_not_built", log: false },
      { presses: [{ act: "run-again", look: "primary" }], heldBy: undefined },
    ],
    [
      "code failed",
      CODE,
      {
        presses: [
          { act: "ask-to-fix", look: "primary" },
          { act: "run-again", look: "quiet" },
          { act: "open-log", look: "quiet" },
        ],
        heldBy: undefined,
      },
    ],
    [
      "code failed, no Mate of theirs",
      { ...CODE, fixer: false, log: false },
      { presses: [{ act: "run-again", look: "primary" }], heldBy: undefined },
    ],
    [
      "Run again held",
      { ...CODE, runAgain: { heldBy: "Someone who may merge releases it." } },
      {
        presses: [
          { act: "ask-to-fix", look: "primary" },
          { act: "open-log", look: "quiet" },
        ],
        heldBy: "Someone who may merge releases it.",
      },
    ],
    [
      "key gap, may renew",
      { ...CODE, keyGap: { mayRenew: true } },
      { presses: [{ act: "renew-key", look: "primary" }], heldBy: undefined },
    ],
    [
      "key gap, may not",
      { ...CODE, keyGap: { mayRenew: false } },
      { presses: [], heldBy: undefined },
    ],
    ["a release runs", { ...CODE, busy: true }, { presses: [], heldBy: undefined }],
    [
      "nothing created, key gap",
      { ...CODE, notCreated: true, keyGap: { mayRenew: true } },
      { presses: [{ act: "renew-key", look: "primary" }], heldBy: undefined },
    ],
    ["nothing created", { ...CODE, notCreated: true }, { presses: [], heldBy: undefined }],
    [
      "sheet, the next release carries more",
      { ...CODE, fixer: false, runAgain: undefined, log: false, goOn: "review-next" },
      { presses: [{ act: "review-next", look: "primary" }], heldBy: undefined },
    ],
    [
      "sheet, Release again beside Run again",
      { ...CODE, fixer: false, log: false, goOn: "release-again" },
      { presses: [{ act: "run-again", look: "primary" }], heldBy: undefined },
    ],
  ];
  for (const [name, input, want] of cases)
    expect([name, failedDeployWayOut(input)]).toEqual([name, want]);
});

/** HQ's finding of `code` on deploy job `job`. */
const finding = (job: string, code: string): HqProblem => ({
  code,
  what: "",
  where: { appId: "app-1", operationId: `deploy:${job}` },
  rule: { source: "hq", code },
  next: { actor: "person", action: "" },
});

const FACTS: WayOutFacts = {
  production: true,
  inFlight: undefined,
  releasing: false,
  deploying: false,
  notCreated: false,
  key: { keyHeld: true, keyInvalid: false },
  mayRenewKey: true,
  problems: [finding("41", "deploy_failed"), finding("42", "deploy_not_built")],
  job: { id: "42" },
  again: { label: "v1.4.0", redeploys: [{ after: "42" }] },
  tag: "v1.4.0",
  mayRunAgain: true,
  runAgainHeld: undefined,
  fixer: true,
  log: false,
};

// witness: packages/client-runtime/src/zerops/flow/wayOut.ts |       (facts.production && (facts.inFlight !== undefined || facts.releasing)) || facts.deploying, →       facts.production && facts.inFlight !== undefined,
it("ZV-WAY-OUT-FACTS: A failed deploy's way out is decided over the same facts on every surface: busy while a release is on its way, the person's own Release press included, or a deploy runs there now; a key gap by the environment's key as it is now; HQ's cause of the very job the surface draws, none where it draws none; Run again only of the failure in the release the step draws, held where HQ holds it; breaks: a release sheet offers Run again while the person's own release is on its way, Renew key after the key was renewed, or a pause's words over a job the step does not draw", () => {
  const cases: ReadonlyArray<
    readonly [string, WayOutFacts, Partial<ReturnType<typeof wayOutInputOf>>]
  > = [
    [
      "the job the step draws",
      FACTS,
      {
        busy: false,
        cause: "deploy_not_built",
        keyGap: undefined,
        runAgain: { heldBy: undefined },
      },
    ],
    ["another job", { ...FACTS, job: { id: "41" } }, { cause: "deploy_failed" }],
    ["no job drawn", { ...FACTS, job: undefined }, { cause: undefined }],
    ["a release on its way", { ...FACTS, inFlight: "v1.4.1" }, { busy: true }],
    ["the person's own press on its way", { ...FACTS, releasing: true }, { busy: true }],
    ["a deploy running there", { ...FACTS, deploying: true }, { busy: true }],
    ["a stage's own press", { ...FACTS, production: false, releasing: true }, { busy: false }],
    ["key renewed since", FACTS, { keyGap: undefined }],
    [
      "key dead now",
      { ...FACTS, key: { ...FACTS.key, keyInvalid: true } },
      { keyGap: { mayRenew: true } },
    ],
    [
      "no key, may keep one",
      { ...FACTS, key: { ...FACTS.key, keyHeld: false } },
      { keyGap: { mayRenew: true } },
    ],
    [
      "no key, may not keep one",
      { ...FACTS, key: { keyHeld: false, keyInvalid: false }, mayRenewKey: false },
      { keyGap: { mayRenew: false } },
    ],
    [
      "another release's failure",
      { ...FACTS, again: { label: "v1.3.9", redeploys: [] } },
      { runAgain: undefined },
    ],
    [
      "a place's page",
      { ...FACTS, tag: undefined, again: { label: "a1b2c3d", redeploys: [{ after: "42" }] } },
      { runAgain: { heldBy: undefined } },
    ],
    [
      "held",
      { ...FACTS, mayRunAgain: false, runAgainHeld: "Someone who may merge releases it." },
      { runAgain: { heldBy: "Someone who may merge releases it." } },
    ],
    ["not offered", { ...FACTS, mayRunAgain: false }, { runAgain: undefined }],
  ];
  for (const [name, facts, want] of cases)
    expect([name, wayOutInputOf(facts)]).toEqual([name, expect.objectContaining(want)]);
});

// witness: packages/client-runtime/src/zerops/flow/wayOut.ts | input.keyGap.mayRenew ? [ → input.keyGap.mayRenew && (may?.includes("renew-key") ?? true) ? [
it("ZV-KEY-PRESS: Where a place's key holds its deploys, its renewal is offered whatever an older failed deploy there offers, on its page and in a release's step; breaks: a refused key over an older failed build leaves the page without its one press", () => {
  const job = { id: "42", may: [{ act: "run-again" }] } as unknown as WayOutFacts["job"];
  const facts = { ...FACTS, job, key: { keyHeld: true, keyInvalid: true } };
  const presses = (tag: string | undefined) =>
    failedDeployWayOut(wayOutInputOf({ ...facts, tag })).presses.map(({ act }) => act);
  expect([presses(undefined), presses("v1.4.0")]).toEqual([["renew-key"], ["renew-key"]]);
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | redeploys.length === 0) return undefined; → failed.length !== 1) return undefined;
it("ZV-RUN-AGAIN-ALL: Run again where a failure is said asks for every failed part HQ still records as its service's newest deploy, and is not offered where none is or the release created nothing it needed; breaks: a release that failed on two services offers no Run again from its own sheet, only one per service at the bottom of Production", () => {
  const failed = (service: string, after: string | undefined): StopFailedDeploy => ({
    label: "v0.1.0",
    service,
    sha: "6190a98",
    running: undefined,
    message: undefined,
    redeploy: after === undefined ? undefined : { service, sha: "6190a98", after },
  });
  const asked = (rows: ReadonlyArray<StopFailedDeploy>, notCreated = false) =>
    stopRunAgain(rows, notCreated)?.redeploys.map(({ service, after }) => `${service} ${after}`);
  expect([
    asked([failed("api", "1176"), failed("web", "1177")]),
    asked([failed("api", undefined), failed("web", "1177")]),
    asked([failed("api", undefined)]),
    asked([failed("api", "1176"), failed("web", "1177")], true),
    asked([]),
  ]).toEqual([["api 1176", "web 1177"], ["web 1177"], undefined, undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | ...(left || job.failedAt === undefined ? {} : againOf(job, job.sha)), → ...againOf(job, job.sha),
it("ZV-SKIPPED-AGAIN: A deploy HQ skipped because its code failed there before offers Run again of its service at its commit, and one skipped for what its commit lacks offers none; breaks: HQ says to run it again and nothing on the page does, or a press runs into the same missing setup", () => {
  const skipped = {
    id: "12",
    kind: "deploy",
    service: "web",
    sha: "a".repeat(40),
    state: "skipped",
    cause: "merge",
    ref: null,
    reason: "its deploy failed at 2026-12-19 10:00 UTC; Run again to retry",
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-12-19T10:05:00Z",
    endedAt: "2026-12-19T10:05:00Z",
    supersededBy: null,
  } as const;
  const age = () => "1 min ago";
  expect(jobOf({ ...skipped, failedAt: "2026-12-19T10:00:00Z" }, age)?.redeploy).toEqual({
    service: "web",
    sha: skipped.sha,
    after: "12",
  });
  const lacks = { ...skipped, reason: "zerops.yaml has no setup web" };
  expect(jobOf(lacks, age)).toEqual({
    state: "skipped",
    line: "aaaaaaa was skipped 1 min ago",
    reason: "zerops.yaml has no setup web",
  });
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | : `its deploy failed ${age(job.failedAt)}; Run again to retry`, → : reason,
it("ZV-SKIPPED-TIME: A skipped deploy says when its code failed there in the reader's own words for a time; breaks: the line shows HQ's UTC clock", () => {
  const job = {
    id: "12",
    kind: "deploy",
    service: "web",
    sha: "a".repeat(40),
    state: "skipped",
    cause: "merge",
    ref: null,
    reason: "its deploy failed at 2026-12-19 10:00 UTC; Run again to retry",
    failedAt: "2026-12-19T10:00:00Z",
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-12-19T10:05:00Z",
    endedAt: "2026-12-19T10:05:00Z",
    supersededBy: null,
  } as const;
  const age = (iso: string) => (iso === job.failedAt ? "6 min ago" : "1 min ago");
  expect(jobOf(job, age)).toMatchObject({
    line: "aaaaaaa was skipped 1 min ago",
    reason: "its deploy failed 6 min ago; Run again to retry",
  });
});

// witness: packages/client-runtime/src/zerops/serviceRun.ts | latest.state === "unknown" || → false ||
it("ZV-NEWWORD: A service whose newest deploy stands in a state newer than this build says so, offers no Run again and is not said to run another version than Mate last put there; breaks: the page offers to deploy over a deploy under way", () => {
  const job = {
    id: "12",
    kind: "deploy",
    service: "web",
    sha: "a".repeat(40),
    state: "unknown",
    cause: "merge",
    ref: null,
    reason: null,
    appVersionId: "v2",
    processId: null,
    requestedBy: null,
    at: "2026-12-19T10:05:00Z",
    endedAt: null,
    supersededBy: null,
  } as const;
  const live = { ...job, id: "11", state: "live", appVersionId: "v1" } as const;
  expect(jobOf(job, () => "1 min ago")).toEqual({
    state: "unknown",
    line: "aaaaaaa: How this deploy stands could not be read by this version of Mate. Reload to update it.",
    reason: undefined,
  });
  const service = { hostname: "web", activeVersionId: "v2" };
  expect(driftOf({ ...service, deploy: { latest: job, live } })).toBeUndefined();
  expect(driftOf({ ...service, deploy: { latest: live, live } })).toBeDefined();
});

// witness: packages/client-runtime/src/zerops/hq/environments.ts | [job.state, job.cause, job.deployKey, job.evidence?.nextActor].includes("unknown") → [job.state].includes("unknown")
it("ZV-NEWWORD-AGAIN: A deploy that ended and says a word newer than this build is said and offers no Run again; breaks: the page offers a press that word may forbid", () => {
  const job = {
    id: "12",
    kind: "deploy",
    service: "web",
    sha: "a".repeat(40),
    state: "refused",
    cause: "merge",
    ref: null,
    reason: "no key",
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-12-19T10:05:00Z",
    endedAt: "2026-12-19T10:06:00Z",
    supersededBy: null,
  } as const;
  const again = (over: Partial<HqJob>) => {
    const failed = failedDeployOf({ ...job, ...over });
    const rows = [{ hostname: "web", failed, runs: undefined, sha: undefined }];
    return stopFailedDeploys({ tier: "stage", rows, releases: [] }).map(
      ({ redeploy }) => redeploy !== undefined,
    );
  };
  expect([again({}), again({ cause: "unknown" }), again({ deployKey: "unknown" })]).toEqual([
    [true],
    [false],
    [false],
  ]);
  const evidence = { nextActor: "unknown" } as unknown as NonNullable<HqJob["evidence"]>;
  const unresolved = { ...job, state: "unresolved" } as const;
  expect(jobOf(unresolved, () => "")?.redeploy).toBeDefined();
  expect(jobOf({ ...unresolved, evidence }, () => "")?.redeploy).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | ...(left ? {} : againOf(job, job.sha)), → ...againOf(job, job.sha),
it("ZV-LEFT-UNRESOLVED: A deploy HQ could not follow, of a commit its Stage has left, is still said and offers no Run again; breaks: the page offers a press HQ refuses", () => {
  const job = {
    id: "12",
    kind: "deploy",
    service: "web",
    sha: "a".repeat(40),
    state: "unresolved",
    cause: "merge",
    ref: null,
    reason: null,
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-12-19T10:05:00Z",
    endedAt: "2026-12-19T10:05:00Z",
    supersededBy: null,
  } as const;
  const age = () => "1 min ago";
  expect(jobOf(job, age)?.redeploy).toBeDefined();
  expect(jobOf({ ...job, verifiedVersionId: "v1" }, age)).toBeUndefined();
  expect(jobOf(job, age, true)).toMatchObject({ state: "unresolved" });
  expect(jobOf(job, age, true)?.redeploy).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | jobState: state.deploy.latest.state, → jobState: undefined,
it("ZV-ROW-JOB-STATE: A service's row keeps how its newest job stands where it says nothing of it; breaks: a service Zerops lacks offers Add while nobody knows how its deploy ended", () => {
  const latest: HqJob = {
    id: "12",
    kind: "deploy",
    service: "web",
    sha: "a".repeat(40),
    state: "unresolved",
    cause: "merge",
    ref: null,
    reason: null,
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-12-19T10:05:00Z",
    endedAt: "2026-12-19T10:05:00Z",
    supersededBy: null,
    verifiedVersionId: "v1",
  };
  const [row] = serviceRows({
    environment: "Stage",
    services: [{ hostname: "web", repository: "shop", deploy: { latest, live: null } }],
    platform: { state: "unread", waitingFor: null },
    mainHead: undefined,
    routes: [],
    offers: [],
    nowMs: 0,
    age: () => "",
  });
  expect(row?.job).toBeUndefined();
  expect(row?.jobState).toBe("unresolved");
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | const creation = failed?.failure?.uncreated; → const creation = failed?.failure?.word === "failed" ? failed.failure.uncreated : null;
it("ZV-RELEASE-CREATION-UNKNOWN: An unresolved creation keeps every service that HQ tried to create", () => {
  const uncreated = {
    state: "unresolved",
    reason: "No answer",
    services: ["cache", "db"],
  } as const;
  const release = {
    ...current,
    standing: "not_known" as const,
    failure: { ...current.failure!, word: "not_known" as const, uncreated },
  };
  expect(
    releaseNotCreated({ tier: "production", releases: [release], services: [] }),
  ).toMatchObject({
    tag: current.tag,
    creation: uncreated,
  });
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | line: `${commit} queued`, reason }; → line: `${commit} queued`, reason: undefined };
it("ZV-QUEUED-WHY: A queued deploy's row says HQ's reason for the wait; breaks: a deploy Zerops does not answer for reads only as queued", () => {
  const job = {
    id: "12",
    kind: "deploy",
    service: "web",
    sha: "a".repeat(40),
    state: "queued",
    cause: "merge",
    ref: null,
    reason: "Zerops or Mate's Git is not answering; it is tried again.",
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-12-19T10:05:00Z",
    endedAt: null,
    supersededBy: null,
  } as const;
  expect(jobOf(job, () => "1 min ago")).toMatchObject({
    line: "aaaaaaa queued",
    reason: "Zerops or Mate's Git is not answering; it is tried again.",
  });
});

const failure = {
  id: "41",
  kind: "deploy",
  service: "web",
  sha: "a".repeat(40),
  state: "failed",
  cause: "release",
  ref: "v1.4.0",
  reason: "Build failed.",
  appVersionId: "v1",
  processId: "p1",
  requestedBy: null,
  at: "2026-12-19T10:05:00Z",
  endedAt: null,
  supersededBy: null,
  says: {
    word: "failed",
    label: "Deploy failed",
    line: "The service did not become ready.",
    tone: "danger",
    moving: false,
    since: null,
    seen: null,
  },
  turn: "author",
  may: [{ act: "ask-to-fix" }, { act: "open-log" }, { act: "run-again" }],
} as const;
const retry = { label: failure.ref, redeploys: [{ after: failure.id }] };
const ways = (job: WayOutFacts["job"], facts: Partial<WayOutFacts> = {}) =>
  failedDeployWayOut(wayOutInputOf({ ...FACTS, job, again: retry, log: true, ...facts }));

// witness: packages/client-runtime/src/zerops/hq/deployEnd.ts | entry.not === undefined → true
it("ZV-DEPLOY-MAY: The press answer and Navigation offer HQ's remedies in order and skip only invalid, unknown or withheld acts.", () => {
  const { kind, service, sha, state, processId, reason, says, turn, id } = failure;
  const outcome = {
    environment: "production",
    kind,
    service,
    sha,
    job: id,
    state,
    processId,
    behind: null,
    reason,
    says,
    turn,
  };
  for (const [may, expected] of [
    [failure.may, ["ask-to-fix", "open-log", "run-again"]],
    [
      [
        { act: "ask-to-fix", basis: "b" },
        { act: "open-log", not: 1 },
        { act: "future" },
        { act: "run-again", not: "held", line: "Wait." },
      ],
      ["ask-to-fix"],
    ],
  ] as const) {
    const answer = Schema.decodeUnknownSync(HqDeployAnswer)({
      jobs: [{ ...outcome, may }],
      note: null,
    });
    const job = Schema.decodeUnknownSync(HqNavigationJob)({ ...failure, may });
    for (const read of [{ ...answer.jobs[0]!, id }, job]) {
      expect.soft(ways(read).presses.map((press) => press.act)).toEqual(expected);
    }
  }
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | line: job.says.line, → line: job.reason ?? job.says.line,
it("ZV-ADDRESS-SAYS: An unknown build and a live version with an address problem show HQ's warning without offering another build.", () => {
  for (const [state, verified] of [
    ["unresolved", false],
    ["unresolved", true],
    ["live", true],
  ] as const) {
    const says = {
      ...failure.says,
      word: verified ? "subdomain_unknown" : "unknown",
      line: verified ? "The code runs. Check its address." : "Check the build in Zerops.",
      tone: "warning",
    } as const;
    const job = {
      ...failure,
      state,
      verifiedVersionId: verified ? "v1" : null,
      says,
      may: [],
    } as const;
    expect(deployStand(job)).toBe(verified ? "live" : "unknown");
    expect(failedDeployOf(job)).toBeUndefined();
    expect(jobOf(job, () => "")?.line).toBe(says.line);
    expect(jobOf(job, () => "")?.redeploy).toBeUndefined();
    expect(
      environmentRowDisplay({
        name: "Stage",
        tier: "stage",
        sources: ["main"],
        services: [{ hostname: "web", deploy: { latest: job, live: verified ? job : null } }],
      }).tone,
    ).toBe("neutral");
  }
});

// witness: packages/client-runtime/src/zerops/hq/deployEnd.ts | job.says?.line.trim() || job.reason?.trim() || undefined → job.reason?.trim() || undefined
it("ZV-DEPLOY-WHY: A deploy's cause is HQ's sentence, its bare reason only without one, and a plain live deploy has none to say; breaks: a row prints a machine's reason beside HQ's sentence, or a running service carries a warning line.", () => {
  expect(deployWhy(failure)).toBe(failure.says.line);
  expect(deployWhy({ ...failure, says: { ...failure.says, line: " " } })).toBe("Build failed.");
  expect(deployWhy({ says: undefined, reason: null })).toBeUndefined();
  const well = {
    ...failure,
    state: "live",
    verifiedVersionId: "v1",
    says: { ...failure.says, line: "Runs.", tone: "success" },
    may: [],
  } as const;
  expect(jobOf(well, () => "")?.line).not.toBe("Runs.");
});

// witness: packages/client-runtime/src/zerops/flow/wayOut.ts | for (const act of acts) → for (const act of [...acts].reverse())
it("ZV-WAY-SAYS: A readiness failure, a platform failure and a build that never started keep HQ's ordered remedies.", () => {
  for (const [word, may] of [
    ["failed", failure.may],
    ["failed", [{ act: "run-again" }]],
    ["not-built", [{ act: "run-again" }]],
  ] as const) {
    const job = { ...failure, says: { ...failure.says, word }, may };
    expect(ways(job).presses.map((press) => press.act)).toEqual(may.map(({ act }) => act));
    expect(failedDeployOf(job)?.message).toBe(job.says.line);
  }
});

// witness: packages/client-runtime/src/zerops/flow/wayOut.ts | if (!input.log) continue; → if (input.log) continue;
it("ZV-WAY-RIGHTS: A remedy requires the reader's rights, an idle place and the actual log, personal Mate or release offer.", () => {
  const job = {
    ...failure,
    may: [...failure.may, { act: "review-next" }, { act: "release-again" }, { act: "future" }],
  };
  expect(ways(job, { deploying: true }).presses).toEqual([]);
  expect(
    ways(job, { mayRunAgain: false, runAgainHeld: "Owner", fixer: false, log: false }),
  ).toEqual({ presses: [], heldBy: "Owner" });
  expect(ways(job, { fixer: false, log: false, goOn: "review-next" }).presses).toEqual([
    { act: "run-again", look: "primary" },
    { act: "review-next", look: "quiet" },
  ]);
  const key = { ...FACTS.key, keyInvalid: true };
  expect(ways(job, { key, mayRenewKey: false }).presses).toEqual([]);
  expect(ways(job, { key }).presses).toEqual([{ act: "renew-key", look: "primary" }]);
});

// witness: packages/client-runtime/src/zerops/flow/wayOut.ts | after === facts.job?.id → after !== undefined
it("ZV-WAY-OLD-JOB: An old offer cannot retry a replacement job, a commit the Stage left or a remade service with no current offer.", () => {
  const old = { ...failure, may: [{ act: "run-again" }] };
  expect(ways(old, { again: { ...retry, redeploys: [{ after: "42" }] } }).presses).toEqual([]);
  expect(ways(old, { again: undefined }).presses).toEqual([]);
  expect(jobOf({ ...old, state: "unresolved", left: true }, () => "")?.redeploy).toBeUndefined();
  const live = { ...old, state: "live", may: [] } as const;
  expect(
    driftOf({
      hostname: "web",
      activeVersionId: null,
      deploy: { latest: live, live },
    })?.redeploy,
  ).toBeUndefined();
  // A deploy an older one runs in place of: HQ lets Run again put it back.
  const displaced = { ...live, may: [{ act: "run-again" }] } as const;
  expect(
    driftOf({
      hostname: "web",
      activeVersionId: "older",
      deploy: { latest: displaced, live: displaced },
    })?.redeploy,
  ).toEqual({ service: "web", sha: displaced.sha, after: displaced.id });
});

const downWayOut = (input: Partial<Input>, fixer: boolean) =>
  placeWayOut(failedDeployWayOut({ ...CODE, log: false, fixer, ...input }), {
    down: true,
    fixer,
  }).presses.map(({ act, look }) => `${act} ${look}`);

// witness: packages/client-runtime/src/zerops/flow/wayOut.ts | if (press.act === "ask-to-fix") return []; → if (press.act === "open-log") return [];
it("ZV-WAY-OUT-DOWN-ONCE: A place that is down asks the person's own Mate first and once; breaks: a place down beside a failed deploy shows Ask to fix twice", () => {
  expect(downWayOut({}, true)).toEqual(["ask-to-fix primary", "run-again quiet"]);
});

// witness: packages/client-runtime/src/zerops/flow/wayOut.ts | press.look === "primary" ? { ...press, look: "secondary" } : press → press
it("ZV-WAY-OUT-DOWN: A place that is down keeps the failed deploy's one Run again or its key's renewal beside the ask to the person's own Mate, quieter; without a Mate the failure's own press leads; breaks: a place down beside a failed deploy hides Run again, or shows two loud presses", () => {
  const out = downWayOut;
  expect(out({ keyGap: { mayRenew: true } }, true)).toEqual([
    "ask-to-fix primary",
    "renew-key secondary",
  ]);
  expect(out({ cause: "deploy_not_built" }, true)).toEqual([
    "ask-to-fix primary",
    "run-again secondary",
  ]);
  expect(out({}, false)).toEqual(["run-again primary"]);
  const up = failedDeployWayOut(CODE);
  expect(placeWayOut(up, { down: false, fixer: true })).toBe(up);
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | row.drift.redeploy.after === first?.redeploy?.after → false
it("ZV-AGAIN-ONCE: One failed deploy over a version changed by hand is asked again from the verdict alone, and a service changed by hand with no failed deploy keeps its own press; breaks: the page shows two presses that ask for the same deploy", () => {
  const redeploy = { service: "web", sha: "6190a98", after: "42" };
  const row = { hostname: "web", drift: { line: "web runs v2", redeploy } } as StopServiceRow;
  const failed = { service: "web", redeploy } as StopFailedDeploy;
  const offers = (rows: ReadonlyArray<StopFailedDeploy>) =>
    rowsRunningAgain([row], rows).map(({ drift }) => drift);
  expect(offers([failed])).toEqual([{ line: "web runs v2", redeploy: undefined }]);
  expect(offers([])).toEqual([row.drift]);
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | again.length < 2 → failed.length < 2
it("ZV-AGAIN-ONE-OF-TWO: Of two failed services the one HQ still lets run again is asked from the verdict alone, and two such are asked from their own rows too; breaks: the page shows two presses that ask for the same deploy", () => {
  const part = (service: string, after?: string) =>
    ({
      service,
      ...(after === undefined ? {} : { redeploy: { service, sha: "6190a98", after } }),
    }) as StopFailedDeploy;
  const rows = ["api", "web"].map((hostname) => ({ hostname, job: {} }) as StopServiceRow);
  const offered = (failed: ReadonlyArray<StopFailedDeploy>) =>
    rowsRunningAgain(rows, failed).flatMap(({ job }) => job?.redeploy?.service ?? []);
  expect(offered([part("api"), part("web", "42")])).toEqual([]);
  expect(offered([part("api", "41"), part("web", "42")])).toEqual(["api", "web"]);
});

const commit = "b".repeat(40);
const productionRow = (tag: string, last: boolean, job: string) =>
  releaseRow(
    {
      tag,
      verdict: "approved",
      standing: "failed",
      detail: undefined,
      line: "",
      entries: [{ service: "api", commit }],
      effects: [],
      tags: [],
      taggedAt: "2026-12-01T10:00:00Z",
      parts: [{ service: "api", word: "failed", why: "build failed", job }],
      failure: {
        word: "failed",
        at: null,
        why: null,
        failed: ["api"],
        uncreated: null,
        over: false,
        last,
        parts: [{ service: "api", why: "build failed" }],
      },
    },
    undefined,
  );

const previous = productionRow("v0.2.0", false, "41");
const current = productionRow("v0.3.0", true, "42");
const deploys = (releases: readonly FlowReleaseRow[], jobId?: string) =>
  stopFailedDeploys({
    tier: "production",
    releases,
    rows: [
      {
        hostname: "api",
        sha: undefined,
        runs: undefined,
        failed:
          jobId === undefined
            ? undefined
            : {
                job: { ...failure, service: "api", id: jobId, may: [{ act: "run-again" }] },
                sha: commit,
                message: undefined,
              },
      },
    ],
  });

// witness: packages/client-runtime/src/zerops/release.ts | failure?.last === true → failure?.last === false
it("ZV-LAST-FAILURE: Production names the release the project names", () => {
  expect
    .soft(deploys([current, previous]))
    .toMatchObject([{ label: "v0.3.0", message: "build failed" }]);
  const unknown = {
    ...current,
    standing: "not_known" as const,
    failedEntries: [],
    failure: { ...current.failure!, word: "not_known" as const, failed: [] },
  };
  expect(deploys([unknown, previous], "41")).toEqual([]);
  expect(deploys([previous], "41")).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | record.job.id === job && →
it("ZV-AGAIN-JOB: An older job at the same commit gives no Run again for this release", () => {
  expect(stopRunAgain(deploys([current, previous], "41"), false)).toBeUndefined();
  expect(stopRunAgain(deploys([current, previous], "42"), false)?.redeploys).toEqual([
    { service: "api", sha: commit, after: "42" },
  ]);
});
