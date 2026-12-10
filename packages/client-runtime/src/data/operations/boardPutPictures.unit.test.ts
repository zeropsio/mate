import { expect, it } from "@effect/vitest";
import type { HqAppTask, HqPutTaskRequest } from "@t3tools/shared/hqIntake";
import { taskPicturePath } from "@t3tools/shared/taskPictures";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";

import { HqError } from "../../zerops/hq/client.ts";
import { hqFiled } from "../../zerops/__fixtures__/hqTaskFiled.ts";
import { makeAccountStore } from "../store.ts";
import { makeOperations } from "./coordinator.ts";
import { makeTaskSourceExecutor, type TaskSourceWrites } from "./executors/hqTaskSources.ts";

const APP = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
const KEPT = ["9e8d7c6b-5a49-4382-b1a0-f9e8d7c6b5a4", "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"];

const task = (brief: string): HqAppTask => ({
  id: "task-1",
  title: "Fix the header",
  label: "the Board",
  url: null,
  state: "queued",
  mate: null,
  requestedBy: null,
  createdAt: "2026-12-01T10:00:00Z",
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  ...hqFiled("task-1", "Fix the header", "queued"),
  brief,
});

/** HQ as the put sees it: the pictures it keeps, refusing the second while `tooLarge`, and the Board. */
function boardSetup() {
  const board: string[] = [];
  const hq = { tooLarge: true, kept: 0 };
  const api = {
    putTaskPicture: async (appId: string) => {
      if (hq.tooLarge && hq.kept % 2 === 1) {
        hq.kept += 1;
        throw new HqError({
          kind: "refused",
          code: "too_large",
          status: 413,
          message: "The picture is too large.",
        });
      }
      const id = KEPT[hq.kept % 2]!;
      hq.kept += 1;
      return { appId, id, path: taskPicturePath(appId, id) };
    },
    putAppTask: async (_appId: string, request: HqPutTaskRequest) => {
      board.push(request.brief);
      return task(request.brief);
    },
  } as unknown as TaskSourceWrites;
  const store = makeAccountStore(AtomRegistry.make());
  let next = 0;
  const operations = makeOperations({
    store,
    makeId: () => `put-${++next}`,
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
      }),
    },
  });
  const put = (pictures: ReadonlyArray<Blob>) =>
    operations.submit({
      kind: "task-source",
      orgId: "org",
      appId: APP,
      write: {
        kind: "task-put",
        card: "draft-1",
        request: {
          title: "Fix the header",
          brief: "Like this:\n[Picture 1]\nNot this:\n[Picture 2]",
        },
        pictures,
      },
    });
  return { board, hq, store, put };
}

// witness: packages/client-runtime/src/data/operations/executors/hqTaskSources.ts | paths.push(kept.path); → paths.unshift(kept.path);
it.effect(
  "OP135: A New task's pictures are kept before its put and its brief names each where its label stood, and a picture that is not kept puts nothing and refuses the put as never sent, so the next press puts it whole; breaks: a task goes on the Board without its pictures or with them swapped, or a refused picture reads as a put whose answer was lost",
  () =>
    Effect.gen(function* () {
      const { board, hq, store, put } = boardSetup();
      const pictures = [
        new Blob(["a"], { type: "image/png" }),
        new Blob(["b"], { type: "image/png" }),
      ];
      const refused = yield* put(pictures);
      expect(board).toEqual([]);
      expect(store.state().operations.get(refused)?.receipt?.acceptance).toMatchObject({
        kind: "refused",
        writeNotSent: true,
      });
      hq.tooLarge = false;
      yield* put(pictures);
      expect(board).toEqual([
        [
          "Like this:",
          `![Picture 1](${taskPicturePath(APP, KEPT[0]!)})`,
          "Not this:",
          `![Picture 2](${taskPicturePath(APP, KEPT[1]!)})`,
        ].join("\n"),
      ]);
    }),
);
