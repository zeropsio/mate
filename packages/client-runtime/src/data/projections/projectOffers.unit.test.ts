import { applicationOffers, organizationOffers } from "@t3tools/shared/zeropsOffers";
import type { PermissionFacts } from "@t3tools/shared/zeropsPermissions";
import { expect, it } from "vite-plus/test";

import { projectAccess } from "./project/projectOffers.ts";

// witness: packages/client-runtime/src/data/projections/project/projectOffers.ts | const actions = PROJECT_ACTIONS.filter(({ verb }) => hqOffer(org, verb).kind === "allowed").map( → const actions = PROJECT_ACTIONS.filter(({ verb }) => hqOffer(app, verb).kind === "allowed").map(
it("PJ315: A project page offers the organization's rename and delete to whom it allows them, and reads as read-only only where every verb on the application is refused and no release is offered; breaks: a Basic user is offered Delete, or a reader who may release reads as read-only", () => {
  const roles = [
    ["OWNER", false, ["rename", "delete"]],
    ["ADMIN", false, ["rename", "delete"]],
    ["BASIC_USER", false, []],
    ["READ_ONLY", true, []],
  ] as const;
  for (const [roleCode, readOnly, actions] of roles) {
    const permissions: PermissionFacts = {
      member: { roleCode, status: "ACTIVE", canCreateProjects: false },
      project: (id) => (id === "stage" ? {} : undefined),
    };
    const app = applicationOffers(permissions, {
      projectIds: ["stage"],
      placements: [],
      production: null,
    });
    const org = organizationOffers(permissions);
    expect(projectAccess(app, org, false)).toEqual({ actions, readOnly });
    expect(projectAccess(app, org, true).readOnly).toBe(false);
  }
  expect(projectAccess(undefined, undefined, false)).toEqual({ actions: [], readOnly: false });
});
