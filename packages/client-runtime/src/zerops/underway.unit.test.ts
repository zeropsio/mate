import { expect, it } from "vite-plus/test";

import { processStatusOf } from "./platformStatus.ts";
import type { ProcessValue } from "./projectProcesses.ts";
import { isUnderway, underwayOfProcess } from "./underway.ts";

const process = (status: string, patch: Partial<ProcessValue> = {}): ProcessValue => ({
  id: "restart-1",
  projectId: "p1",
  serviceStackIds: ["s1"],
  status: processStatusOf(status),
  actionName: "stack.restart",
  created: "2026-12-22T01:00:00Z",
  ...patch,
});

// witness: packages/client-runtime/src/zerops/underway.ts |   CANCELING: "stopping", →   CANCELING: "cancelled",
it("ZV-UNDERWAYPROCESS: Every word of a Zerops process has one display state, and a near miss or a word Zerops adds reads unknown, which holds no press; breaks: a process being cancelled frees its press before it ended, or a misspelt word passes as an end", () => {
  const read = (status: string) => {
    const underway = underwayOfProcess(process(status));
    return [status, underway.state, isUnderway(underway)];
  };
  expect(
    [
      "PENDING",
      "RUNNING",
      "ROLLBACKING",
      "CANCELING",
      "FINISHED",
      "FAILED",
      "CANCELED",
      "CANCELLED",
      "PAUSED",
    ].map(read),
  ).toEqual([
    ["PENDING", "waiting_for_platform", true],
    ["RUNNING", "running", true],
    ["ROLLBACKING", "running", true],
    ["CANCELING", "stopping", true],
    ["FINISHED", "done", false],
    ["FAILED", "failed", false],
    ["CANCELED", "cancelled", false],
    ["CANCELLED", "unknown", false],
    ["PAUSED", "unknown", false],
  ]);
});

// witness: packages/client-runtime/src/zerops/underway.ts |             process.failReason ?? →
it("ZV-UNDERWAYWHY: A process that failed says Zerops' own reason, and one without a reason says the word it ended with; breaks: a failed restart shows no reason", () => {
  const why = (status: string, patch?: Partial<ProcessValue>) =>
    underwayOfProcess(process(status, patch)).failure;
  expect([
    why("FAILED", { failReason: "The container did not start." }),
    why("CANCELED"),
    why("FINISHED"),
  ]).toEqual(["The container did not start.", "Zerops says it ended CANCELED.", undefined]);
});
