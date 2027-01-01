/**
 * One member's own grants, project by project (`GET /client-user/{id}/roles`): the projects a
 * member reaches beyond their organization role, in one read of theirs rather than every project's
 * row. Metadata, never a credential. No stream carries a change made elsewhere, so a screen that
 * names the member's projects reads it again after {@link MEMBER_ROLES_FRESH_MS}. Our own write, an
 * access change that HQ ran for them (`operations/accessChangeEnds.ts`) and the person's Try again
 * read it at once.
 *
 * @module data/families/memberProjectRoles
 */
import { isKnownRole } from "@t3tools/shared/zeropsRoles";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ProjectGrantEntry } from "../../zerops/appAccess.ts";
import type { ScopeKey } from "../model.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

type MemberProjectRolesValue = ReadonlyArray<ProjectGrantEntry>;

declare module "../model.ts" {
  interface FamilyValues {
    readonly memberProjectRoles: MemberProjectRolesValue;
  }
}

const Grant = Schema.Struct({ projectId: Schema.String, roleCode: Schema.String });
const Answer = Schema.Struct({
  projectRoleList: Schema.Array(Grant),
});
const decodeAnswer = Schema.decodeUnknownOption(Answer);

/** How long a member's grants stand before a screen that names them reads them again. */
export const MEMBER_ROLES_FRESH_MS = 5 * 60_000;

export const memberProjectRolesFamily: FamilySpec<"memberProjectRoles"> = {
  family: "memberProjectRoles",
  authority: "zerops",
  scope: { source: "zerops", suffix: "member-roles", leaving: "removed", demand: "detail" },
  sampled: {
    path: ({ ownerId }) => `/client-user/${encodeURIComponent(ownerId)}/roles`,
    decode: (answer) =>
      Option.match(decodeAnswer(answer), {
        onNone: () => null,
        onSome: ({ projectRoleList }) => {
          const projects = new Set<string>();
          for (const { projectId, roleCode } of projectRoleList) {
            if (!projectId.trim() || projects.has(projectId) || !isKnownRole(roleCode)) return null;
            projects.add(projectId);
          }
          return projectRoleList;
        },
      }),
    freshMs: MEMBER_ROLES_FRESH_MS,
  },
};

/** The grants of the membership `clientUserId`, read under `orgId`'s link. */
export const memberRolesScope = (orgId: string, clientUserId: string): ScopeKey =>
  scopeOf(memberProjectRolesFamily, orgId, clientUserId);
