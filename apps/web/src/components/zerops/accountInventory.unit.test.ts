import { RegistryContext } from "@effect/atom-react";
import { accountReadsAtom, makeAccountStore } from "@t3tools/client-runtime/data";
import {
  fixtureOrganization,
  liveProjects,
  membershipInputs,
  ORG,
} from "@t3tools/client-runtime/data/fixtures";
import { AtomRegistry } from "effect/reactivity";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { inventoryReadAtom } from "~/state/zerops";
import {
  type Inventory,
  useZeropsInventory,
  withheldProjectNotices,
} from "~/zerops/inventoryContext";
import { accountFootLine } from "~/zerops/inventoryTrouble.logic";

function Projects() {
  const inventory = useZeropsInventory();
  return createElement(
    "ul",
    null,
    inventory.projects.map(({ id, name }) =>
      createElement("li", { key: id, "data-project-id": id }, name),
    ),
  );
}

function seededInventory(show: boolean) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  for (const input of membershipInputs("OWNER")) store.dispatch(input);
  for (const input of liveProjects(ORG, [{ id: "p1", name: "Shop" }])) store.dispatch(input);
  registry.set(accountReadsAtom, {
    data: store.data,
    organization: show ? fixtureOrganization(ORG) : null,
    demandDetail: () => () => {},
    renewHeld: () => {},
  });
  return {
    registry,
    render: () =>
      renderToStaticMarkup(
        createElement(RegistryContext, { value: registry }, createElement(Projects)),
      ),
  };
}

// witness: apps/web/src/state/zerops.ts | data.project(inventoryContents, { organization, viewer }) → data.project(inventoryContents, { organization, viewer: undefined })
it("MN170: The inventory and a render of its projects read the account's listing synchronously; breaks: a Kit state has no projects without mounting the product.", () => {
  const { registry, render } = seededInventory(true);
  expect(registry.get(inventoryReadAtom)?.projects).toMatchObject([{ id: "p1", name: "Shop" }]);
  expect(render()).toContain('data-project-id="p1">Shop<');
  registry.dispose();
});

// witness: apps/web/src/zerops/inventoryContext.ts | if (inventory === null) throw new Error("Zerops inventory requires a verified account."); → if (inventory === null) return { projects: [], projectRefs: new Map(), authority: new Map(), lost: new Set(), deleted: [], isLoading: true, error: null };
it("MN171: Without a selected organization, the account inventory is null and a screen that requires it throws; breaks: a signed-out screen can read another organization's inventory.", () => {
  const { registry, render } = seededInventory(false);
  expect(registry.get(inventoryReadAtom)).toBeNull();
  expect(render).toThrow();
  registry.dispose();
});

// witness: apps/web/src/zerops/inventoryContext.ts | if (inventory.deleted.includes(projectId) || movedAway.has(projectId)) continue; → if (inventory.deleted.includes(projectId)) continue;
it("MN-MOVEDNOTICE: Projects & Mates says nothing of the reader's access to a project another organization has now, and still says it of one they lost; breaks: home reads Your access to this project changed over a Production that moved.", () => {
  const { registry } = seededInventory(true);
  const read = registry.get(inventoryReadAtom)!;
  const denied: Inventory = {
    ...read,
    authority: new Map(
      [...read.authority.keys()].map(
        (key) => [key, { kind: "withheld", reason: "access-denied", cause: null }] as const,
      ),
    ),
  };
  expect(withheldProjectNotices(denied, new Set())).toEqual([
    "Your access to this project changed.",
  ]);
  expect(withheldProjectNotices(denied, new Set(["p1"]))).toEqual([]);
  registry.dispose();
});

// witness: apps/web/src/zerops/inventoryTrouble.logic.ts | if (!input.unanswered) return null; → // said always
it("MN172: While Zerops answers, the account line says nothing, a Try now pressed before it answered included; breaks: a healthy account says Zerops is not answering.", () => {
  expect(accountFootLine({ unanswered: false, attempt: "idle" })).toBeNull();
  expect(accountFootLine({ unanswered: false, attempt: "still" })).toBeNull();
});

// witness: apps/web/src/zerops/inventoryTrouble.logic.ts | input.attempt === "still" ? STILL_UNANSWERED : UNANSWERED → UNANSWERED
it("MN173: While Zerops answers nothing the account line offers Try now, and once a try did not help says so and offers it again; breaks: a press that changed nothing reads as no press at all.", () => {
  expect(accountFootLine({ unanswered: true, attempt: "idle" })).toEqual({
    sentence: "Zerops isn't answering. Trying again…",
    action: "try-now",
  });
  expect(accountFootLine({ unanswered: true, attempt: "still" })).toEqual({
    sentence: "Still not answering. Trying again…",
    action: "try-now",
  });
});
