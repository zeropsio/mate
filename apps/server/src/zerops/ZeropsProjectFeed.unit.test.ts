import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Logger from "effect/Logger";
import * as Predicate from "effect/Predicate";

import {
  makeOwnServiceProcessReporter,
  type OwnServiceProcessRequest,
} from "./ZeropsProjectFeed.ts";
import type { ProcessLiveEvent, ProjectProcess } from "./ZeropsProjectSocket.ts";

const process = (
  id: string,
  actionName: string,
  patch: Readonly<Record<string, unknown>> = {},
): ProjectProcess => ({
  id,
  status: "PENDING",
  row: { id, status: "PENDING", actionName, ...patch },
});

const frame = (...processes: ReadonlyArray<ProjectProcess>): ProcessLiveEvent => ({
  _tag: "process",
  processes,
});

const capture = (events: ReadonlyArray<ProcessLiveEvent>) => {
  const requests: OwnServiceProcessRequest[] = [];
  const logger = Logger.make<unknown, void>(({ message }) => {
    const parts = Array.isArray(message) ? message : [message];
    for (const part of parts) {
      if (
        Predicate.isObject(part) &&
        Predicate.isString(part["processId"]) &&
        (part["actionName"] === "stack.restart" || part["actionName"] === "stack.stop") &&
        Predicate.isString(part["byUser"]) &&
        Predicate.isBoolean(part["bySystem"])
      ) {
        requests.push(part as unknown as OwnServiceProcessRequest);
      }
    }
  });
  return Effect.gen(function* () {
    const report = yield* makeOwnServiceProcessReporter("mate-service");
    for (const event of events) yield* report(event);
    return requests;
  }).pipe(Effect.provide(Logger.layer([logger], { mergeWithExisting: false })));
};

// witness: apps/server/src/zerops/ZeropsProjectFeed.ts | yield* Effect.logInfo("zerops: own container process requested", request); → yield* Effect.void;
it.effect(
  "RH+1: An own-service restart or stop logs one line naming its process, action, user and system standing",
  () =>
    Effect.gen(function* () {
      const requests = yield* capture([
        frame(
          process("restart-1", "stack.restart", {
            serviceStackId: "mate-service",
            createdByUser: { id: "user-owner", isSystem: false },
          }),
          process("stop-1", "stack.stop", {
            serviceStacks: [{ id: "mate-service" }],
            createdByUser: { id: "zcp-key", isSystem: true },
          }),
        ),
      ]);
      expect(requests).toEqual([
        {
          processId: "restart-1",
          actionName: "stack.restart",
          byUser: "user-owner",
          bySystem: false,
        },
        {
          processId: "stop-1",
          actionName: "stack.stop",
          byUser: "zcp-key",
          bySystem: true,
        },
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsProjectFeed.ts | if (seen.has(request.processId)) return [false, seen]; → if (false) return [false, seen];
it.effect(
  "RH+2: Repeated process updates, other services and other actions add no own-container log line",
  () =>
    Effect.gen(function* () {
      const restart = process("restart-1", "stack.restart", {
        serviceStackId: "mate-service",
        createdByUser: { id: "user-owner", isSystem: false },
      });
      const requests = yield* capture([
        frame(
          restart,
          restart,
          process("other-service", "stack.stop", {
            serviceStackId: "application-service",
            createdByUser: { id: "user-owner", isSystem: false },
          }),
          process("own-start", "stack.start", {
            serviceStackId: "mate-service",
            createdByUser: { id: "user-owner", isSystem: false },
          }),
        ),
        frame({ ...restart, status: "RUNNING", row: { ...restart.row, status: "RUNNING" } }),
      ]);
      expect(requests).toEqual([
        {
          processId: "restart-1",
          actionName: "stack.restart",
          byUser: "user-owner",
          bySystem: false,
        },
      ]);
    }),
);
