import { expect, it } from "vite-plus/test";

import { splitBootstrapStood, stagesServing } from "./bootstrapStood.ts";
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

// witness: packages/client-runtime/src/zerops/bootstrapStood.ts |         .filter((stage) => stage.serves === serves) →         .filter(() => true)
it("ZV-STOOD: A setup that stood a repository's main up inside its own call leaves the turn a deploy of each stage zcp says serves main, however many answers follow; a stage zcp says shows its own placeholder, or says nothing of, leaves none; breaks: a repository brought in and running ends in words alone with no tile, or zcp's not built yet page is offered as the person's app", () => {
  const left = (stage: object) => {
    const setup = reduceZeropsOperations(
      [
        call("a", "discover", discover(stage), "2026-12-21T13:17:00.000Z"),
        call("b", "provision", PROVISION, "2026-12-21T13:19:00.000Z"),
      ],
      { projectId: undefined, builds: () => "unobservable" },
    ).operations.filter((operation) => operation.kind === "bootstrap");
    return [
      setup
        .flatMap(splitBootstrapStood)
        .filter(({ kind }) => kind === "deploy")
        .map(({ target, phase }) => [target?.hostname, phase]),
      setup.flatMap((operation) => stagesServing(operation, "placeholder")),
    ];
  };
  expect([
    left({ state: "done", serves: "main" }),
    left({ state: "done", serves: "placeholder" }),
    left({ state: "done" }),
    left({ state: "failed" }),
  ]).toEqual([
    [[["appstage", "done"]], []],
    [[], ["appstage"]],
    [[], []],
    [[], []],
  ]);
});
