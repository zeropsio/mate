import { expect, it } from "@effect/vitest";

import { restartCause } from "./ZeropsRestartRead.ts";

const own = "service-own";
const build = (fields: Record<string, unknown>) => ({
  actionName: "stack.build",
  status: "RUNNING",
  created: "2026-12-30T09:50:00.000Z",
  started: "2026-12-30T09:50:01.000Z",
  serviceStacks: [{ id: own }, { id: "service-builder" }],
  ...fields,
});
const causeAfter = (processes: ReadonlyArray<unknown>, containerStartedAt: string | null) =>
  restartCause({
    evidence: { name: "Mate", projectId: "p", serviceId: own, processes, containerStartedAt },
    // The Mate works on while its build runs, so its last activity is later than the build's start.
    lastActivityAt: "2026-12-30T10:00:00.000Z",
    bootAt: "2026-12-30T10:01:00.000Z",
  });
const container = "2026-12-30T10:00:30.000Z";

// witness: apps/server/src/zerops/ZeropsRestartRead.ts | const built = action === "stack.build"; → const built = false;
it("RR-BUILD: A Mate whose container came up within its own service's build was redeployed, also while Zerops still calls that build running, as it does at the new container's start; a build that ended before or failed, another service's, or one no new container followed explains nothing; breaks: after a build the Mate tells its person it was replaced or restarted", () => {
  const redeployed = { cause: "redeployed", at: container };
  expect(causeAfter([build({})], container)).toEqual(redeployed);
  expect(
    causeAfter([build({ status: "FINISHED", finished: "2026-12-30T10:00:50.000Z" })], container),
  ).toEqual(redeployed);
  const replaced = { cause: "replaced", at: container };
  expect(
    causeAfter([build({ status: "FINISHED", finished: "2026-12-30T09:55:00.000Z" })], container),
  ).toEqual(replaced);
  expect(causeAfter([build({ status: "FAILED" })], container)).toEqual(replaced);
  expect(causeAfter([build({ serviceStacks: [{ id: "service-other" }] })], container)).toEqual(
    replaced,
  );
  expect(causeAfter([build({})], null)).toEqual({
    cause: "restarted",
    at: "2026-12-30T10:01:00.000Z",
  });
});
