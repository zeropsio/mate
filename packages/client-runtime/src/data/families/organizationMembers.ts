/**
 * An organization's members (`GET /client/{id}/user/list`): names, roles and pictures — metadata,
 * never a credential. The list is read once while a screen needs it — its official HQ's anchor,
 * and a person a surface names whom HQ does not — and again after our own write, the person's Try
 * again, or a membership change Zerops pushes (`clientUser`): an invitee joining moves their
 * membership's status, which Zerops pushes as it does any other.
 *
 * @module data/families/organizationMembers
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ZeropsOrganizationMember } from "../../zerops/api/account.ts";
import type { ScopeKey } from "../model.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

type OrganizationMembersValue = ReadonlyArray<ZeropsOrganizationMember>;

declare module "../model.ts" {
  interface FamilyValues {
    readonly organizationMembers: OrganizationMembersValue;
  }
}

/** The list is its own shape, `clientUserList` (measured 2026-09-18), not `items`. */
const Answer = Schema.Struct({
  clientUserList: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  items: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  list: Schema.optionalKey(Schema.Array(Schema.Unknown)),
});
const decodeAnswer = Schema.decodeUnknownOption(Answer);
const Identified = Schema.Struct({ id: Schema.String });
const isMember = Schema.is(Identified);

export const organizationMembersFamily: FamilySpec<"organizationMembers"> = {
  family: "organizationMembers",
  authority: "zerops",
  scope: { source: "zerops", suffix: "members", leaving: "removed", demand: "detail" },
  sampled: {
    path: ({ ownerId }) => `/client/${encodeURIComponent(ownerId)}/user/list?limit=100`,
    decode: (answer) =>
      Option.match(decodeAnswer(answer), {
        onNone: () => null,
        // A row that names nobody is left out alone; its neighbours are the list.
        onSome: (list) =>
          (list.clientUserList ?? list.items ?? list.list ?? []).filter(
            isMember,
          ) as OrganizationMembersValue,
      }),
    // Names and pictures: read once a session, and again only after our own write, an access change
    // HQ ended (`accessChangeEnds`), the person's Try again or a pushed membership change — never on
    // a cadence.
    freshMs: null,
    // Any member's role or status Zerops pushes is read again whole: the frame names no person.
    refreshOn: ({ ownerId }, row) => row.family === "clientUser" && row.value.clientId === ownerId,
  },
};

/** The members of `clientId` — by default the organization shown — read under `orgId`'s link. */
export const membersScope = (orgId: string, clientId = orgId): ScopeKey =>
  scopeOf(organizationMembersFamily, orgId, clientId);
