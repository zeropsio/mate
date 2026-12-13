import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { expect, it } from "@effect/vitest";

import type { LoaderState, LoaderStateRead } from "./loaderState.ts";
import { loaderMateStatus } from "./loaderUpdateView.ts";
import { make as makeMateUpdate } from "./ZeropsMateUpdate.ts";

const state = (overrides: Partial<LoaderState> = {}): LoaderState => ({
  phase: "idle",
  committed: {
    mate: { version: "0.16.700", sha256: "a" },
    zcp: { version: "9.427.0", sha256: "b" },
  },
  zcpGeneration: 3,
  available: {},
  policy: "auto",
  lastAsk: "2026-12-13T09:00:00Z",
  waiting: {},
  requests: [],
  capabilities: { zcp: ["previews"] },
  ...overrides,
});

// witness: apps/server/src/zerops/loaderUpdateView.ts | updateAvailable: nextMate !== undefined || nextZcp !== undefined, → updateAvailable: nextMate !== undefined,
it("RH-LOADERVIEW: Under the loader the update line is state.json's: committed versions, an Update offered while the Mate or zcp alone has something available, the zcp capabilities, and only attended requests as receipts, newest ten; breaks: a zcp-only release is never offered, or the page reads zcp mate status the loader no longer feeds", () => {
  const zcpOnly = loaderMateStatus(state({ available: { zcp: "9.428.0" } }));
  expect(zcpOnly).toMatchObject({
    installed: "0.16.700",
    latest: "0.16.700",
    updateAvailable: true,
    checkedAt: "2026-12-13T09:00:00Z",
    capabilities: ["previews"],
    zcp: { installed: "9.427.0", latest: "9.428.0", behind: true },
  });
  expect(loaderMateStatus(state()).updateAvailable).toBe(false);
  const requests = Array.from({ length: 12 }, (_, index) => ({
    id: `r-${index}`,
    kind: index === 11 ? "pin" : "update",
    targets: ["mate"],
    at: "2026-12-13T09:00:00Z",
    done: true,
    outcome: { mate: { state: "committed" as const, version: "0.16.701" } },
  }));
  const receipts = loaderMateStatus(state({ requests })).loader?.requests ?? [];
  expect(receipts.map((request) => request.id)).toEqual(
    Array.from({ length: 10 }, (_, index) => `r-${index + 1}`),
  );
});

// witness: apps/server/src/zerops/ZeropsMateUpdate.ts | const request = input.request ?? (yield* newRequestId); → const request = yield* newRequestId;
it.effect(
  "RH-UPDATEREQUEST: Under the loader a person's Update asks zcp for a loader request by the browser's own id for both components and answers its acceptance, never running the old zcp update; without the loader it runs zcp mate update as before; breaks: a retry makes a second request, or the browser cannot find its receipt",
  () =>
    Effect.gen(function* () {
      const asked: Array<{ request: string; targets: ReadonlyArray<string> }> = [];
      const cli = {
        mateStatus: () => Effect.die("zcp mate status was not asked"),
        mateUpdate: () =>
          Effect.succeed({ action: "updated" as const, restarted: true, from: "1", to: "2" }),
        mateUpdateRequest: (input: { request: string; targets: ReadonlyArray<string> }) =>
          Effect.sync(() => {
            asked.push(input);
            return { request: input.request, accepted: true as const };
          }),
      };
      const crossed: LoaderStateRead = { kind: "read", state: state() };
      const service = yield* makeMateUpdate({
        cli,
        isZeropsEnvironment: true,
        loader: {
          current: Effect.succeed(crossed),
          changes: Stream.make(crossed),
          newRequestId: Effect.succeed("server-made"),
        },
      });
      expect(yield* service.update({ request: "browser-1" })).toEqual({
        request: "browser-1",
        accepted: true,
      });
      expect(yield* service.update({})).toEqual({ request: "server-made", accepted: true });
      expect(asked).toEqual([
        { request: "browser-1", targets: ["mate", "zcp"] },
        { request: "server-made", targets: ["mate", "zcp"] },
      ]);
      const absent: LoaderStateRead = { kind: "absent" };
      const plain = yield* makeMateUpdate({
        cli: { ...cli, mateStatus: () => Effect.die("not asked") },
        isZeropsEnvironment: false,
        loader: {
          current: Effect.succeed(absent),
          changes: Stream.make(absent),
          newRequestId: Effect.succeed("unused"),
        },
      });
      expect((yield* plain.update({ request: "browser-2" })) as unknown).toMatchObject({
        action: "updated",
      });
      expect(asked).toHaveLength(2);
    }).pipe(Effect.scoped),
);
