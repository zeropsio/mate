import { ZeropsUserId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { makeAccountStore } from "../store.ts";
import { applicationAgents, usualAgent } from "./mate/index.ts";

const orgId = "org";
const person = ZeropsUserId.make("person");
const mate = (projectId: string) => ({
  projectId,
  name: projectId,
  kind: "mate",
  mate: { face: "" },
});
const structure = {
  apps: [{ id: "shop", name: "Shop", projects: [mate("ada"), mate("bo"), mate("cy")] }],
  ungrouped: [mate("lone")],
} as const;
const signedInNow = {
  ada: { codex: person, github: person },
  bo: { "claude-code": person },
};

// witness: packages/client-runtime/src/data/projections/mate/index.ts | byMate[projectId] = BirthAgent.literals.filter((agent) => signers[agent] !== undefined); → byMate[projectId] = [];
it("PJ-MATE-SIGNED-AGENTS: Each Mate's agents are the ones a person is signed in with, before any project is read", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const read = store.data.project(applicationAgents, { orgId, appId: "shop" });
  expect(registry.get(read).read).toBe(false);
  seedHqNavigation(store, orgId, { structure, signedInNow });
  expect(registry.get(read)).toEqual({
    byMate: { ada: ["codex"], bo: ["claude-code"], cy: [] },
    read: true,
  });
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | id === projectId ? [] : [agents], → [agents],
it("PJ-USUAL-AGENT: A new Mate's usual agent is the one its application's other Mates use most", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const usual = (projectId: string) =>
    registry.get(store.data.project(usualAgent, { orgId, projectId }));
  expect(usual("cy")).toEqual({ usual: null, settled: false });
  seedHqNavigation(store, orgId, { structure, signedInNow });
  expect(usual("cy")).toEqual({ usual: "claude-code", settled: true });
  expect(usual("bo")).toEqual({ usual: "codex", settled: true });
  expect(usual("lone")).toEqual({ usual: null, settled: true });
});
