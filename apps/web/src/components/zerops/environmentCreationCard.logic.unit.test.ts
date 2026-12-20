import { RegistryContext } from "@effect/atom-react";
import { accountReadsAtom, makeAccountStore, readsOfState } from "@t3tools/client-runtime/data";
import { fixtureOrganization, ORG, seedHqNavigation } from "@t3tools/client-runtime/data/fixtures";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { AtomRegistry } from "effect/reactivity";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import {
  creationStartAgain,
  environmentCreationNames,
  setupCardShown,
  setupOnItsLine,
} from "./environmentCreationCard.logic.ts";
import { stageMakingLine } from "./projects/projectCard.logic.ts";

const appId = "shop";
const at = "2026-12-05T12:00:00.000Z";
const stage: HqOperation = {
  id: "op-1",
  kind: "environment",
  tier: "stage",
  phase: "create",
  at,
  acceptedAt: at,
};
const failed: HqOperation = {
  ...stage,
  failure: { step: "create", origin: "hq", code: "refused", at },
};

// witness: apps/web/src/components/zerops/environmentCreationCard.logic.ts | hqOperationOf(operation, "environment").kind === "failed" && → operation.kind === "environment" &&
it("MN25: A stage submitted from Projects in this account offers Start again when HQ reports it failed, and never while it runs, for a production, for a deploy key, or for an operation started elsewhere; breaks: a failed stage's card offers only Dismiss, a running one offers a second start, or a failed production opens a form other than its own", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  store.dispatch({
    kind: "operation-recorded",
    requestId: stage.id,
    intent: {
      kind: "start-environment",
      orgId: ORG,
      appId,
      start: { id: stage.id, tier: "stage", create: { name: "Shop - Stage", access: [] } },
    },
  });
  const again = (operation: HqOperation) => {
    const names = environmentCreationNames.derive(readsOfState(store.state()), [operation.id]);
    return creationStartAgain(operation, names[operation.id]);
  };
  expect(again(failed)).toBe(true);
  expect(again({ ...failed, tier: "production" })).toBe(false);
  expect(again(stage)).toBe(false);
  expect(again({ ...failed, continueBy: "requester" })).toBe(false);
  expect(again({ ...failed, kind: "deploy_key" })).toBe(false);
  expect(again({ ...failed, id: "started-elsewhere" })).toBe(false);
  registry.dispose();
});

// witness: apps/web/src/zerops/useEnvironmentCreation.ts | if (kind !== "going" && kind !== "waiting") continue; → if (kind !== "waiting") continue;
it("MN467: Add stage and production stay disabled when Projects is mounted again while HQ sets up the stage; breaks: opening a Mate and returning offers a second Add while HQ runs the first", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  registry.set(accountReadsAtom, {
    data: store.data,
    organization: fixtureOrganization(ORG),
    demandDetail: () => () => {},
    renewHeld: () => {},
  });
  const showOperation = (operation: HqOperation | undefined) =>
    seedHqNavigation(store, ORG, {
      structure: {
        apps: [
          {
            id: appId,
            name: "Shop",
            projects: [],
            ...(operation === undefined ? {} : { operation }),
          },
        ],
        ungrouped: [],
      },
    });
  const mountAddActions = () => {
    let blocked: ReadonlySet<string> | undefined;
    function AddActions() {
      blocked = useEnvironmentCreationActivity().blocked;
      return null;
    }
    renderToStaticMarkup(
      createElement(RegistryContext, { value: registry }, createElement(AddActions)),
    );
    return blocked;
  };
  showOperation(undefined);
  expect(mountAddActions()).toEqual(new Set());
  showOperation(stage);
  expect(mountAddActions()).toEqual(new Set([appId]));
  showOperation(failed);
  expect(mountAddActions()).toEqual(new Set());
  registry.dispose();
});

// witness: apps/web/src/components/zerops/environmentCreationCard.logic.ts | return !(standing.kind === "going" && operation.kind === "environment" && onRow); → return true;
it("MN-SETUP-ON-ROW: A Stage or Production being created has no card of its own where its row is drawn, a project's page too: the row is its one place; a deploy key, a stopped or failed setup keeps its card; breaks: the project page draws a Setting up an environment block under its rows (Karel, 12-20 10:55)", () => {
  const environment = { kind: "environment" } as const;
  expect(setupCardShown(environment, { kind: "going" }, true)).toBe(false);
  expect(setupCardShown(environment, { kind: "going" }, false)).toBe(true);
  expect(setupCardShown(environment, { kind: "failed" }, true)).toBe(true);
  expect(setupCardShown(environment, { kind: "waiting" }, true)).toBe(true);
  expect(setupCardShown({ kind: "deploy_key" }, { kind: "going" }, true)).toBe(true);
  expect(setupCardShown(environment, { kind: "none" }, false)).toBe(false);
});

// witness: apps/web/src/components/zerops/environmentCreationCard.logic.ts | return standing.kind === "failed" || standing.kind === "waiting"; → return false;
it("MN-SETUP-LINE-MODAL: Where its rows are drawn, a stopped or failed setup says itself in one line whose Details opens its card in a modal, and one going has none; breaks: a failed Add a Stage draws its whole card as a frame under the rows (Karel, 12-20 10:52)", () => {
  expect(["failed", "waiting", "going"].map((kind) => setupOnItsLine({ kind }))).toEqual([
    true,
    true,
    false,
  ]);
});

// witness: apps/web/src/components/zerops/projects/projectCard.logic.ts | ...(making.at === undefined ? {} : { run: { done: making.at + 1, total: STAGE_MADE_STEPS } }), → ...{},
it("MN-STAGE-RUN-LINE: A Stage being created says it as Production's row does, Being created with its step of four on a meter and its clock from HQ's acceptance; breaks: Stage 2's row reads Being created 1 of 4 with no meter and no clock", () => {
  const read = { stageSetup: { ...stage, acceptedAt: at } };
  expect(stageMakingLine({ at: 1 }, read)).toEqual({
    words: ["Being created"],
    run: { done: 2, total: 4 },
    clock: { since: Date.parse(at) },
  });
  expect(stageMakingLine({ at: undefined }, undefined)).toEqual({ words: ["Being created"] });
});
