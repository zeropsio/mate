import type {
  EnvironmentId,
  ZeropsRunVersionStartInput,
  ZeropsRunVersionStopInput,
} from "@t3tools/contracts";

import { isVersionRun } from "../../zerops/runVersion.ts";
import { mateFeedId } from "../families/mateFeeds.ts";
import type { ProjectionReads } from "../store.ts";
import type { OperationKind } from "./kind.ts";

interface RunVersionWrites {
  readonly "start-version-run": {
    readonly environmentId: EnvironmentId;
    readonly input: Omit<ZeropsRunVersionStartInput, "request">;
    readonly person: string;
  };
  readonly "stop-version-run": {
    readonly environmentId: EnvironmentId;
    readonly input: ZeropsRunVersionStopInput;
  };
}

declare module "../model.ts" {
  interface OperationIntents extends RunVersionWrites {}
}

function runsOf(read: ProjectionReads, environmentId: EnvironmentId) {
  const copies = read.fact(
    "mateCopies",
    mateFeedId({ family: "mateCopies", environmentId, input: {} }),
  );
  if (copies.kind !== "known") return copies;
  return { kind: "known" as const, runs: copies.value.snapshot.runs };
}

export const startVersionRun: OperationKind<"start-version-run"> = {
  kind: "start-version-run",
  executor: "mate",
  reflected: (read, { environmentId }, receipt) => {
    const copies = runsOf(read, environmentId);
    return (
      copies.kind === "known" &&
      copies.runs?.some(({ id }) => receipt.handles.includes(id)) === true
    );
  },
  settledBy: (read, { environmentId }, receipt) => {
    const copies = runsOf(read, environmentId);
    if (copies.kind !== "known") return null;
    const run = copies.runs?.find(({ id }) => receipt.handles.includes(id));
    if (run?.state === "running") return { kind: "succeeded" };
    if (run?.state === "failed" || run?.state === "stopped")
      return { kind: "failed", reason: run.reason ?? "The version stopped." };
    return null;
  },
  effectHandles: (read, { environmentId, input, person }) => {
    const copies = runsOf(read, environmentId);
    if (copies.kind !== "known" || copies.runs === undefined) return null;
    return copies.runs
      .filter(
        (run) =>
          isVersionRun(run, input) && run.person === person && run.origin === input.conversationId,
      )
      .map(({ id }) => id);
  },
};

export const stopVersionRun: OperationKind<"stop-version-run"> = {
  kind: "stop-version-run",
  executor: "mate",
  reflected: (read, { environmentId, input }) => {
    const copies = runsOf(read, environmentId);
    return (
      copies.kind === "known" &&
      copies.runs?.every(({ id, state }) => id !== input.run || state === "stopped") === true
    );
  },
};
