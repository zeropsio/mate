import { expect, it } from "vite-plus/test";

import { liveProjects } from "../__fixtures__/account.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { emptyAccount } from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { creditOffers, platformCapabilities, platformMembership } from "./platformCapabilities.ts";

const stateOf = (inputs: AccountInput[]) =>
  inputs.reduce((s, i) => reduceAccount(s, i).state, emptyAccount);

/** What the organization member can do when the only project names their role. */
const overridden = (role: string) => {
  const reads = readsOfState(
    stateOf([
      ...liveProjects("org", [
        {
          id: "p",
          userRoles: [
            { clientUserId: "member", roleCode: role },
            { clientUserId: "user", roleCode: "OWNER" },
          ],
        },
      ]),
      ...membershipInputs("BASIC_USER"),
    ]),
  );
  const key = { orgId: "org", viewer: platformMembership.derive(reads, "org").viewer };
  return {
    operates: platformCapabilities.derive(reads, { ...key, projectId: "p" }).operate,
    reach: platformCapabilities.derive(reads, key).reach,
  };
};

// witness: packages/client-runtime/src/zerops/mateAccess.ts | entry.clientUserId === input.viewer.membershipId → entry.clientUserId === input.viewer.id
it("PJ28: A person's role on a project, where the project names one, replaces their organization role there", () => {
  expect(overridden("OWNER")).toEqual({ operates: true, reach: "administer" });
  expect(overridden("ADMIN")).toEqual({ operates: true, reach: "administer" });
  expect(overridden("BASIC_USER")).toEqual({ operates: true, reach: "work" });
  expect(overridden("READ_ONLY")).toEqual({ operates: false, reach: "read" });
  expect(overridden("NO_ACCESS")).toEqual({ operates: false, reach: "none" });
});

const creditTo = (role: string, canEditFinances: boolean) => {
  const reads = readsOfState(stateOf([...liveProjects("org", [{ id: "p" }])]));
  const viewer = {
    id: "org",
    name: "Org",
    membershipId: "member",
    roleCode: role,
    canEditFinances,
  };
  return creditOffers(platformCapabilities.derive(reads, { orgId: "org", viewer }));
};

// witness: packages/client-runtime/src/data/projections/platformCapabilities.ts | member.roleCode === "OWNER" → roleAtLeast(member.roleCode, "ADMIN")
it("PJ30: Adding the organization's credit is offered to its Owner and to any member who may edit finances, and to nobody else", () => {
  expect(creditTo("OWNER", false)).toEqual({ addCredit: true });
  expect(creditTo("ADMIN", false)).toEqual({ addCredit: false });
  expect(creditTo("ADMIN", true)).toEqual({ addCredit: true });
  expect(creditTo("BASIC_USER", true)).toEqual({ addCredit: true });
  expect(creditTo("NO_ACCESS", false)).toEqual({ addCredit: false });
});
