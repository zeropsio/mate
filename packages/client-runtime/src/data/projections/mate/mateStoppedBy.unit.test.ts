import type { HqActivityActor } from "@t3tools/shared/hqActivity";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { liveZerops, ORG } from "../../__fixtures__/account.ts";
import { seedHqNavigation } from "../../__fixtures__/hqNavigation.ts";
import { membershipInputs } from "../../__fixtures__/membership.ts";
import { makeAccountStore } from "../../store.ts";
import { mateRecovery } from "../mateRecovery.ts";

const key = { orgId: ORG, projectId: "p", serviceId: "s" };
const AT = "2026-12-26T13:14:00Z";

function stoppedMate(status: "STOPPED" | "ACTIVE") {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({
    projects: [{ id: "p" }],
    services: [{ id: "s", projectId: "p", status }],
    running: [],
  }).forEach(store.dispatch);
  membershipInputs("OWNER", true, 1, ORG).forEach(store.dispatch);
  return (actor?: HqActivityActor, people?: Record<string, { name: string }>) => {
    seedHqNavigation(store, ORG, {
      structure: {
        apps: [
          {
            id: "a",
            name: "Shop",
            births: [],
            projects: [
              { projectId: "p", name: "Shop - Ana", kind: "mate", mate: { face: "rose:seal" } },
            ],
          },
        ],
        ungrouped: [],
      },
      ...(actor === undefined ? {} : { stoppedBy: { p: { at: AT, actor } } }),
      ...(people === undefined ? {} : { people }),
    });
    return registry.get(store.data.project(mateRecovery, key)).stoppedBy;
  };
}

// witness: packages/client-runtime/src/data/projections/mate/mateStoppedBy.ts | if (read.fact("organizationMembers", orgId).kind !== "known") return undefined; →
it("PJ-STOPPEDBY: A stopped Mate's owner reads who stopped it by name and when, themselves as you, a person the organization no longer lists as somebody, and nobody while the member list is unread or HQ names nobody; breaks: the page says somebody stopped the Mate for the second its member list takes to come", () => {
  const read = stoppedMate("STOPPED");
  const nina: HqActivityActor = { kind: "person", userId: "nina" };
  expect(read()).toBeUndefined();
  expect(read(nina)).toBeUndefined();
  expect(read(nina, { nina: { name: "Nina Hale" } })).toEqual({ by: "Nina", at: AT });
  expect(read({ kind: "person", userId: "gone" })?.by).toBe("somebody");
  expect(read({ kind: "person", userId: "user" })?.by).toBe("you");
  expect(read({ kind: "mate", mateProjectId: "p", forUserId: null })?.by).toBe("itself");
  expect(read({ kind: "token" })?.by).toBe("an access token");
  expect(read({ kind: "operator" })).toBeUndefined();
  expect(stoppedMate("ACTIVE")(nina, { nina: { name: "Nina Hale" } })).toBeUndefined();
});
