import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";
import { hqFiled } from "../../zerops/__fixtures__/hqTaskFiled.ts";
import type { HqAppTasksRead } from "../../zerops/hq/client.ts";
import type { PublicRead } from "../model.ts";
import { namedTasksAsk } from "./hqTaskBoardRefresh.ts";

const task = (id: string): HqAppTask => ({
  id,
  state: "done",
  title: `v-task-${id}`,
  label: "v1",
  url: null,
  mate: null,
  requestedBy: null,
  createdAt: "2026-11-20T12:00:00Z",
  startedAt: null,
  endedAt: "2026-11-20T13:00:00Z",
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  ...hqFiled(id, `v-task-${id}`, "done"),
});
/** The application's tasks' read, as HQ answered it. */
const read = (...ids: ReadonlyArray<string>): PublicRead<HqAppTasksRead> => ({
  kind: "known",
  value: { tasks: ids.map(task) },
  revision: { kind: "mate-link", sequence: 1 },
  scope: "hq:v1:app-tasks:v2",
});

// witness: packages/client-runtime/src/data/adapters/hqTaskBoardRefresh.ts | return [...new Set(wanted)].filter((id) => !held.has(id)).sort(); → return [...new Set(wanted)].sort();
it("AD121: A conversation's chapters ask HQ for the records of only the tasks they name that the application's Board read does not hold, each once and in one order, and for none before that read is known; breaks: a task's record is held twice, by the Board's read and by its chapter's, or an older chapter never learns where its task stands", () => {
  const cases: ReadonlyArray<{
    readonly wanted: ReadonlyArray<string>;
    readonly board: PublicRead<HqAppTasksRead>;
    readonly ask: ReadonlyArray<string>;
  }> = [
    { wanted: ["v2"], board: { kind: "unknown" }, ask: [] },
    { wanted: ["v2"], board: read("v2", "v3"), ask: [] },
    { wanted: ["v5", "v4", "v5", "v2"], board: read("v2"), ask: ["v4", "v5"] },
    { wanted: [], board: read("v2"), ask: [] },
  ];
  for (const { wanted, board, ask } of cases) expect(namedTasksAsk(wanted, board)).toEqual(ask);
});
