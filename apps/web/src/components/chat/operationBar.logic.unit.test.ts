import type { PipelineReadout } from "@t3tools/client-runtime/zerops/activity/pipelineReadout";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import { expect, it } from "vite-plus/test";

import { operationMark } from "./operationBar.logic";

const deploy: ZeropsOperation = {
  key: "op:deploy",
  kind: "deploy",
  phase: "running",
  anchorAt: "2026-12-09T10:00:00.000Z",
  anchorActivityId: "deploy",
  turnId: "turn-1",
  subject: "appdev",
  kicker: "Deploy · appdev",
  voice: "Deploying appdev.",
  voiceSource: "mate",
  statusWord: "Deploying",
  steps: [],
  links: [],
  callIds: ["deploy"],
  target: { hostname: "appdev" },
  hasResult: false,
};

const failedAtBuild: PipelineReadout = {
  status: { tone: "failed", word: "Failed" },
  calculating: false,
  currentStepId: "RUN_BUILD_COMMANDS",
  steps: [
    {
      id: "INIT_BUILD_CONTAINER",
      label: "Build container",
      state: "finished",
      sentence: "Initialized build container",
    },
    {
      id: "RUN_BUILD_COMMANDS",
      label: "Build",
      state: "failed",
      sentence: "Build commands from zerops.yml failed",
    },
    { id: "DEPLOY", label: "Deploy", state: "waiting", sentence: "Deploy appdev" },
  ],
};

// witness: apps/web/src/components/chat/operationBar.logic.ts | return now === null ? "running" : PIPELINE_MARK[now.state]; → return "running";
it("CS+1: A running deploy's row in the tray wears the mark of the step its pipeline is on, so a step that failed reads failed while its call still runs; breaks: the row spins on as if the build still ran after its step failed", () => {
  expect(operationMark(deploy, failedAtBuild)).toBe("failed");
});
