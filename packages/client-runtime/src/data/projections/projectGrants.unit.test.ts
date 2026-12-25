import { expect, it } from "vite-plus/test";

import { liveZerops, ORG } from "../__fixtures__/account.ts";
import { emptyAccount } from "../model.ts";
import { reduceAccount } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { projectsGrants } from "./projectGrants.ts";

// witness: packages/client-runtime/src/data/projections/projectGrants.ts | grants = fact.value.userRoles ?? fact.value.plainGrants; → grants = fact.value.userRoles ?? [];
it("PJ37: A project that is only listed names nobody's grants yet: its grants read as reading, never as none", () => {
  const listed = liveZerops({ running: [], projects: [{ id: "p" }] }).reduce(
    (current, input) => reduceAccount(current, input).state,
    emptyAccount,
  );
  expect(
    projectsGrants.derive(readsOfState(listed), { orgId: ORG, projectIds: ["p"] })["p"],
  ).toEqual({ grants: undefined, status: "loading" });
});

const grantsKey = { orgId: ORG, projectIds: ["p"] };

// witness: packages/client-runtime/src/data/projections/projectGrants.ts | followed(read, orgId) || → true ||
it("PJ-GRANTS-ONCE: Grants drawn before the projects' changes are followed ask for the project's own row only once they are", () => {
  const demanded = (state: typeof emptyAccount) =>
    projectsGrants.demand?.(readsOfState(state), grantsKey);
  const followed = liveZerops({ running: [], projects: [{ id: "p" }] }).reduce(
    (current, input) => reduceAccount(current, input).state,
    emptyAccount,
  );
  expect([demanded(emptyAccount), demanded(followed)]).toEqual([
    [],
    [{ family: "project", listing: "project", ownerId: "p" }],
  ]);
});
