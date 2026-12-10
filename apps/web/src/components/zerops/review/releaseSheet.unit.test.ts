import { expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import {
  releaseFailure,
  releaseOutcomeOf,
  type FlowReleaseRow,
} from "@t3tools/client-runtime/zerops";
import type { HqJob } from "@t3tools/client-runtime/zerops/hq";
import { processSteps } from "@t3tools/client-runtime/zerops/work/processSteps";
import { rolloutStepsOf } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { rollbackCommitFacts } from "../../../design/rollback.fixtures";
import { historyReleases } from "../projects/projectHistory.logic.ts";
import { releaseProcessOf, releaserOf, releaseStopReason } from "./releaseSheet.logic.ts";
import { RollbackReviewView } from "./ZeropsReleaseReview.tsx";

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx |         props.live === undefined ? { kind: "unnamed" } : { kind: "release", tag: props.live } →         props.live === undefined ? { kind: "unnamed" } : { kind: "release", tag: props.where[0]?.line ?? props.live }
it("RV23: A rollback sheet puts the target commits under Where so its head and steps name only versions; breaks: the sheet's head names a commit beside the version it goes back to", () => {
  const empty = { state: "known", rows: [], count: 0, atLeast: false } as const;
  const view = createElement(RollbackReviewView, {
    ...rollbackCommitFacts,
    leaving: empty,
    comingBack: empty,
    nextTag: "v0.1.58",
    untold: [],
    permission: { allowed: true },
    press: { kind: "idle" },
    outcome: { kind: "offered" },
    reader: { person: { id: "dana", name: "Dana" }, now: 0, clock: () => "" },
    now: 0,
    onClose: () => {},
    onRollBack: () => {},
  });
  const markup = renderToStaticMarkup(view);
  const end = markup.indexOf("data-work-sheet-folds");
  const head = markup.slice(0, end);
  const folds = markup.slice(end);
  expect(head).toContain("v0.1.57");
  expect(head).not.toContain("7e1c0d2");
  expect(folds).toContain("7e1c0d2");
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | const { services } = failure; → const services = tagged.entries.map((entry) => entry.service);
it("RV45: One release stopped at a service's deploy names that service and HQ's words for it alike in its review, on the step its sheet stands failed at, and in History; breaks: the review blames every service the release deploys while its steps and History name the one that failed", () => {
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
    tag,
    verdict: "approved",
    detail: undefined,
    line: "",
    entries: [
      { service: "web", commit: sha },
      { service: "api", commit: sha },
    ],
    taggedAt: "2026-12-06T16:37:30Z",
    standing: "deploy-failed",
    word: "",
    rollBack: false,
    failedEntries: [{ service: "api", commit: sha }],
  };
  const reads = {
    environmentInputs: [
      {
        tier: "production" as const,
        release: {
          id: "rollout-1",
          tag,
          planned: true,
          ended: true,
          endedAt: api.endedAt,
          leftOut: [],
          failed: [{ service: "api", sha, job: api.id, state: "failed" as const, reason: words }],
          steps: [
            { name: "build" as const, state: "done" as const, at: null },
            { name: "deploy" as const, state: "failed" as const, at: api.endedAt },
            { name: "check" as const, state: "next" as const, at: null },
            { name: "live" as const, state: "next" as const, at: null },
          ],
        },
      },
    ],
    stalled: undefined,
  };
  const outcome = releaseOutcomeOf({
    tagged: release,
    releasing: true,
    reads,
    pressing: false,
    tag,
    clockMs: Date.parse("2026-12-06T16:40:00Z"),
  });
  const steps = rolloutStepsOf(reads.environmentInputs[0]?.release, tag) ?? [];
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
      fixer: { id: "mira", name: "Mira", tint: "slate" },
      why,
    }),
    { person: dana, now: 0, clock: () => "" },
  );
  const [history] = historyReleases({
    releases: [release],
    merged: [],
    failureOf: (row) => releaseFailure(row, reads),
  });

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
  expect(history).toMatchObject({ state: "deploy-failed", failure: words });
});

// witness: apps/web/src/components/zerops/review/releaseSheet.logic.ts |   if (input.putLiveBy !== undefined) →   if (input.putLiveBy === undefined)
it("RV+1: A release's first step names who releases it: a Put it live's maker while it makes production and its first release, as you for that maker, else the people HQ names who may release where the reader may not, and only where HQ names nobody the role; breaks: the person putting a project live reads that its release waits on someone with Full access to production", () => {
  const names: Record<string, string> = { karel: "Karel", dana: "Dana", ann: "Ann" };
  const nameOf = (id: string) => names[id];
  const of = (over: Partial<Parameters<typeof releaserOf>[0]>) =>
    releaserOf({
      putLiveBy: undefined,
      mayRelease: false,
      releasers: null,
      viewer: "dana",
      nameOf,
      ...over,
    });
  expect(of({ putLiveBy: "karel" })).toBe("Karel");
  expect(of({ putLiveBy: "dana", mayRelease: true })).toBe("you");
  expect(of({ releasers: ["karel", "ann"] })).toBe("Karel or Ann");
  expect(of({ releasers: ["karel"], mayRelease: true })).toBeUndefined();
  expect(of({ releasers: [] })).toBeUndefined();
});
