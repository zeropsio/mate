import { expect, it } from "vite-plus/test";

import type { HqOperation } from "../../zerops/hq/client.ts";
import {
  appWideOperation,
  operationById,
  placeCreation,
  unplacedCreations,
} from "./placeOperations.ts";
import { stageCreationOf } from "./projectFlow.ts";

const AT = "2026-12-20T13:00:00Z";
const operation = (
  id: string,
  kind = "environment",
  more: Partial<HqOperation> = {},
): HqOperation => ({
  id,
  kind,
  phase: "running",
  at: AT,
  acceptedAt: AT,
  ...more,
});
const app = {
  operation: operation("op-key", "deploy_key"),
  places: [
    { name: "stage-2", tier: "stage" as const, operation: operation("op-s2") },
    {
      name: "stage-3",
      tier: "stage" as const,
      operation: operation("op-s3", "environment", { acceptedAt: "2026-12-20T13:00:05Z" }),
    },
  ],
  environments: [
    { name: "stage-2" },
    { name: "stage", operation: operation("op-rm", "stage_removal") },
  ],
};

// witness: packages/client-runtime/src/data/projections/placeOperations.ts |   return app?.places?.find((place) => place.name === name)?.operation; →   return app?.places?.at(-1)?.operation;
it("PJ-PLACE-OWN: Each place reads its own creation from HQ's application.places by its HQ name, and a creation no environment carries yet is its own new row; breaks: Stage 2 and Stage 3 created at once show one Stage's step and clock on both rows (Karel #1372)", () => {
  expect({
    s2: placeCreation(app, "stage-2")?.id,
    s3: placeCreation(app, "stage-3")?.id,
    none: placeCreation(app, "stage"),
    unplaced: unplacedCreations(app, "stage").map(({ name }) => name),
  }).toEqual({ s2: "op-s2", s3: "op-s3", none: undefined, unplaced: ["stage-3"] });
});

// witness: packages/client-runtime/src/data/projections/projectFlow.ts |     : placeCreation({ places: flow?.stageCreations }, environment.name); →     : flow?.stageCreations.at(-1)?.operation;
it("PJ-STAGE-OWN-CLOCK: A Stage's row finds its own creation through its Zerops project's HQ environment; breaks: two Stages being created count one clock", () => {
  const flow = {
    stageEnvironments: [
      { name: "stage-2", target: { kind: "zerops", projectId: "p-s2" } },
      { name: "stage-3", target: { kind: "zerops", projectId: "p-s3" } },
    ],
    stageCreations: app.places,
  } as never;
  expect({
    s2: stageCreationOf(flow, "p-s2")?.id,
    s3: stageCreationOf(flow, "p-s3")?.id,
    unknown: stageCreationOf(flow, "p-none"),
  }).toEqual({ s2: "op-s2", s3: "op-s3", unknown: undefined });
});

// witness: packages/client-runtime/src/data/projections/placeOperations.ts |   return operation !== undefined && APP_WIDE_KINDS.has(operation.kind) ? operation : undefined; →   return operation;
it("PJ-APP-WIDE: Only the project's rename or deletion holds the whole application; a deploy key or a place's creation on application.operation does not; breaks: every Add and Remove says Another change is running while one Stage is created", () => {
  expect({
    key: appWideOperation(app),
    creation: appWideOperation({ operation: operation("op-c") }),
    rename: appWideOperation({ operation: operation("op-r", "app_rename") })?.id,
  }).toEqual({ key: undefined, creation: undefined, rename: "op-r" });
});

// witness: packages/client-runtime/src/data/projections/placeOperations.ts |     app.environments?.find(({ operation }) => operation?.id === id)?.operation ?? →     undefined ??
it("PJ-OP-BY-ID: A press follows its operation wherever HQ carries it, a place's creation, a place's removal or the application's own; breaks: a second Stage's removal press never sees HQ take it", () => {
  expect(["op-s3", "op-rm", "op-key", "op-x"].map((id) => operationById(app, id)?.id)).toEqual([
    "op-s3",
    "op-rm",
    "op-key",
    undefined,
  ]);
});
