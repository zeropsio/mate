import { expect, it } from "vite-plus/test";

import { ASK_TO_CREATE_PROJECTS } from "../../../zerops/hq/refusals.ts";
import { membershipInputs } from "../../__fixtures__/membership.ts";
import { emptyAccount } from "../../model.ts";
import { reduceAccount, type AccountInput } from "../../reducer.ts";
import { readsOfState } from "../../store.ts";
import { newProjectOfOrganization } from "./newProject.ts";

const readsOf = (inputs: ReadonlyArray<AccountInput>) =>
  readsOfState(inputs.reduce((state, input) => reduceAccount(state, input).state, emptyAccount));

/** New project for a member of `role`, with only their Zerops membership read: no HQ, no roster. */
const newProjectTo = (role: string, mayCreate: boolean) =>
  newProjectOfOrganization.derive(readsOf(membershipInputs(role, mayCreate)), "org");

/** The next organization's membership read, the person an Owner of `org` and a Basic user there. */
const belongingToBoth = (): AccountInput[] =>
  membershipInputs("BASIC_USER", false, 1, "next").map((input) =>
    input.kind !== "baseline-commit"
      ? input
      : {
          ...input,
          rows: input.rows.map((row) =>
            row.family !== "organizationUser"
              ? row
              : {
                  ...row,
                  value: {
                    ...row.value,
                    clientUserList: [
                      {
                        id: "member",
                        clientId: "org",
                        status: "ACTIVE",
                        roleCode: "OWNER",
                        canCreateProjects: false,
                      },
                      ...(row.value.clientUserList ?? []),
                    ],
                  },
                },
          ),
        },
  );

const OPEN = { kind: "open" };
const REFUSED = { kind: "closed", reason: ASK_TO_CREATE_PROJECTS };

/** The membership's read asked for and under way, its answer not in. */
const asked = (orgId: string): AccountInput[] =>
  membershipInputs("OWNER", false, 1, orgId).slice(0, 2);

// witness: packages/shared/src/zeropsRoles.ts | (roleAtLeast(member.roleCode, "ADMIN") || member.canCreateProjects === true) → (roleAtLeast(member.roleCode, "BASIC_USER") || member.canCreateProjects === true)
it("PD-CREATORS: New project and a Chief are offered to an organization's Owner, its Admin and a member Zerops lets create projects, and to nobody else", () => {
  expect(newProjectTo("OWNER", false)).toEqual(OPEN);
  expect(newProjectTo("ADMIN", false)).toEqual(OPEN);
  expect(newProjectTo("NO_ACCESS", true)).toEqual(OPEN);
  expect(newProjectTo("NO_ACCESS", false)).toEqual(REFUSED);
  expect(newProjectTo("READ_ONLY", false)).toEqual(REFUSED);
  expect(newProjectTo("BASIC_USER", false)).toEqual(REFUSED);
});

// witness: packages/client-runtime/src/data/projections/permissionFacts.ts | return membership.status === "failed" || membership.refused ? UNREADABLE : UNREAD; → return membership.status === "failed" || membership.refused ? UNREADABLE : { kind: "known", can: organizationOffers({ member: undefined, project: () => undefined }) };
it("PD-UNREAD: While the person's Zerops membership is not read yet, New project stands with Create held and is never drawn as refused", () => {
  expect(newProjectOfOrganization.derive(readsOf(asked("org")), "org")).toEqual({ kind: "unread" });
});

// witness: packages/client-runtime/src/data/projections/permissionFacts.ts | const UNREADABLE: OrganizationOffersRead = { kind: "unreadable", source: MEMBERSHIP_SOURCE }; → const UNREADABLE: OrganizationOffersRead = { kind: "unknown" };
it("PD-UNREADABLE: A membership read Zerops refused closes New project in words that name the membership as unreadable, never as the person's refusal", () => {
  const refused: AccountInput = {
    kind: "stream",
    key: "zerops:org:organization-user:org",
    now: 2,
    event: {
      kind: "fault",
      jitter: 0,
      fault: { outcome: "definitive-refusal", message: "forbidden" },
    },
  };
  expect(newProjectOfOrganization.derive(readsOf([...asked("org"), refused]), "org")).toEqual({
    kind: "closed",
    reason: "Couldn't read your membership in this organization from Zerops.",
  });
});

// witness: packages/client-runtime/src/data/projections/platformCapabilities.ts | viewer: zeropsClientsFromUser(fact.value).find((org) => org.id === orgId), → viewer: zeropsClientsFromUser(fact.value)[0],
it("PD-SWITCH: After an organization switch New project reads the new organization's membership: an Owner's verdict elsewhere neither opens nor closes it", () => {
  const reads = readsOf([...membershipInputs("OWNER"), ...asked("next")]);
  expect(newProjectOfOrganization.derive(reads, "org")).toEqual(OPEN);
  expect(newProjectOfOrganization.derive(reads, "next")).toEqual({ kind: "unread" });
  // Zerops lists every organization the person belongs to, the one they left first.
  const member = readsOf([...membershipInputs("OWNER"), ...belongingToBoth()]);
  expect(newProjectOfOrganization.derive(member, "org")).toEqual(OPEN);
  expect(newProjectOfOrganization.derive(member, "next")).toEqual(REFUSED);
});
