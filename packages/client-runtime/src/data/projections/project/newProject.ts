import { projectPress, UNREAD_PRESS } from "../../../zerops/hq/projectPress.ts";
import { hqOrganizationScope } from "../../families/hqNavigation.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { currentScope } from "../projectPress.ts";

export type NewProjectRead =
  | { readonly kind: "open" }
  | { readonly kind: "unread" }
  | { readonly kind: "closed"; readonly reason: string };

const OPEN: NewProjectRead = { kind: "open" };
const UNREAD: NewProjectRead = { kind: "unread" };

/** Facts `project.create` · May the reader make a project here? · Key: the organization. */
export const newProjectOfOrganization = {
  name: "newProject",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const org = read.fact("hqOrganization", orgId);
    if (
      org.kind !== "known" ||
      org.scope !== hqOrganizationScope(orgId) ||
      !currentScope(read, org.scope)
    )
      return UNREAD;
    const answer = projectPress(org.value, "create_app");
    if (answer === UNREAD_PRESS) return UNREAD;
    return answer.kind === "offered" ? OPEN : { kind: "closed", reason: answer.why };
  },
  equals: sameValue,
} satisfies Projection<string, NewProjectRead>;
