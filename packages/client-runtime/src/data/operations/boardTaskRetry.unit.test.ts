import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";

import { HqError } from "../../zerops/hq/client.ts";
import { makeAccountStore } from "../store.ts";
import { makeOperations } from "./coordinator.ts";
import { makeTaskSourceExecutor, type TaskSourceWrites } from "./executors/hqTaskSources.ts";

const APP = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";

// witness: packages/client-runtime/src/data/operations/executors/hqTaskSources.ts | kept.kind === "task-release" ? "release" : kept.kind === "task-done" ? "done" : "retry", → kept.kind === "task-release" ? "release" : kept.kind === "task-done" ? "done" : "release",
it.effect(
  "OP139: Let its Mate try again asks HQ's retry route of the application for that task once, and HQ's refusal of a reader who did not put it reads in the person's words; breaks: the press stops the failed task or retries another, or a colleague's refused press says only HQ's code",
  () =>
    Effect.gen(function* () {
      const retried: Array<readonly unknown[]> = [];
      const hq = { putter: true };
      const api = {
        pressAppTask: async (...asked: readonly unknown[]) => {
          if (!hq.putter)
            throw new HqError({
              kind: "refused",
              code: "forbidden",
              reason: "not_task_putter",
              status: 403,
              message: "forbidden",
            });
          retried.push(asked);
          return {};
        },
      } as unknown as TaskSourceWrites;
      const store = makeAccountStore(AtomRegistry.make());
      let next = 0;
      const operations = makeOperations({
        store,
        makeId: () => `retry-${++next}`,
        executors: {
          hq: makeTaskSourceExecutor({
            api,
            current: () => true,
            takeSecrets: () => undefined,
            revealed: () => {},
            manifested: () => {},
            linked: () => {},
            answeredTask: () => {},
            answeredPlan: () => {},
            away: () => null,
            called: () => undefined,
          }),
        },
      });
      const retry = () =>
        operations.submit({
          kind: "task-source",
          orgId: "org",
          appId: APP,
          write: { kind: "task-retry", taskId: "task-404", basis: "failure-1" },
        });
      yield* retry();
      expect(retried).toEqual([
        [APP, "task-404", "retry", { requestId: "retry-1", basis: "failure-1" }],
      ]);
      hq.putter = false;
      const refused = yield* retry();
      expect(store.state().operations.get(refused)?.receipt?.acceptance).toMatchObject({
        kind: "refused",
        reason: "Only the person who put this task on the Board lets its Mate try again.",
      });
    }),
);
