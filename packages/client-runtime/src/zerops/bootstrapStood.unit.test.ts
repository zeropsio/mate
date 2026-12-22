import { expect, it } from "vite-plus/test";

import { stagesStoodIn, stoodDeploy } from "./bootstrapStood.ts";
import { reduceZeropsOperations } from "./model/operations.ts";
import type { ZeropsCall } from "./model/types.ts";

const call = (id: string, step: string, resultText: string, at: string): ZeropsCall => ({
  id,
  turnId: "turn-1",
  toolName: "zerops_workflow",
  input: { action: "complete", workflow: "bootstrap", step },
  status: "completed",
  resultText,
  truncated: false,
  startedAt: at,
  anchorActivityId: id,
  rowIds: new Set([id]),
  agentInternal: false,
});

/** The answer that completed discover: zcp built the pool and the stage inside the call. */
const discover = (stage: object) =>
  JSON.stringify({
    kind: "session-active",
    sessionId: "6e584c527ccf9fe2",
    progress: {
      total: 3,
      completed: 2,
      steps: [
        { name: "discover", status: "complete" },
        { name: "provision", status: "in_progress" },
        { name: "close", status: "skipped" },
      ],
    },
    message: "The plan's parts stand, verdict done.",
    parts: [
      { hostname: "apppool", role: "dev pool", repository: "shop/web", state: "done" },
      { hostname: "appstage", role: "stage", repository: "shop/web", setup: "app", ...stage },
    ],
  });
const PROVISION =
  '{"kind":"session-active","sessionId":"6e584c527ccf9fe2","progress":{"total":3,"completed":3,"steps":[{"name":"discover","status":"complete"},{"name":"provision","status":"complete"},{"name":"close","status":"skipped"}]},"message":"Bootstrap complete."}';

// witness: packages/client-runtime/src/zerops/bootstrapStood.ts |     return ms >= fromMs && ms <= toMs; →     return ms <= toMs || ms >= fromMs;
it("ZV-STOOD: A setup that stood a repository's main up inside its own call leaves a deploy of each stage zcp says serves main to the turn that answer came in, however many answers follow, and nothing to the turn that only began the setup; a stage zcp says nothing of leaves none; breaks: a repository brought in and running ends in words alone with no tile, or the question where to keep the code stands on the app's tile before anything runs", () => {
  const window = (from: string, to: string) => ({
    fromMs: Date.parse(`2026-12-21T${from}.000Z`),
    toMs: Date.parse(`2026-12-21T${to}.000Z`),
  });
  const left = (stage: object, turn: ReturnType<typeof window>) =>
    reduceZeropsOperations(
      [
        call("start", "discover", "{}", "2026-12-21T13:10:00.000Z"),
        call("a", "discover", discover(stage), "2026-12-21T13:17:00.000Z"),
        call("b", "provision", PROVISION, "2026-12-21T13:19:00.000Z"),
      ],
      { projectId: undefined, builds: () => "unobservable" },
    )
      .operations.filter((operation) => operation.kind === "bootstrap")
      .flatMap((operation) =>
        stagesStoodIn(operation, turn).map((stood) => {
          const { kind, target, phase } = stoodDeploy(operation, stood);
          return [stood.serves, kind, target?.hostname, phase];
        }),
      );
  const asked = window("13:09:00", "13:12:00");
  const answered = window("13:15:00", "13:20:00");
  expect([
    left({ state: "done", serves: "main" }, answered),
    left({ state: "done", serves: "main" }, asked),
    left({ state: "done", serves: "placeholder" }, answered),
    left({ state: "done" }, answered),
    left({ state: "failed" }, answered),
  ]).toEqual([
    [["main", "deploy", "appstage", "done"]],
    [],
    [["placeholder", "deploy", "appstage", "done"]],
    [],
    [],
  ]);
});
