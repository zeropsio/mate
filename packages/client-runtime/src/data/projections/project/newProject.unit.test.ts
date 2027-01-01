import { expect, it } from "vite-plus/test";
import { AtomRegistry } from "effect/reactivity";
import { seedHqNavigation } from "../../__fixtures__/hqNavigation.ts";
import { makeAccountStore, readsOfState } from "../../store.ts";
import { newProjectOfOrganization } from "./newProject.ts";

// witness: packages/client-runtime/src/data/projections/project/newProject.ts | if (answer === UNREAD_PRESS) return UNREAD; → if (answer === UNREAD_PRESS) return OPEN;
it("PD-SWITCH: New project takes only the current organization's Create answer and its refusal", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const read = (id: string) => newProjectOfOrganization.derive(readsOfState(store.state()), id);
  const act = "create_app";
  seedHqNavigation(store, "org", { structure: { apps: [], ungrouped: [], may: [{ act }] } });
  expect(read("org")).toEqual({ kind: "open" });
  expect(read("next")).toEqual({ kind: "unread" });
  seedHqNavigation(store, "org", { structure: { apps: [], ungrouped: [] } });
  expect(read("org")).toEqual({ kind: "unread" });
  seedHqNavigation(store, "org", {
    structure: { apps: [], ungrouped: [], may: [{ act, not: "role", line: "Ask an Admin." }] },
  });
  expect(read("org")).toEqual({ kind: "closed", reason: "Ask an Admin." });
  store.close();
  registry.dispose();
});
