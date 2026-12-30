import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import { accountOf } from "../__fixtures__/operations.ts";
import {
  settingId,
  settingScope,
  taskWriteRequestId,
  taskWriteRequestScope,
} from "../families/hqTaskSources.ts";
import { readsOfState } from "../store.ts";
import { hqFiled } from "../../zerops/__fixtures__/hqTaskFiled.ts";
import { appTaskWrites, taskSourceSetting } from "./hqTaskSources.ts";

const key = { orgId: "org", appId: "app" };
const taskId = "task";
const requestId = "take";
const queued: HqAppTask = {
  id: taskId,
  title: "Handle returns",
  label: "Board",
  url: null,
  state: "queued",
  mate: null,
  requestedBy: null,
  createdAt: "2026-11-30T18:00:00Z",
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  ...hqFiled(taskId, "Handle returns", "queued"),
};

function taking() {
  const store = accountOf([
    {
      kind: "rows",
      scope: taskWriteRequestScope(key, taskId),
      generation: 0,
      method: "read",
      via: "hq-stream",
      rows: [
        {
          family: "hqTaskSourceRequest",
          id: taskWriteRequestId(key, taskId),
          revision: { kind: "mate-link", sequence: 1 },
          value: { requestId, refreshed: false },
        },
      ],
    },
    {
      kind: "operation-recorded",
      requestId,
      intent: {
        kind: "task-source",
        ...key,
        write: { kind: "task-take", taskId, mateProjectId: "mate" },
      },
    },
  ]);
  const task = (sequence: number, value: HqAppTask) =>
    store.dispatch({
      kind: "rows",
      scope: settingScope("hqAppTasks", key),
      generation: 0,
      method: "read",
      via: "hq-stream",
      rows: [
        {
          family: "hqAppTasks",
          id: settingId(key),
          revision: { kind: "mate-link", sequence },
          value: { tasks: [value] },
        },
      ],
    });
  task(1, queued);
  const action = () =>
    appTaskWrites.derive(readsOfState(store.state()), { ...key, taskIds: [taskId] })[taskId];
  return { store, task, action };
}

// witness: packages/client-runtime/src/data/projections/hqTaskSources.ts | if (verb === "task-take") return taskMoved ? { kind: "idle" } : action; → if (verb === "task-take" && taskMoved) return { kind: "idle" };
it("PJ181: A Take ends on its HQ receipt while the Board read is still pending.", () => {
  const { store, action } = taking();
  try {
    expect(action()).toEqual({ kind: "working", verb: "task-take" });
    store.dispatch({
      kind: "operation-receipt",
      receipt: {
        requestId,
        operationId: requestId,
        executor: "hq",
        affected: [],
        handles: [],
        acceptance: { kind: "accepted" },
        outcome: { kind: "succeeded", evidence: "HQ answered." },
      },
    });
    expect(action()).toEqual({ kind: "done", verb: "task-take" });
  } finally {
    store.close();
  }
});

// witness: packages/client-runtime/src/data/projections/hqTaskSources.ts | if (verb === "task-take") return taskMoved ? { kind: "idle" } : action; → if (verb === "task-take") return action;
it("PJ182: A task HQ shows outside the queue drops the pending Take even before its receipt arrives.", () => {
  const { store, task, action } = taking();
  try {
    expect(action()).toEqual({ kind: "working", verb: "task-take" });
    task(2, {
      ...queued,
      state: "taken",
      takenAt: "2026-11-30T18:11:51Z",
      taker: { kind: "person", userId: "reader", mateProjectId: "mate" },
    });
    expect(action()).toBeUndefined();
  } finally {
    store.close();
  }
});

// witness: packages/client-runtime/src/data/projections/hqTaskSources.ts |             checking: stream.phase === "connecting" || stream.phase === "baselining", →             checking: false,
it("PJ-CHECKING: A setting HQ is asked again for stays what HQ said and says it is being checked until the read answers; breaks: Check again shows nothing while it runs, and the person presses it again and again (audit 7)", () => {
  const { store } = taking();
  const read = readsOfState(store.state());
  // The read loop's Check again: the stream goes connecting, then baselining, then live.
  const setting = (phase: "connecting" | "baselining" | "live" | "stale") =>
    taskSourceSetting.derive(
      { ...read, stream: (scope) => ({ ...read.stream(scope), phase }) },
      { family: "hqAppTasks", ...key },
    ).setting;
  expect(setting("stale")).toMatchObject({ state: "known", stale: true, checking: false });
  expect(setting("live")).toMatchObject({ state: "known", checking: false });
  expect(setting("connecting")).toMatchObject({ state: "known", checking: true });
  expect(setting("baselining")).toMatchObject({ state: "known", checking: true });
});
