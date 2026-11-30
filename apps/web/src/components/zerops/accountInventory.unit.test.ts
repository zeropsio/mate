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
import { useZeropsInventory } from "~/zerops/inventoryContext";
import { accountTroubleOf } from "~/zerops/inventoryTrouble.logic";

const retry = () => {};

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

// witness: apps/web/src/zerops/inventoryTrouble.logic.ts | const trouble = read.trouble === null ? null : read.trouble === "retrying" ? UNANSWERED : REFUSED; → const trouble = read.trouble === null ? REFUSED : read.trouble === "retrying" ? UNANSWERED : REFUSED;
it("MN172: A live inventory with no trouble draws no account notice; breaks: a healthy listing says Zerops is not answering.", () => {
  expect(accountTroubleOf({ live: true, trouble: null }, "Shop", retry)).toEqual({
    trouble: null,
    unanswered: false,
    subject: null,
    retry,
  });
});

// witness: apps/web/src/zerops/inventoryTrouble.logic.ts | retrying: true, → retrying: false,
it("MN173: While the inventory reconnects, the notice names the organization and offers the account's retry; breaks: the notice reports a refusal during recovery.", () => {
  const recovering = accountTroubleOf({ live: false, trouble: "retrying" }, "Shop", retry);
  expect(recovering).toMatchObject({
    trouble: { tryNow: true, retrying: true },
    unanswered: true,
    retry,
  });
  expect(recovering.subject).toContain("Shop");
});

// witness: apps/web/src/zerops/inventoryTrouble.logic.ts | retrying: false, → retrying: true,
it("MN174: A refused inventory offers the account's retry and does not say the source is still retrying; breaks: a refusal says it will recover by itself.", () => {
  const refused = accountTroubleOf({ live: false, trouble: "refused" }, "Shop", retry);
  expect(refused).toMatchObject({
    trouble: { tryNow: true, retrying: false },
    unanswered: true,
    retry,
  });
});
