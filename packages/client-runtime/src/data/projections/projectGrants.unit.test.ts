import { expect, it } from "vite-plus/test";

import { liveZerops, ORG } from "../__fixtures__/account.ts";
import { projectFamily, ROUTE_PROJECT } from "../families/project.ts";
import { emptyAccount } from "../model.ts";
import { reduceAccount } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { projectsGrants, projectsGrantsSeen } from "./projectGrants.ts";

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

// witness: packages/client-runtime/src/data/families/project.ts | onSome: ({ userRoles }) => ({ ...answer, plainGrants: userRoles }), → onSome: () => answer,
it("PJ-GRANTS-AHEAD: A project's own row read ahead of the roster names everybody's grants to draw, and its people still read as being read; breaks: a page's people wait for the organization's whole list", () => {
  const read = projectFamily.details!.find(({ suffix }) => suffix === ROUTE_PROJECT)!;
  const grants = [{ clientUserId: "colleague", roleCode: "OWNER" }];
  const row = { id: "p", name: "p", status: "ACTIVE", clientId: ORG, userRoles: grants };
  const listed = read.zerops!.items!(row, { orgId: ORG, ownerId: "p" })!.map((raw) =>
    projectFamily.zerops!.decode(raw),
  );
  expect(listed.map((one) => one?.value.plainGrants)).toEqual([grants]);
  // A row that names only the viewer's own grant stands without anybody's.
  const own = { ...row, userRoles: [{ mine: true, roleCode: "READ_ONLY" }] };
  expect(
    read.zerops!.items!(own, { orgId: ORG, ownerId: "p" })!.map(
      (raw) => projectFamily.zerops!.decode(raw)?.value,
    ),
  ).toMatchObject([{ viewerRoleCode: "READ_ONLY" }]);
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

// witness: packages/client-runtime/src/data/projections/projectGrants.ts | demand: (_read, { projectIds }) => projectIds.map(rowAhead), →
it("PJ-GRANTS-SEEN: Grants a screen only says ask for the row read ahead alone, before the projects' changes are followed and after; breaks: a project's page asks Zerops for each of its projects twice at every opening", () => {
  const followed = liveZerops({ running: [], projects: [{ id: "p" }] }).reduce(
    (current, input) => reduceAccount(current, input).state,
    emptyAccount,
  );
  for (const state of [emptyAccount, followed])
    expect(projectsGrantsSeen.demand?.(readsOfState(state), grantsKey)).toEqual([
      { family: "project", listing: ROUTE_PROJECT, ownerId: "p" },
    ]);
});
