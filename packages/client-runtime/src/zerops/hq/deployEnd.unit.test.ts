import type { HqDeployOutcome } from "@t3tools/shared/hqDeploys";
import { keys } from "effect/Struct";
import { expect, it } from "vite-plus/test";

import { applicationSites } from "../../data/projections/project/projectSites.ts";
import { stageMarks, stageStandings } from "../../data/projections/stageStanding.ts";
import { environmentRowDisplay } from "../groupRows.ts";
import { changeOnStage } from "../stageMarks.ts";
import { deployStand } from "./deployEnd.ts";
import { type HqJob, jobsByService } from "./environments.ts";

const sha = "a".repeat(40);
const change = { number: 7, title: "Keep notes" };

function shown(state: HqJob["state"], verifiedVersionId: string | null = null) {
  const job: HqJob = {
    id: "1",
    kind: "deploy",
    service: "web",
    sha,
    ref: sha,
    state,
    cause: "merge",
    change,
    reason: "Recorded by HQ",
    at: "2026-12-19T10:00:00Z",
    endedAt: null,
    requestedBy: null,
    processId: null,
    appVersionId: null,
    verifiedVersionId,
    supersededBy: null,
  };
  const jobs = [job];
  const services = [{ hostname: "web", deploy: jobsByService({ jobs }).get("web") }];
  const row = environmentRowDisplay({ name: "Stage", tier: "stage", sources: ["main"], services });
  const { tag } = applicationSites({
    flow: {
      production: { kind: "absent" },
      stages: [
        {
          id: "stage",
          name: "Stage",
          state: "deployed",
          version: undefined,
          served: undefined,
          source: undefined,
          addresses: [],
        },
      ],
    },
    lines: {
      releases: { kind: "waiting" },
      production: undefined,
      stages: undefined,
      rollsBackTo: undefined,
      places: {},
    },
    itemOf: () => undefined,
    buildingOf: () => false,
    jobsOf: () => jobs,
    setup: [],
    releasing: false,
    removing: [],
  });
  const stage = changeOnStage({ repos: [{ mergedSha: sha }] }, [{ tier: "stage", jobs }]);
  const marks = stageMarks({
    contents: [{ services: ["web"], commits: [{ sha, subject: change.title }] }],
    stage: stageStandings({ services }),
  });
  return { readings: [deployStand(job), row.tone, tag?.tone, stage?.kind, marks.get(sha)], tag };
}

// witness: packages/client-runtime/src/zerops/hq/deployEnd.ts | unknown: "neutral", → unknown: "bad",
it("HQE-DEPLOY-END: The project tag, row and Stage marks agree on each deploy, including a version HQ verified before it lost sight of the deploy.", () => {
  const cases = {
    queued: ["moving", "pending", "busy", "waiting", "deploying-on-stage"],
    submitting: ["moving", "pending", "busy", "building", "deploying-on-stage"],
    building: ["moving", "pending", "busy", "building", "deploying-on-stage"],
    live: ["live", "good", undefined, "live", "went-on-stage"],
    failed: ["failed", "bad", "amber", "failed", "failed-on-stage"],
    refused: ["refused", "bad", "amber", "failed", "failed-on-stage"],
    skipped: ["skipped", "neutral", "amber", "failed", "none"],
    superseded: ["gave-way", "neutral", undefined, undefined, "none"],
    unresolved: ["unknown", "neutral", "neutral", "not-known", "none"],
    unknown: ["unknown", "neutral", "neutral", "not-known", "none"],
  } satisfies Record<HqDeployOutcome["state"], ReadonlyArray<string | undefined>>;
  for (const state of keys(cases)) expect(shown(state).readings, state).toEqual(cases[state]);
  expect(shown("unresolved", "v2").readings).toEqual(cases.live);
  expect(shown("unresolved").tag).toEqual({
    tone: "neutral",
    word: "It isn’t known whether Stage runs “Keep notes”",
    sentence: expect.stringContaining(
      "It isn't known how this deploy ended. Check it in Platform, or run it again.",
    ),
  });
});
