import { expect, it } from "vite-plus/test";

import { releaseSupportDetails, type ReleaseSupportFacts } from "./releaseSheet.logic";

const PAUSED: ReleaseSupportFacts = {
  project: "shop",
  environment: "shop-production",
  zeropsProject: "project-3",
  tag: "v1.4.0",
  step: "build",
  reason: "Zerops paused new builds, so this one didn't start; Run again builds it",
  rollout: "42",
  service: "api",
  deploys: [
    { service: "web", state: "live", reason: undefined, at: undefined, endedAt: null },
    {
      service: "api",
      state: "failed",
      reason: "Zerops paused new builds, so this one didn't start; Run again builds it",
      at: "2026-12-17T11:39:02.120Z",
      endedAt: "2026-12-17T12:40:20+01:00",
      processId: null,
      appVersionId: "version-7",
      job: "1234",
      serviceId: "service-5",
      // What Zerops answered: the status and the code, and the call HQ made.
      zerops: {
        words: null,
        status: 503,
        error: { code: "createProcessPaused" },
        request: { method: "PUT", path: "/app-version/version-7/build-and-deploy" },
      },
    },
  ],
  startedAt: "2026-12-17T12:39:00+01:00",
};

// witness: apps/web/src/zerops/releaseSheet.logic.ts | return stand === "failed" || stand === "refused" || stand === "unknown"; → return stand === "failed" || stand === "refused";
it("CDS-SUPPORT-DETAILS: A stopped release's copied details name where it went, the step and HQ's reason, Zerops' own code and message, HQ's and Zerops' ids (the Zerops project and service included), and its start and end in UTC, leaving out each fact not recorded or empty; breaks: support is handed local times, an empty line where a fact is missing, or no deploy where HQ could not tell how it ended", () => {
  // Each case's facts, and the values its lines carry in order: the labels are the sheet's words.
  const cases: ReadonlyArray<readonly [ReleaseSupportFacts, ReadonlyArray<string>]> = [
    [
      PAUSED,
      [
        "shop",
        "shop-production",
        "api",
        "project-3",
        "service-5",
        "v1.4.0",
        "Build",
        "Zerops paused new builds, so this one didn't start; Run again builds it",
        "503 createProcessPaused",
        "PUT /app-version/version-7/build-and-deploy",
        "42",
        "1234",
        "version-7",
        "2026-12-17T11:39:00.000Z",
        "2026-12-17T11:40:20.000Z",
      ],
    ],
    [
      {
        // A project whose name is not read yet: no empty line stands for it.
        project: "",
        environment: undefined,
        zeropsProject: undefined,
        tag: "v1.4.1",
        step: "deploy",
        reason: "the build failed; its log in Zerops says why",
        rollout: null,
        service: undefined,
        deploys: [
          {
            service: "api",
            state: "unresolved",
            verifiedVersionId: "v1",
            reason: undefined,
            at: undefined,
            endedAt: null,
          },
          {
            service: "web",
            state: "unresolved",
            reason: undefined,
            at: undefined,
            endedAt: null,
            processId: "process-9",
            appVersionId: null,
          },
        ],
        startedAt: undefined,
      },
      ["web", "v1.4.1", "Deploy", "the build failed; its log in Zerops says why", "process-9"],
    ],
  ];
  for (const [facts, values] of cases) {
    const lines = releaseSupportDetails(facts).split("\n");
    expect(lines.map((line) => line.slice(line.indexOf(": ") + 2))).toEqual(values);
  }
});
