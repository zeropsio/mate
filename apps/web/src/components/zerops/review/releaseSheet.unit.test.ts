import { expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement, type ComponentProps } from "react";
import * as Schema from "effect/Schema";
import {
  canonicalEnvironmentRowInputsOf,
  effectsWithReasons,
  releaseOutcomeOf,
  rollbackReads,
  type FlowReleaseRow,
  type GitDelivery,
  type ReleaseOutcome,
} from "@t3tools/client-runtime/zerops";
import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { HqNavigationEnvironment } from "@t3tools/shared/hqStream";
import {
  ReleaseServicePlan,
  RollbackPlan,
  type HqGitReleasePreflight,
  type ReleaseRollout,
} from "@t3tools/shared/hqRelease";
import type { HqJob } from "@t3tools/client-runtime/zerops/hq";
import { processSteps } from "@t3tools/client-runtime/zerops/work/processSteps";
import { rolloutStepsOf } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { PLANT_ROWS } from "~/design/release-review.fixtures";
import { rollbackCommitFacts } from "../../../design/rollback.fixtures";
import {
  pressedEffects,
  releaseEffectsSaid,
  releaseProcessOf,
  releaseTagsSaid,
  rollbackEffectsSaid,
  rollbackPlanAsked,
  releaseSheetOffers,
  releaseStopReason,
  releaseStoppedWords,
  stoppedPressOf,
  untoldSaid,
  type ReleaseSheetServicePlan,
  valuesAdded,
} from "~/zerops/releaseSheet.logic";
import { ReleaseEffectsSaid } from "./ReleaseEffects";
import { ReleaseReviewView, RollbackReviewView } from "./ZeropsReleaseReview.tsx";

const decodePlan = Schema.decodeUnknownSync(ReleaseServicePlan);
const decodeRollback = Schema.decodeUnknownSync(RollbackPlan);

/** What a reviewed plan's sheet says before its press. */
const planSaid = (plan: ReleaseSheetServicePlan | undefined) => releaseEffectsSaid({ plan }).lines;

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | onStage.went > 0 → onStage.went > 1
it("RV-STAGEHISTORY: A ready release lists how many changes went on Stage when only their past deployment is known; breaks: the sheet omits the Stage history of a single change", () => {
  const noop = () => {};
  for (const [marks, history] of [
    [["went-on-stage"], ["It went on Stage"]],
    [["went-on-stage", "none"], ["1 of 2 changes went on Stage"]],
    [["none"], []],
    [["on-stage"], []],
  ] as const) {
    const sheet = createElement(ReleaseReviewView, {
      project: { name: undefined, board: 0, onProject: noop, onBoard: noop, onAccess: undefined },
      reader: { person: { id: "you", name: "You" }, now: 0, clock: () => "" },
      tag: "v0.4.2",
      gate: { allowed: true },
      permission: { allowed: true },
      rows: marks.map((stage, index) => ({ ...PLANT_ROWS[index]!, stage })),
      untold: [],
      hasStage: true,
      services: ["web"],
      replaces: { kind: "release", tag: "v0.4.1" },
      outcome: { kind: "offered" },
      press: { kind: "idle" },
      releasePress: { kind: "ready" },
      fixer: undefined,
      now: 0,
      onRelease: noop,
      onFix: noop,
      onClose: noop,
    });
    expect(renderToStaticMarkup(sheet).match(/[^<>]*went on Stage/gu) ?? [], marks.join()).toEqual(
      history,
    );
  }
});

/** The roll back's sheet as it is offered, its plan as `plan` stands. */
function rollbackMarkup(
  plan: Parameters<typeof rollbackEffectsSaid>[0],
  untold: string[] = [],
  outcome: ComponentProps<typeof RollbackReviewView>["outcome"] = { kind: "offered" },
): string {
  const empty = { state: "known", rows: [], count: 0, atLeast: false } as const;
  const entries = untold.map((service) => ({ service, commit: "a".repeat(40) }));
  const effects = rollbackEffectsSaid(plan, entries);
  const comparison = rollbackReads({
    productionRepositories: new Map(untold.map((service) => [service, service])),
    entries: effects.entries ?? [],
    running: new Map(),
  });
  const view = createElement(RollbackReviewView, {
    ...rollbackCommitFacts,
    effects,
    onRetryPlan: () => {},
    leaving: empty,
    comingBack: empty,
    nextTag: "v0.1.58",
    project: {
      name: "Fernwood",
      board: 0,
      onProject: () => {},
      onBoard: () => {},
      onAccess: () => {},
    },
    untold: comparison.untold,
    permission: { allowed: true },
    press: { kind: "idle" },
    outcome,
    reader: { person: { id: "dana", name: "Dana" }, now: 0, clock: () => "" },
    now: 0,
    onClose: () => {},
    onRollBack: () => {},
  });
  return renderToStaticMarkup(view);
}

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | props.replaces.kind === "release" && !delivered → props.replaces.kind === "release"
it("RV-ROLLED-BACK: A roll back names the version Production runs until it went live, and no longer then; breaks: beside Rolled back to v1.0.9 the sheet still says Production runs v1.0.10", () => {
  const plan = { state: "reading" } as const;
  expect(rollbackMarkup(plan)).toContain("Production runs v");
  const live = rollbackMarkup(plan, [], { kind: "released", at: "2026-12-06T16:40:00Z" });
  expect(live).not.toContain("Production runs v");
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | plan?.byHand ?? [] → plan?.byHand?.slice(0, 1) ?? []
it("RV-HAND-LINE: Before the slide each service that runs a version put there by hand says which tag replaces it or that Roll back leaves it alone", () => {
  const api = { service: "api", serviceId: "a", activeVersionId: "v1" };
  const web = { service: "web", serviceId: "w", activeVersionId: "v2" };
  const review = (tag: string, byHand: readonly (typeof api)[]) => {
    const plan = decodePlan({
      hash: "b".repeat(64),
      vault: { state: "known", gaps: [] },
      operations: byHand.map(({ service }) => ({ kind: "deploy", service, sha: "a".repeat(40) })),
      tags: [],
      byHand,
    });
    return renderToStaticMarkup(
      createElement(ReleaseEffectsSaid, { effects: releaseEffectsSaid({ plan, tag }) }),
    );
  };
  const prepared = review("v1.0.0", [api, web]);
  for (const service of ["api", "web"]) {
    expect(prepared).toContain(
      `${service} runs a version put there by hand. This release replaces it with v1.0.0.`,
    );
  }
  const edited = review("v1.0.1", [web]);
  expect(edited).toContain(
    "web runs a version put there by hand. This release replaces it with v1.0.1.",
  );
  expect(edited).not.toContain("api");
  expect(review("v1.0.1", [])).not.toContain("by hand");
  const rollback = rollbackMarkup({
    state: "known",
    plan: { basis: "rb1.x", operations: [], containers: [], leftByHand: ["api"] },
  });
  const leaves = rollback.indexOf("Roll back leaves api on the version put there by hand.");
  expect(leaves).toBeGreaterThan(-1);
  expect(leaves).toBeLessThan(rollback.indexOf("slide to roll back to"));
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | const stops = tag === undefined ? [] : (plan?.stops ?? []); → const stops: string[] = [];
it("RV-STOPS: Before the slide a release and a roll back name each running service they stop; breaks: a person rolls back and loses a running service nobody named", () => {
  const plan = decodePlan({
    hash: "b".repeat(64),
    vault: { state: "known", gaps: [] },
    operations: [],
    tags: [],
    stops: ["cache", "worker"],
  });
  const release = renderToStaticMarkup(
    createElement(ReleaseEffectsSaid, { effects: releaseEffectsSaid({ plan, tag: "v1.0.0" }) }),
  );
  expect(release).toContain("This release stops cache.");
  expect(release).toContain("This release stops worker.");
  const rollback = rollbackMarkup({
    state: "known",
    plan: decodeRollback({ basis: "rb1.x", operations: [], containers: [], stops: ["cache"] }),
  });
  const stops = rollback.indexOf("Roll back stops cache.");
  expect(stops).toBeGreaterThan(-1);
  expect(stops).toBeLessThan(rollback.indexOf("slide to roll back to"));
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | entries?.filter(({ service }) => !plan?.leftByHand?.includes(service)) → entries
it("RV-HAND-COMPARE: Roll back promises a version only for services it changes when their running commits are unknown", () => {
  const plan = {
    state: "known",
    plan: { basis: "rb1.x", operations: [], containers: [], leftByHand: ["api"] },
  } as const;
  const kept = rollbackMarkup(plan, ["api"]);
  expect(kept).toContain("Roll back leaves api on the version put there by hand.");
  expect(kept).not.toContain("the roll back puts");
  expect(rollbackMarkup(plan, ["api", "app"])).toContain("app runs a version no release made");
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | const effects = releaseEffectsSaid({ plan }); → const effects = releaseEffectsSaid({ plan: undefined });
it("RV-ROLLBACKCOUNT: A roll back's sheet says before its press how many containers each service it turns will have, in a release's words, and that it couldn't be read where HQ's plan failed; breaks: going back to an older release drops the app from 2 to 4 containers to 1 and nothing on the sheet says so", () => {
  const said = rollbackMarkup({
    state: "known",
    plan: {
      basis: "rb1.x",
      operations: [
        {
          kind: "settings",
          service: "app",
          changes: [
            { field: "minContainers", from: 2, to: 1 },
            { field: "maxContainers", from: 4, to: 1 },
          ],
          line: "one",
        },
      ],
      containers: [
        { service: "app", containers: "one", because: "it keeps uploads on its own disk" },
        { service: "api", containers: "several" },
      ],
    },
  });
  expect(said).toContain("app: 2 to 4 containers → 1, because it keeps uploads on its own disk.");
  expect(said).not.toContain("api:");
  const failed = rollbackMarkup({ state: "failed" });
  expect(failed).toContain("Can&#x27;t read what it would change.");
  expect(failed).toContain("Retry");
  expect(failed).toContain('aria-disabled="true"');
  expect(rollbackMarkup({ state: "reading" })).toContain('aria-disabled="true"');
  expect(said).not.toContain('aria-disabled="true"');
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | input.allowed === true && !input.pressed → input.allowed !== null && !input.pressed
it("RV-ROLLBACKASKED: A roll back's plan is asked of HQ only while its sheet offers the reader its press, and again once production runs another release; breaks: a page asks HQ to read production and its code for a roll back nobody is offered", () => {
  const rollback = { orgId: "org", appId: "shop", tag: "v0.1.55", live: "v0.1.57" };
  const offered = { rollback, allowed: true, pressed: false, followed: undefined };
  expect(rollbackPlanAsked(offered)).toEqual(rollback);
  for (const withheld of [
    { allowed: false },
    { allowed: undefined },
    { pressed: true },
    { followed: "v0.1.58" },
    { rollback: { ...rollback, orgId: null } },
  ])
    expect(rollbackPlanAsked({ ...offered, ...withheld })).toBeNull();
  const moved = { ...rollback, live: "v0.1.58" };
  expect(rollbackPlanAsked({ ...offered, rollback: moved })).toEqual(moved);
});

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx |         props.live === undefined ? { kind: "unnamed" } : { kind: "release", tag: props.live } →         props.live === undefined ? { kind: "unnamed" } : { kind: "release", tag: props.where[0]?.line ?? props.live }
it("RV23: A rollback sheet puts the target commits under Where so its head and steps name only versions; breaks: the sheet's head names a commit beside the version it goes back to", () => {
  const markup = rollbackMarkup({ state: "reading" });
  // The card's folds (what leaves, what comes back, Where) follow its head.
  const end = markup.indexOf('data-slot="collapsible"');
  const head = markup.slice(0, end);
  const folds = markup.slice(end);
  expect(head).toContain("v0.1.57");
  expect(head).not.toContain("7e1c0d2");
  expect(folds).toContain("7e1c0d2");
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | const { services } = failure; → const services = tagged.entries.map((entry) => entry.service);
it("RV45: One release stopped at a service's deploy names that service and HQ's words for it alike in its review and on the step its sheet stands failed at; breaks: the review blames every service the release deploys while its steps name the one that failed", () => {
  const tag = "v0.4.2";
  const sha = "3f9c1b2a".repeat(5);
  const words = "Health check: no answer after 60 s";
  const api: HqJob = {
    id: "job-api",
    kind: "deploy",
    service: "api",
    sha,
    state: "failed",
    cause: "release",
    ref: tag,
    reason: words,
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-12-06T16:38:00Z",
    endedAt: "2026-12-06T16:39:44Z",
    supersededBy: null,
  };
  const web: HqJob = { ...api, id: "job-web", service: "web", state: "live", reason: null };
  const release: FlowReleaseRow = {
    effects: [],
    tags: [],
    tag,
    verdict: "approved",
    detail: undefined,
    line: "",
    entries: [
      { service: "web", commit: sha },
      { service: "api", commit: sha },
    ],
    taggedAt: "2026-12-06T16:37:30Z",
    standing: "failed",
    standingAt: "2026-12-06T16:39:44Z",
    parts: [
      { service: "web", word: "live", why: null, job: "job-web" },
      { service: "api", word: "failed", why: words, job: "job-api" },
    ],
    failure: {
      word: "failed",
      at: "2026-12-06T16:39:44Z",
      why: words,
      parts: [{ service: "api", why: words }],
      failed: ["api"],
      uncreated: null,
      over: false,
      last: true,
    },
    word: "",
    rollBack: false,
    failedEntries: [{ service: "api", commit: sha }],
  };
  const rollout: ReleaseRollout = {
    id: "rollout-1",
    tag,
    standing: {
      word: "failed",
      at: api.endedAt,
      why: words,
      parts: [{ service: "api", word: "failed", why: words, job: api.id }],
    },
    leftOut: [],
    steps: [
      { name: "build", state: "done", at: null },
      { name: "deploy", state: "failed", at: api.endedAt },
      { name: "check", state: "next", at: null },
      { name: "live", state: "next", at: null },
    ],
    requestedBy: "user-1",
    jobs: [],
  };
  const outcome = releaseOutcomeOf({
    tagged: release,
    releasing: true,
    pressing: false,
    tag,
    clockMs: Date.parse("2026-12-06T16:40:00Z"),
  });
  const steps = rolloutStepsOf(rollout, tag) ?? [];
  const why = releaseStopReason({
    creation: undefined,
    deploys: [web, api].map((job) => ({
      service: job.service ?? "",
      state: job.state,
      reason: job.reason ?? undefined,
      at: job.at,
      endedAt: job.endedAt,
    })),
  });
  const dana = { id: "dana", name: "Dana" };
  const sheet = processSteps(
    releaseProcessOf({
      tag,
      outcome,
      replaces: { kind: "release", tag: "v0.4.1" },
      steps,
      released: { by: dana, at: release.taggedAt },
      mayRelease: true,
      failedPresses: [{ act: "run-again", label: "Run again", look: "primary" }],
      why: why?.reason,
    }),
    { person: dana, now: 0, clock: () => "" },
  );
  expect(outcome).toMatchObject({ kind: "failed", services: ["api"], error: words });
  expect(
    sheet.steps.flatMap((step) =>
      step.kind === "person"
        ? [[step.key, step.cause]]
        : step.kind === "step" && step.mark === "failed"
          ? [[step.key]]
          : [],
    ),
  ).toEqual([["deploy", words]]);
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts | ...(job.deployKey === undefined ? {} : { deployKey: job.deployKey }), → ...{},
it("RV-DEPLOY-KEY: A release stopped in production on its deploy key is told so by the key HQ's job names, its creation's or its deploy's, and never by HQ's words alone; breaks: the release sheet offers no Renew for a key renewing repairs, or offers it where renewing changes nothing", () => {
  const said =
    "acme-production's deploy token reaches more than its project; renew it in Zerops Mate";
  const creation: HqJob = {
    id: "job-create",
    kind: "delta",
    service: null,
    sha: null,
    state: "refused",
    cause: "release",
    ref: "v0.1.57",
    reason: said,
    deployKey: "widened",
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-12-10T20:00:00Z",
    endedAt: "2026-12-10T20:00:01Z",
    supersededBy: null,
    services: ["cache"],
  };
  const environment: HqNavigationEnvironment = {
    id: HqEnvironmentId.make("production"),
    target: { kind: "zerops", projectId: ProjectId.make("project") },
    tier: "production",
    name: "acme-production",
    sources: ["release"],
    order: 1,
    keyHeld: true,
    keyInvalid: false,
    jobs: [creation],
    release: null,
    birth: null,
  };
  const creationOf = (job: HqJob) =>
    canonicalEnvironmentRowInputsOf({
      environments: [{ ...environment, jobs: [job] }],
      projectNames: new Map(),
      services: [],
      versions: new Map(),
    })[0]?.releaseCreations?.[0];
  const unseen = creationOf({ ...creation, state: "unresolved" });
  const stop = releaseStopReason({ creation: unseen, deploys: [] });
  expect(stop).toEqual({
    reason: "It isn't known how this deploy ended. Check it in Platform, or run it again.",
    deployKey: "widened",
  });
  const dana = { id: "dana", name: "Dana" };
  const sheet = processSteps(
    releaseProcessOf({
      tag: "v0.1.57",
      outcome: { kind: "stalled", at: creation.endedAt ?? undefined },
      replaces: { kind: "release", tag: "v0.1.56" },
      steps: [{ name: "build", state: "failed", at: creation.endedAt }],
      released: { by: dana, at: creation.at },
      mayRelease: true,
      failedPresses: [{ act: "release-again", label: "Release again", look: "primary" }],
      creation: unseen,
      why: stop?.reason,
    }),
    { person: dana, now: 0, clock: () => "" },
  );
  expect(sheet.steps.find(({ key }) => key === "build")).toMatchObject({
    kind: "step",
    mark: "waiting",
    cause: stop?.reason,
    asks: true,
  });
  const { deployKey: _named, ...unnamed } = creation;
  const deploy = (deployKey?: HqJob["deployKey"]) => ({
    service: "app",
    state: "refused" as const,
    reason: said,
    ...(deployKey === undefined ? {} : { deployKey }),
    at: creation.at,
    endedAt: creation.endedAt,
  });
  const failed = { ...deploy(), service: "api", state: "failed" as const, reason: "Build failed" };

  expect(releaseStopReason({ creation: creationOf(creation), deploys: [] })?.deployKey).toBe(
    "widened",
  );
  expect(
    releaseStopReason({ creation: creationOf(unnamed), deploys: [] })?.deployKey,
  ).toBeUndefined();
  expect(
    releaseStopReason({ creation: undefined, deploys: [deploy("dead"), failed] })?.deployKey,
  ).toBe("dead");
  expect(
    releaseStopReason({ creation: undefined, deploys: [deploy(), failed] })?.deployKey,
  ).toBeUndefined();
  expect(
    releaseStopReason({ creation: undefined, deploys: [failed, deploy("dead")] })?.deployKey,
  ).toBeUndefined();
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | (outcome.error ?? job ?? outcome.detail) → (outcome.error ?? outcome.detail)
it('RV-STOPPEDWHY: A stopped release says HQ\'s word on it, else what its stopped deploy says, else only that it failed; breaks: a release whose deploy Zerops refused says "The deploy of app failed" and hides the refusal', () => {
  const refused = {
    creation: undefined,
    deploys: [
      {
        service: "app",
        state: "refused" as const,
        reason: "Zerops did not answer: timeout.",
        at: "2026-12-06T16:40:00Z",
        endedAt: "2026-12-06T16:41:00Z",
      },
    ],
  };
  const failed = { kind: "failed", detail: "The deploy of app failed", services: ["app"] } as const;

  expect(releaseStoppedWords({ ...failed, error: "Health check failed" }, refused)).toBe(
    "Health check failed",
  );
  expect(releaseStoppedWords(failed, refused)).toBe("Zerops did not answer: timeout.");
  expect(releaseStoppedWords(failed, undefined)).toBe("The deploy of app failed");
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |   const pressed = input.press === "running" || input.press === "done"; →   const pressed = input.press === "running";
it("RV-OFFERS: A release sheet offers another version only until its press, shows a roll back the reader may not make without steps, and offers Roll back… under a live release with an earlier one to go back to; breaks: a release pressed and on its way shows its version field, red, or a roll back the reader may not make shows steps none of which would run", () => {
  const version = { changing: false, invalid: false };
  const cases = [
    [
      { kind: "release", outcome: "offered", press: "idle", allowed: true, version },
      { steps: true, version: "another", rollBackOffer: false, reviewAgain: false },
    ],
    [
      {
        kind: "release",
        outcome: "offered",
        press: "idle",
        allowed: true,
        version: { changing: false, invalid: true },
      },
      { steps: true, version: "field", rollBackOffer: false, reviewAgain: false },
    ],
    [
      {
        kind: "release",
        outcome: "offered",
        press: "done",
        allowed: true,
        version: { changing: true, invalid: true },
      },
      { steps: true, version: null, rollBackOffer: false, reviewAgain: false },
    ],
    [
      { kind: "release", outcome: "offered", press: "running", allowed: true, version },
      { steps: true, version: null, rollBackOffer: false, reviewAgain: false },
    ],
    [
      { kind: "release", outcome: "releasing", press: "done", allowed: true, version },
      { steps: true, version: null, rollBackOffer: false, reviewAgain: false },
    ],
    [
      { kind: "release", outcome: "released", press: "done", allowed: true, rollBackTo: "v0.1.0" },
      { steps: true, version: null, rollBackOffer: true, reviewAgain: false },
    ],
    [
      { kind: "release", outcome: "released", press: "idle", allowed: true },
      { steps: true, version: null, rollBackOffer: false, reviewAgain: false },
    ],
    [
      { kind: "rollback", outcome: "offered", press: "idle", allowed: false },
      { steps: false, version: null, rollBackOffer: false, reviewAgain: false },
    ],
    [
      { kind: "rollback", outcome: "offered", press: "idle", allowed: true },
      { steps: true, version: null, rollBackOffer: false, reviewAgain: false },
    ],
    [
      { kind: "rollback", outcome: "released", press: "done", allowed: false },
      { steps: true, version: null, rollBackOffer: false, reviewAgain: false },
    ],
  ] as const;
  for (const [input, offers] of cases) expect(releaseSheetOffers(input)).toEqual(offers);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |       input.kind === "release" && input.press === "refused" && movedSinceRead(input.refusal), →       false,
it("RV-REVIEW-AGAIN: A release press HQ refused because what goes out moved since it was read offers Review again beside its words, on a Zerops or a Git production alike, and no other refusal does; breaks: the sheet tells the person to review it again with no press that does", () => {
  const refused = (refusal: string | undefined) =>
    releaseSheetOffers({
      kind: "release",
      outcome: "offered",
      press: "refused",
      allowed: true,
      refusal,
    }).reviewAgain;
  expect({
    candidate_moved: refused("candidate_moved"),
    group_moved: refused("group_moved"),
    release_setup_missing: refused("release_setup_missing"),
    unnamed: refused(undefined),
    idle: releaseSheetOffers({
      kind: "release",
      outcome: "offered",
      press: "idle",
      allowed: true,
      refusal: "candidate_moved",
    }).reviewAgain,
  }).toEqual({
    candidate_moved: true,
    group_moved: true,
    release_setup_missing: false,
    unnamed: false,
    idle: false,
  });
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | write.kind === "saved" && write.empty !== true ? [key] : [] → write.kind !== "saved" ? [key] : []
it("RV-VALUES-ADDED: A release under way says under its first step the values that were added to production's vault for it, by key, and never one whose write failed; breaks: what a person added before the press vanishes once the release runs, or a value production still lacks is said as added", () => {
  const value = (key: string, write: { kind: "saved" } | { kind: "failed"; words: string }) => ({
    id: key,
    key,
    holder: null,
    readers: ["app"],
    write,
  });
  const dana = { id: "dana", name: "Dana" };
  const [first] = processSteps(
    releaseProcessOf({
      tag: "v0.4.2",
      outcome: { kind: "releasing" },
      replaces: { kind: "release", tag: "v0.4.1" },
      steps: [],
      released: { by: dana, at: "2026-12-06T16:38:00Z" },
      mayRelease: true,
      failedPresses: [],
      why: undefined,
      added: valuesAdded([
        value("AUTH_SECRET", { kind: "saved" }),
        value("SMTP_PASSWORD", { kind: "failed", words: "Zerops did not take it" }),
      ]),
    }),
    { person: dana, now: 0, clock: () => "" },
  ).steps;
  const named = first?.kind === "step" ? (first.note ?? []) : [];
  expect(named.flatMap((word) => (typeof word === "string" ? [] : [word.code]))).toEqual([
    "AUTH_SECRET",
  ]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |       : input.failedPresses.some(({ act }) => act !== "open-log") →       : input.failedPresses.length > 0
it("RV-FAILED-WHOSE: A failed release's step is the reader's where they may act on it; whoever may only open its log reads a plain failed step with the log's press; breaks: the one who asked for a release reads its failure as theirs to fix", () => {
  const dana = { id: "dana", name: "Dana" };
  const deploy = (act: "open-log" | "run-again") =>
    processSteps(
      releaseProcessOf({
        tag: "v0.4.2",
        outcome: { kind: "failed", services: ["api"], error: "build command failed" },
        replaces: { kind: "release", tag: "v0.4.1" },
        steps: [{ name: "deploy", state: "failed", at: null }],
        released: { by: { id: "karlos", name: "Karlos" }, at: "2026-12-06T16:38:00Z" },
        mayRelease: false,
        failedPresses: [{ act, label: act, look: "secondary" }],
        why: "build command failed",
      }),
      { person: dana, now: 0, clock: () => "" },
    ).steps.find(({ key }) => key === "deploy");
  expect(deploy("run-again")).toMatchObject({ kind: "person", person: dana });
  expect(deploy("open-log")).toMatchObject({
    kind: "step",
    mark: "failed",
    presses: [{ act: "open-log" }],
  });
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |         : wentOut(outcome) →         : outcome.kind === "released"
it("RV-WAS-LIVE-SHEET: The sheet of a release that was live and a newer one followed says it went live, as one production runs does; breaks: once a newer release lands, the sheet of the one that did go live reads it failed", () => {
  const process = (outcome: Parameters<typeof releaseProcessOf>[0]["outcome"]) =>
    releaseProcessOf({
      tag: "v0.4.2",
      outcome,
      replaces: { kind: "release", tag: "v0.4.1" },
      steps: [],
      released: { by: { id: "dana", name: "Dana" }, at: "2026-12-06T16:38:00Z" },
      mayRelease: true,
      failedPresses: [],
      why: undefined,
    }).at;
  expect([
    process({ kind: "superseded", by: "v0.4.3", live: "v0.4.3" }),
    process({ kind: "released", at: "2026-12-06T16:40:00Z" }),
    process({ kind: "stalled", at: undefined }),
  ]).toEqual(["live", "live", "failed"]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |   if (!stopped || (!input.theirs && input.next === undefined)) return undefined; →   if (!stopped || !input.theirs) return undefined;
it("RV-STOPPED-PRESS: A stopped release offers its press wherever HQ offers the reader the next release, the one the app bar names, Review vX where it carries more than the stopped one and Release again where it is the same, and Release again to the reader who pressed it whatever is offered; a release not stopped, or nothing offered to another reader, offers none; breaks: the app bar says v0.1.2 waits for your review and its failed pill opens a sheet with no press", () => {
  const more = { tag: "v0.1.2", more: true };
  const same = { tag: "v0.1.2", more: false };
  const press = (
    outcome: Parameters<typeof stoppedPressOf>[0]["outcome"],
    theirs: boolean,
    next: typeof more | undefined,
  ) => stoppedPressOf({ outcome, theirs, next })?.kind;
  expect([
    press("failed", false, more),
    press("failed", false, same),
    press("failed", true, undefined),
    press("stalled", true, more),
    press("superseded", true, same),
    press("failed", false, undefined),
    press("offered", true, more),
    press("released", false, more),
  ]).toEqual([
    "review-next",
    "release-again",
    "release-again",
    "review-next",
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |   outcome === "offered" || outcome === "releasing"; →   outcome !== "released";
it("RV-UNTOLD-SAID: A sheet says its parts that run a version no release made while its release is offered or on its way, and never once it went out, was followed, failed or stalled; breaks: a failed or followed release's sheet says it puts main on a part, or that it put main there though it may never have run", () => {
  expect(
    (["offered", "releasing", "released", "superseded", "failed", "stalled"] as const).map(
      untoldSaid,
    ),
  ).toEqual([true, true, false, false, false, false]);
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts |     const key = `left:${entry.service}:${entry.why}`; →     const key = `left:${entry.service}:${entry.why}:${entry.field}`;
it("RV-NOTCARRIED: A reviewed release's sheet names before its press each setting it changes on a service Production runs, then what the setup changed that it leaves as Production runs it, and why, in one line per service and reason, keyed by that, naming each variable a service holds by its key, a variable Production lacks as one no release adds, and every other field by a person's name for it, never by its path or code spelling; breaks: two variables of one service print the same line twice under one key, a merged setup change's setting never reaches Production and nothing says so before Release, or the sheet speaks in field paths", () => {
  const sha = "a".repeat(40);
  const said = planSaid({
    hash: "b".repeat(64),
    vault: { state: "known", gaps: [] },
    operations: [
      {
        kind: "settings",
        service: "cache",
        changes: [
          { field: "profileOverrides.maxmemory-policy", from: "allkeys-lru", to: "noeviction" },
          { field: "maxContainers", from: null, to: 3 },
        ],
      },
      { kind: "deploy", service: "api", sha },
    ],
    notCarried: [
      { service: "db", field: "type", from: "single", to: "ha", why: "variant" },
      { service: "queue", field: "type", from: null, to: "ha", why: "variant" },
      { service: "search", field: "type", from: "8.1", to: "9.0", why: "version" },
      { service: "api", field: "variables.STRIPE_KEY", from: null, to: null, why: "held-value" },
      { service: "api", field: "variables.DATABASE_URL", from: null, to: null, why: "held-value" },
      { service: "api", field: "ports", from: null, to: [{ port: 8080 }], why: "unsupported" },
      { service: "api", field: "envSecrets", from: null, to: {}, why: "unsupported" },
      { service: "api", field: "nfsMountPath", from: null, to: "/data", why: "unsupported" },
      { service: "api", field: "variables.SENTRY_DSN", from: null, to: "x", why: "unsupported" },
      { service: "api", field: "variables.LOG_LEVEL", from: null, to: "info", why: "unsupported" },
    ],
    tags: [],
  });
  expect(said.map(({ words }) => words)).toEqual([
    "Changes cache's eviction policy from allkeys-lru to noeviction and maximum containers from the default to 3.",
    "db stays single-node: a release can't make a running service highly available.",
    "queue stays as it runs: a release can't make a running service highly available.",
    "search stays on version 8.1: a release can't move a running service to version 9.0.",
    "api keeps its own STRIPE_KEY and DATABASE_URL: a release never replaces a value Production holds.",
    "A release doesn't change api's ports, secret variables and nfs mount path. No release adds api's SENTRY_DSN and LOG_LEVEL variables.",
  ]);
  expect(new Set(said.map(({ key }) => key)).size).toBe(said.length);
  expect(planSaid(undefined)).toEqual([]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |     ...buildMissLines(plan?.vault?.buildMisses ?? []), →     ...[],
it("RV-BUILDMISS: A reviewed release whose build reads a value only its own service holds says so before its press, one line per service with both ways to give it, and an HQ that names none adds nothing; breaks: a release goes out built with the name of the value in its place and nobody was told", () => {
  const plan = (vault: Readonly<Record<string, unknown>>) =>
    planSaid(
      decodePlan({
        hash: "b".repeat(64),
        vault: { state: "known", gaps: [], ...vault },
        operations: [],
        tags: [],
      }),
    ).map(({ words }) => words);
  expect(plan({})).toEqual([]);
  expect(
    plan({
      buildMisses: [
        { service: "web", key: "VITE_KEY" },
        { service: "admin", key: "VITE_KEY" },
        { service: "admin", key: "API_URL" },
      ],
    }),
  ).toEqual([
    "web's build doesn't get VITE_KEY: only web itself holds it. Add it to Shared, or read it in the build as RUNTIME_VITE_KEY.",
    "admin's build doesn't get VITE_KEY and API_URL: only admin itself holds them. Add them to Shared, or read them in the build with RUNTIME_ before the name.",
  ]);
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts |         const them = oneOrMany(new Set(entries.map(({ field }) => field)).size, "it", "them"); →         const them = "it";
it("RV-UNREAD: A reviewed release that can't tell what the setup changed, because the setup Production last took no longer reads, names on its sheet, one line per service, each setting it leaves as Production runs it, says so, and where the person sets it if it should change; breaks: the sheet throws on the reason, or a person releases believing the setup's settings went out", () => {
  const said = planSaid({
    hash: "b".repeat(64),
    vault: { state: "known", gaps: [] },
    operations: [],
    notCarried: [
      { service: "api", field: "minContainers", from: 2, to: 1, why: "unread" },
      { service: "api", field: "maxContainers", from: 2, to: 1, why: "unread" },
      {
        service: "cache",
        field: "profileOverrides.maxmemory-policy",
        from: null,
        to: "noeviction",
        why: "unread",
      },
    ],
    tags: [],
  });
  expect(said.map(({ words }) => words)).toEqual([
    "Mate can't tell whether the setup changed api's minimum containers and maximum containers, so this release leaves them as Production runs them. If they should change, set them on api in the Platform.",
    "Mate can't tell whether the setup changed cache's eviction policy, so this release leaves it as Production runs it. If it should change, set it on cache in the Platform.",
  ]);
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts |   return unit === "%" ? `${String(value)}%` : `${String(value)} ${unit}`; →   return String(value);
it("RV-UNITS: A reviewed release's sheet says a setting's value in the unit it is set in, a percentage with its sign; breaks: the sheet reads that a release sets a service's minimum RAM from 0.5 to 1, of nothing", () => {
  const said = planSaid({
    hash: "b".repeat(64),
    vault: { state: "known", gaps: [] },
    operations: [
      {
        kind: "settings",
        service: "api",
        changes: [
          { field: "verticalAutoscaling.minRam", from: 0.5, to: 1 },
          { field: "verticalAutoscaling.minFreeRamPercent", from: null, to: 20 },
        ],
      },
    ],
    notCarried: [],
    tags: [],
  });
  expect(said.map(({ words }) => words)).toEqual([
    "Changes api's minimum RAM from 0.5 GB to 1 GB and free RAM kept from the default to 20%.",
  ]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |       const fresh = others.filter((change) => change.owed !== true); →       const fresh = others;
it("RV-OWED: A reviewed release's sheet says in a line of its own each setting it carries again because Production's last release could not write it, apart from the settings the setup changed; breaks: a release quietly retries a setting Production refused, or the person reads it as a new change", () => {
  const said = planSaid({
    hash: "b".repeat(64),
    vault: { state: "known", gaps: [] },
    operations: [
      {
        kind: "settings",
        service: "cache",
        changes: [
          { field: "maxContainers", from: null, to: 3 },
          {
            field: "profileOverrides.maxmemory-policy",
            from: "allkeys-lru",
            to: "noeviction",
            owed: true,
          },
        ],
      },
    ],
    notCarried: [],
    tags: [],
  });
  expect(said.map(({ words }) => words)).toEqual([
    "Changes cache's maximum containers from the default to 3.",
    "Changes cache's eviction policy to noeviction (the last release couldn't).",
  ]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |   return effectsWithReasons(effects, plan.containers); →   return effects;
it("RV-CONTAINERS: A release's sheet says a service's containers as one number where the release turns it, from what to what and why where it comes to one, before the press as after it, and its other changes apart; breaks: a person sees two setting fields move and never reads that the app now runs one container, or why", () => {
  const settings = (
    service: string,
    line: string,
    to: readonly [number, number],
    state?: string,
  ) => ({
    kind: "settings" as const,
    service,
    changes: [
      { field: "minContainers", from: 3 - to[0], to: to[0] },
      { field: "maxContainers", from: to[1] === 1 ? 4 : 1, to: to[1] },
    ],
    line,
    ...(state === undefined ? {} : { state }),
  });
  const because = "it keeps uploads on its own disk.";
  const containers = [{ service: "chat", containers: "one", because }];
  const api = settings("api", "several", [2, 4]);
  expect(
    planSaid({
      hash: "b".repeat(64),
      vault: { state: "known", gaps: [] },
      operations: [
        settings("chat", "one", [1, 1]),
        {
          ...api,
          changes: [...api.changes, { field: "verticalAutoscaling.maxRam", from: 2, to: 4 }],
        },
        settings("old", "none", [1, 1]),
      ],
      notCarried: [],
      containers,
      tags: [],
    }).map(({ words }) => words),
  ).toEqual([
    "chat: 2 to 4 containers → 1, because it keeps uploads on its own disk.",
    "api: 1 container → 2 to 4.",
    "Changes api's maximum RAM from 2 GB to 4 GB.",
    "old: 2 to 4 containers → 1, because its setup no longer says it can run several.",
  ]);
  const recorded = (state: string) =>
    releaseEffectsSaid({
      effects: effectsWithReasons([settings("chat", "one", [1, 1], state)], containers),
    }).lines.map(({ words }) => words);
  expect([recorded("done"), recorded("failed")]).toEqual([
    ["chat: 2 to 4 containers → 1, because it keeps uploads on its own disk."],
    ["Couldn't change chat: 2 to 4 containers → 1."],
  ]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | ) => `${kind}:${service}:${changes.map(({ field }) => field).join(",")}`; → ) => `${kind}:${service}`;
it("RV-SETTINGSLEFT: A release's sheet draws a line of its own both for the settings it wrote on a service and for those it left there as a person had set them, for a reviewed setting as for one an earlier release owed; breaks: two lines under one key, so React warns and a repaint may drop or double the settings production never got", () => {
  const change = (field: string, to: number, owed?: true) => ({
    field,
    from: null,
    to,
    ...(owed === undefined ? {} : { owed }),
  });
  const said = releaseEffectsSaid({
    effects: [
      {
        kind: "settings",
        service: "cache",
        changes: [change("minContainers", 2), change("verticalAutoscaling.minRam", 1, true)],
        state: "done",
      },
      {
        kind: "settings",
        service: "cache",
        changes: [change("maxContainers", 4), change("verticalAutoscaling.maxRam", 4, true)],
        state: "failed",
      },
    ],
  }).lines;
  expect(said).toHaveLength(4);
  expect(new Set(said.map(({ key }) => key)).size).toBe(4);
});

const effectsPlan = {
  hash: "b".repeat(64),
  vault: { state: "known" as const, gaps: [] },
  operations: [
    {
      kind: "create" as const,
      service: "cache",
      settings: { hostname: "cache", type: "valkey@7.2", envSecrets: { PASSWORD: "x" } },
      cost: "Adds one billed service.",
    },
    {
      kind: "settings" as const,
      service: "cache",
      changes: [{ field: "profileOverrides.maxmemory-policy", from: null, to: "noeviction" }],
    },
    { kind: "deploy" as const, service: "app", sha: "a".repeat(40) },
  ],
  notCarried: [],
  tags: [],
};

const recordedEffects = (state?: string) => [
  {
    kind: "create",
    service: "cache",
    type: "valkey@7.2",
    ...(state === undefined ? {} : { state }),
  },
  {
    kind: "settings",
    service: "cache",
    changes: [{ field: "profileOverrides.maxmemory-policy", from: null, to: "noeviction" }],
    ...(state === undefined ? {} : { state }),
  },
  { kind: "storage-move", service: "files", state: "done" },
];

// witness: packages/client-runtime/src/zerops/phaseWords.ts |   state === "done" ? "done" : state === "failed" ? "failed" : "to come"; →   state === "failed" ? "failed" : "to come";
it("RV-EFFECTS: A release's sheet names each service it creates in Production in a row of its own, by what it is and runs and, before the press, what it costs, then says each setting it changes in a line, in the words a merged setup change says it, each as HQ says it went: to come while it is pending or not known, done once done, not done once it failed, whatever the release's own standing, and nothing of a kind it does not know; breaks: nothing tells the person before Release that it creates a billed service, the line vanishes once Release is pressed, or the sheet says cache was created beside a tile that says it was not", () => {
  const words = (input: Parameters<typeof releaseEffectsSaid>[0]) => {
    const { creates, lines } = releaseEffectsSaid(input);
    return [...creates.map(({ says }) => says), ...lines.map((line) => line.words)];
  };
  const rows = (type: string, state?: string) =>
    releaseEffectsSaid({
      effects: [
        { kind: "create", service: "one", type, ...(state === undefined ? {} : { state }) },
      ],
    }).creates.map(({ kind, of, tense }) => [kind, of, tense]);
  expect([
    rows("postgresql@18"),
    rows("ubuntu/nodejs@24", "done"),
    rows("object-storage", "failed"),
  ]).toEqual([
    [["PostgreSQL 18", "database", "to come"]],
    [["Node.js 24", "app", "done"]],
    [["File storage", "storage", "failed"]],
  ]);
  expect(words({ plan: effectsPlan })).toEqual([
    "Production gets cache (Valkey 7.2). Adds one billed service.",
    "Changes cache's eviction policy from the default to noeviction.",
  ]);
  expect([
    words({ effects: recordedEffects("pending") }),
    words({ effects: recordedEffects() }),
    words({ effects: recordedEffects("done") }),
    words({ effects: recordedEffects("failed") }),
    words({ effects: [{ kind: "create", service: "queue", state: "done" }] }),
    words({ effects: undefined }),
  ]).toEqual([
    [
      "Production gets cache (Valkey 7.2).",
      "Changes cache's eviction policy from the default to noeviction.",
    ],
    [
      "Production gets cache (Valkey 7.2).",
      "Changes cache's eviction policy from the default to noeviction.",
    ],
    [
      "Production got cache (Valkey 7.2).",
      "Changed cache's eviction policy from the default to noeviction.",
    ],
    [
      "Production didn't get cache (Valkey 7.2).",
      "Couldn't change cache's eviction policy from the default to noeviction.",
    ],
    ["Production got queue."],
    [],
  ]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |   return input.pressed?.tag === input.tag ? planEffects(input.pressed.plan) : undefined; →   return planEffects(input.pressed?.plan);
it("RV-PRESSED: A pressed release's sheet says what HQ recorded it does to Production, else what the plan this sheet pressed it with does while that record is unread, and nothing for a release it did not press, a sheet reopened from a release's door among them, whose plan it never held; breaks: a reopened sheet of v0.1.9 says the creations of the next release's offer as v0.1.9's", () => {
  const planned = pressedEffects({
    tag: "v0.1.10",
    recorded: undefined,
    pressed: { tag: "v0.1.10", plan: effectsPlan },
  });
  expect(planned?.map(({ kind, service, state }) => [kind, service, state])).toEqual([
    ["create", "cache", undefined],
    ["settings", "cache", undefined],
  ]);
  expect(
    pressedEffects({
      tag: "v0.1.10",
      recorded: recordedEffects("done"),
      pressed: { tag: "v0.1.10", plan: effectsPlan },
    }),
  ).toEqual(recordedEffects("done"));
  // Reopened on v0.1.9 with no record and nothing pressed, or after pressing another release.
  expect([
    pressedEffects({ tag: "v0.1.9", recorded: undefined }),
    pressedEffects({
      tag: "v0.1.9",
      recorded: undefined,
      pressed: { tag: "v0.1.10", plan: effectsPlan },
    }),
  ]).toEqual([undefined, undefined]);
});

const tagOn = (
  state: "pending" | "pushed" | "refused" | "deleted" | "moved",
  reason: string | null = null,
) => ({
  repo: "shop",
  sha: "7dd06ee1c2b3a4d5e6f708192a3b4c5d6e7f8091",
  github: {
    repositoryId: "41",
    fullName: "acme/shop",
    state,
    reason,
    at: "2026-12-21T10:00:00Z",
    askedBy: null,
  },
});

const GIT_REVIEW: HqGitReleasePreflight = {
  repo: "shop",
  ref: "refs/heads/production",
  before: null,
  sha: "7dd06ee1c2b3a4d5e6f708192a3b4c5d6e7f8091",
  verdict: "ready",
  reason: null,
  checkedAt: "2026-12-21T10:00:00Z",
};

// witness: apps/web/src/zerops/releaseSheet.logic.ts |     const pushing = input.pushing?.has(repo) === true; →     const pushing = false;
it("RV-TAGS: A release's sheet speaks of its tags on GitHub only where a reader must act or would be surprised: before the press a tag push that may start workflows names them (never 'starts'), one starting none or not read says nothing; once pressed a tag pushing or pushed says nothing, one refused with GitHub's reason, deleted or moved since offers Push tag again in that repository, the person's own push again says it is on its way, one of mixed commits says it has no tag; breaks: a person releases without knowing a customer workflow may start on the tag, Mate claims a tag GitHub refused and offers no way to push it again, or every release repeats that its tag reached GitHub (Karel 12-21)", () => {
  const said = (input: Parameters<typeof releaseTagsSaid>[0]) =>
    releaseTagsSaid(input).map(({ words, failed, again }) => [words, failed, again ?? null]);
  const push = { repo: "shop", repository: "acme/shop", repositoryId: "41" };
  expect([
    said({
      tag: "v1.2.0",
      pushes: [{ ...push, workflows: ["release.yml", ".github/workflows/deploy.yml"] }],
    }),
    said({ tag: "v1.2.0", pushes: [{ ...push, workflows: [] }] }),
    said({ tag: "v1.2.0", pushes: undefined }),
  ]).toEqual([
    [["Tagging v1.2.0 in acme/shop on GitHub may start release.yml and deploy.yml.", false, null]],
    [],
    [],
  ]);
  expect([
    said({ tag: "v1.2.0", tags: [tagOn("pending")] }),
    said({ tag: "v1.2.0", tags: [tagOn("pushed")] }),
    said({ tag: "v1.2.0", tags: [tagOn("refused", "GitHub already has v1.2.0 at 85a654c")] }),
    said({ tag: "v1.2.0", tags: [tagOn("deleted")] }),
    said({ tag: "v1.2.0", tags: [tagOn("moved", "85a654c0d1e2f3a4b5c6d7e8f90a1b2c3d4e5f60")] }),
    said({
      tag: "v1.2.0",
      tags: [{ repo: "shop", sha: "7dd06ee1c2b3a4d5e6f708192a3b4c5d6e7f8091", github: null }],
    }),
    said({ tag: "v1.2.0", tags: [{ repo: "shop", sha: null, github: null }] }),
    said({ tag: "v1.2.0", tags: undefined }),
    said({
      tag: "v1.2.0",
      tags: [tagOn("refused", "GitHub refused it")],
      pushing: new Set(["shop"]),
    }),
  ]).toEqual([
    [],
    [],
    [
      [
        "Not tagged v1.2.0 on GitHub in acme/shop: GitHub already has v1.2.0 at 85a654c.",
        true,
        "shop",
      ],
    ],
    [["v1.2.0 was deleted from acme/shop on GitHub since the release.", true, "shop"]],
    [
      [
        "v1.2.0 in acme/shop on GitHub now points at 85a654c, not the released 7dd06ee.",
        true,
        "shop",
      ],
    ],
    [],
    [["No tag in shop: its services carry different commits.", false, null]],
    [],
    [["Tagging v1.2.0 on GitHub in acme/shop.", false, null]],
  ]);
});

/** A Git production's sheet as it is offered, its repository's review as HQ answered it. */
const gitSheet = (
  preflight: ReadonlyArray<HqGitReleasePreflight> | undefined,
  over: Partial<ComponentProps<typeof ReleaseReviewView>>,
  check?: string,
  delivery?: GitDelivery,
) => {
  const noop = () => {};
  return renderToStaticMarkup(
    createElement(ReleaseReviewView, {
      project: { name: undefined, board: 0, onProject: noop, onBoard: noop, onAccess: undefined },
      reader: { person: { id: "you", name: "You" }, now: 0, clock: () => "" },
      tag: "v1.2.0",
      gate: { allowed: true },
      permission: { allowed: true },
      rows: [PLANT_ROWS[0]!],
      untold: [],
      hasStage: false,
      services: ["shop"],
      replaces: { kind: "release", tag: "v1.1.0" },
      outcome: { kind: "offered" },
      press: { kind: "idle" },
      releasePress: { kind: "ready" },
      fixer: undefined,
      now: 0,
      onRelease: noop,
      onFix: noop,
      onClose: noop,
      git: {
        attachment: {
          environmentId: HqEnvironmentId.make("env-production"),
          createdAt: "2026-12-17T09:00:00Z",
          target: { kind: "git", branch: "production", delivery: "direct" },
        },
        delivery: delivery ?? {
          kind: "git",
          standing: "not-released",
          line: "Not released yet",
          version: undefined,
          activeVersion: undefined,
          queuedVersion: undefined,
          previousVersion: undefined,
          repositories: [],
          remotes: [],
          pushed: 0,
          total: 1,
          lastPushed: new Map(),
          nextActor: "person",
          nextAction: "Release",
          blocked: false,
          release: { allowed: true, reason: undefined, actions: ["release"] },
        },
        replaceTokenPermission: undefined,
        repositories: [
          {
            repository: "shop",
            sha: GIT_REVIEW.sha,
            remote: {
              url: "https://github.com/acme/shop.git",
              repositoryId: "41",
              keptAt: "2026-12-21T10:00:00Z",
              keptBy: "You",
              expiresAt: null,
              invalidSince: null,
              via: "token",
              githubAppId: null,
            },
            included: true,
            reason: undefined,
          },
        ],
        ...(preflight === undefined ? {} : { preflight }),
        ...(check === undefined ? {} : { check }),
      },
      ...over,
    }),
  );
};

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | ? releaseTagsSaid({ tag, pushes: props.servicePlan?.tags }) → ? releaseTagsSaid({ tag, pushes: undefined })
it("RV-GITTAGS: A Git production's sheet names, from HQ's review, the GitHub workflows its tag may start; breaks: a person releases to a branch without knowing a workflow may start on the tag", () => {
  const tags = [
    {
      repo: "shop",
      repository: "acme/shop",
      repositoryId: "41",
      workflows: [".github/workflows/tag.yml"],
      known: true,
    },
  ];
  const servicePlan = decodePlan({
    hash: "a".repeat(64),
    operations: [],
    vault: { state: "unknown", why: "git_production", gaps: [] },
    tags,
  });
  expect(gitSheet([GIT_REVIEW], { servicePlan })).toContain(
    "Tagging v1.2.0 in acme/shop on GitHub may start tag.yml.",
  );
});

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | props.git.check !== undefined → props.git.check === undefined
it("RV-GITAGAIN: A Git production's sheet whose review HQ refused offers the review again, and one ready says why its held press waits; breaks: a person whose branch was put right closes and opens the sheet to release", () => {
  const refused = gitSheet(
    undefined,
    { servicePlanFailure: "The branch moved." },
    "The branch moved.",
  );
  expect(refused).toContain("The branch moved");
  expect(refused).toContain("Review again");
  // witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | {ready && refused === undefined && props.releaseSaid !== undefined ? ( → {!ready && refused === undefined && props.releaseSaid !== undefined ? (
  const held = gitSheet([GIT_REVIEW], { releaseSaid: "Read it again before you release." });
  expect(held).toContain("Read it again before you release.");
  expect(held).not.toContain("Review again");
});

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | (!ready || found || refused !== undefined) → false
it("RV-GITHELD: A Git production's blocked review says the release waits, never that it is ready, and a half typed version keeps its field and its press; breaks: Ready to release stands over GitHub's refusal, or the version settings vanish while a person types", () => {
  const blocked = gitSheet(
    undefined,
    { servicePlanFailure: "The branch moved." },
    "The branch moved.",
  );
  expect([
    blocked.includes("Ready to release"),
    blocked.includes("Can&#x27;t release yet"),
  ]).toEqual([false, true]);
  expect(gitSheet([GIT_REVIEW], {})).toContain("Ready to release");
  const typed = gitSheet([GIT_REVIEW], {
    tag: "1.2.",
    version: { value: "1.2.", onChange: () => {}, tags: [], suggestions: [], nextPatch: "v1.2.1" },
  });
  expect([typed.includes("Release settings"), typed.includes("Can&#x27;t release yet")]).toEqual([
    true,
    false,
  ]);
});

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | ) : !offered || → ) : false ||
it("RV-GITONCE: A pressed Git release's sheet says what its push did once, and shows no other release's delivery; breaks: a person reads GitHub's refusal three times, or the release before as the one they pressed", () => {
  const line = "v1.2.0 wasn't pushed: GitHub refused 85a654c.";
  const delivery = (version: string): GitDelivery => ({
    kind: "git",
    standing: "refused",
    line,
    version,
    activeVersion: undefined,
    queuedVersion: undefined,
    previousVersion: undefined,
    repositories: [
      {
        repo: "shop",
        sha: GIT_REVIEW.sha,
        state: "refused",
        reason: "GitHub refused 85a654c.",
        words: "Not pushed",
        job: undefined,
        confirmed: undefined,
      },
    ],
    remotes: [],
    pushed: 0,
    total: 1,
    lastPushed: new Map(),
    nextActor: "person",
    nextAction: "",
    blocked: false,
    release: { allowed: true, reason: undefined, actions: ["release"] },
  });
  const said = (version: string, outcome: ReleaseOutcome) => {
    const page = gitSheet(undefined, { outcome }, undefined, delivery(version));
    return [page.split("wasn&#x27;t pushed").length - 1, page.includes("Pushing v1.2.0…")];
  };
  expect({
    refused: said("v1.2.0", { kind: "failed" }),
    pressed: said("v1.1.0", { kind: "releasing" }),
    earlier: said("v1.3.0", { kind: "failed" }),
  }).toEqual({ refused: [1, false], pressed: [0, true], earlier: [0, false] });
});
