import type { HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import { expect, it } from "vite-plus/test";

import { deployAnswerFollowing } from "./hq/deployAnswer.ts";

const answer: HqDeployAnswer = {
  jobs: [
    {
      environment: "stage",
      kind: "deploy",
      service: "api",
      sha: "a".repeat(40),
      job: "7",
      state: "building",
      processId: "p1",
      behind: null,
      reason: null,
      evidence: null,
      steps: [{ phase: "building" }],
    },
  ],
  note: null,
};

// witness: packages/client-runtime/src/zerops/hq/deployAnswer.ts | ...(job.steps === undefined ? withoutProgress(outcome) : outcome), → ...outcome,
it("ZV-JOB-HISTORY: A followed job HQ now streams as history, without evidence or steps, shows its streamed state and none of the answer's older progress; one streamed with steps shows those; breaks: a deploy that failed and was run again keeps showing the steps it had when it was pressed", () => {
  const ended = deployAnswerFollowing(
    answer,
    new Map([["7", { state: "failed" as const, reason: "Build failed.", processId: "p1" }]]),
  ).jobs[0]!;
  expect(ended.state).toBe("failed");
  expect("steps" in ended || "evidence" in ended).toBe(false);

  const live = deployAnswerFollowing(
    answer,
    new Map([
      [
        "7",
        {
          state: "building" as const,
          reason: null,
          processId: "p1",
          evidence: null,
          steps: [{ phase: "deploying" }],
        },
      ],
    ]),
  ).jobs[0]!;
  expect(live.steps).toEqual([{ phase: "deploying" }]);
});
