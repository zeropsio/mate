import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Logger from "effect/Logger";
import * as Predicate from "effect/Predicate";

import {
  make as makeProjectFeed,
  makeOwnServiceProcessReporter,
  type OwnProjectRead,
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

// witness: apps/server/src/zerops/ZeropsProjectFeed.ts | bySystem: row["createdBySystem"] === true, → bySystem: false,
it.effect(
  "RH2: An own-service restart or stop logs one line naming its process, action, user and system standing",
  () =>
    Effect.gen(function* () {
      const requests = yield* capture([
        frame(
          // Fields used from a recorded Zerops restart response, with identifying values replaced.
          process("restart-1", "stack.restart", {
            serviceStackId: "mate-service",
            serviceStacks: [{ id: "mate-service" }],
            createdByUser: { id: "user-owner" },
            createdBySystem: false,
          }),
          process("stop-1", "stack.stop", {
            serviceStacks: [{ id: "mate-service" }],
            createdBySystem: true,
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
          byUser: "unknown",
          bySystem: true,
        },
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsProjectFeed.ts | if (seen.has(request.processId)) return [false, seen]; → if (false) return [false, seen];
it.effect(
  "RH3: Repeated process updates, other services and other actions add no own-container log line",
  () =>
    Effect.gen(function* () {
      const restart = process("restart-1", "stack.restart", {
        serviceStackId: "mate-service",
        createdByUser: { id: "user-owner" },
        createdBySystem: false,
      });
      const requests = yield* capture([
        frame(
          restart,
          restart,
          process("other-service", "stack.stop", {
            serviceStackId: "application-service",
            createdByUser: { id: "user-owner" },
            createdBySystem: false,
          }),
          process("own-start", "stack.start", {
            serviceStackId: "mate-service",
            createdByUser: { id: "user-owner" },
            createdBySystem: false,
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

// witness: apps/server/src/zerops/ZeropsProjectFeed.ts | const current = known !== undefined && known.revision === (yield* revision); → const current = known !== undefined;
it.effect(
  "RH23: The Mate's own project is read again once its env store changed, so the organisation a pool claim moved it to replaces the pool's, and is kept while the store holds; breaks: a claimed pool Mate binds its usage to the pool's organisation and every usage batch fails as mate-binding-conflict",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        let organisation = "pool-org";
        let revision = 0;
        let reads = 0;
        const feed = yield* makeProjectFeed({
          read: Effect.sync((): OwnProjectRead => {
            reads += 1;
            return { kind: "read", project: { clientId: organisation, name: "Fast pool - Yan" } };
          }),
          revision: Effect.sync(() => revision),
        });
        expect(Option.map(yield* feed.ownProject, (p) => p.clientId)).toEqual(
          Option.some("pool-org"),
        );
        // The claim moves the project, then writes its owner's key.
        organisation = "owner-org";
        expect(Option.map(yield* feed.ownProject, (p) => p.clientId)).toEqual(
          Option.some("pool-org"),
        );
        revision = 1;
        expect(Option.map(yield* feed.ownProject, (p) => p.clientId)).toEqual(
          Option.some("owner-org"),
        );
        yield* feed.ownProject;
        expect(reads).toBe(2);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsProjectFeed.ts | takesKey: Effect.map(readFresh, (read) => read.kind === "read"), → takesKey: Effect.map(reread, (project) => project !== undefined),
it.effect(
  "RH-TAKES-KEY: Zerops takes the Mate's key only when a fresh read of its own project lands, however well an earlier read is known; breaks: a refused Mate dials HQ on the project it read before Zerops refused its key",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const reads: Array<OwnProjectRead> = [
          { kind: "read", project: { clientId: "org" } },
          { kind: "failed", reason: "status 401" },
          { kind: "read", project: { clientId: "org" } },
        ];
        const feed = yield* makeProjectFeed({
          read: Effect.sync((): OwnProjectRead => reads.shift() ?? { kind: "failed", reason: "" }),
        });
        expect(Option.isSome(yield* feed.ownProject)).toBe(true);
        expect(yield* feed.takesKey).toBe(false);
        expect(yield* feed.takesKey).toBe(true);
        expect(yield* (yield* makeProjectFeed()).takesKey).toBe(false);
      }),
    ),
);
