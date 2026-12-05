import { RegistryContext } from "@effect/atom-react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { accountReadsAtom, makeAccountStore, readsOfState } from "@t3tools/client-runtime/data";
import { fixtureOrganization, ORG, seedHqNavigation } from "@t3tools/client-runtime/data/fixtures";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { AtomRegistry } from "effect/reactivity";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import {
  closeEnvironmentSetUpLocation,
  environmentSetUpLocation,
  environmentSetUpSearch,
  parseEnvironmentSetUp,
} from "~/zerops/setUpEnvironment";
import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import { creationStartAgain, environmentCreationNames } from "./environmentCreationCard.logic.ts";
import { parseProjectsSearch } from "./projects/projectsView.logic";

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

// witness: apps/web/src/components/zerops/environmentCreationCard.logic.ts | requestedName === undefined || hqOperationOf(operation, "environment").kind !== "failed" → requestedName === undefined || operation.kind !== "environment"
it("MN25: A stage or a production submitted from Projects in this account offers Start again at its own tier when HQ reports it failed, and never while it runs, for a deploy key, or for an operation started elsewhere; breaks: a failed stage's card offers only Dismiss, or a running one offers a second start", () => {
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
  expect(again(failed)).toBe("stage");
  expect(again({ ...failed, tier: "production" })).toBe("prod");
  expect(again(stage)).toBeUndefined();
  expect(again({ ...failed, continueBy: "requester" })).toBeUndefined();
  expect(again({ ...failed, kind: "deploy_key" })).toBeUndefined();
  expect(again({ ...failed, id: "started-elsewhere" })).toBeUndefined();
  registry.dispose();
});

// witness: apps/web/src/zerops/useEnvironmentCreation.ts | if (kind === "going" || kind === "waiting") blocked.add(appId); → if (kind === "waiting") blocked.add(appId);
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

// witness: apps/web/src/zerops/setUpEnvironment.ts | setUp: `${groupId}:${role}`, → group: groupId,
it("MN468: Add stage in the menu beside Chief's Overview opens the named setup form on Projects, and closing it replaces the address; breaks: Chief takes the request before Projects opens", async () => {
  const root = createRootRoute();
  const chief = createRoute({ getParentRoute: () => root, path: "/chief" });
  const projects = createRoute({
    getParentRoute: () => root,
    path: "/zerops",
    validateSearch: (raw: Record<string, unknown>) => ({
      ...parseProjectsSearch(raw),
      ...environmentSetUpSearch(raw),
    }),
  });
  const history = createMemoryHistory({ initialEntries: ["/chief"] });
  const router = createRouter({ routeTree: root.addChildren([chief, projects]), history });
  await router.load();
  expect(router.state.matches.at(-1)?.routeId).toBe("/chief");

  await router.navigate(environmentSetUpLocation(appId, "stage"));
  const destination = router.state.matches.at(-1);
  expect(destination?.routeId).toBe("/zerops");
  const search = destination?.search ?? {};
  expect(parseEnvironmentSetUp("setUp" in search ? search.setUp : undefined)).toEqual({
    groupId: appId,
    role: "stage",
  });

  await router.navigate(closeEnvironmentSetUpLocation);
  expect(router.state.location.href).toBe("/zerops");
  expect(history.length).toBe(2);
});
