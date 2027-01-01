import { pressSaid, projectPress, UNREAD_PRESS } from "../../../zerops/hq/projectPress.ts";
import { hqOfferWords } from "../../../zerops/hq/refusals.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { lastOrganizationMay } from "../hqRights.ts";
import { organizationOffer, organizationOfferStates } from "../permissionFacts.ts";

export type NewProjectRead =
  | { readonly kind: "open"; readonly note?: string }
  | { readonly kind: "unread" }
  | { readonly kind: "closed"; readonly reason: string };

const OPEN: NewProjectRead = { kind: "open" };
const UNREAD: NewProjectRead = { kind: "unread" };

/**
 * Facts `project.create` · May the reader make a project here? · Key: the organization. HQ's word;
 * before its first answer the person's Zerops membership says it, and HQ decides the press.
 */
export const newProjectOfOrganization = {
  name: "newProject",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const may = lastOrganizationMay(read, orgId);
    if (may !== undefined) {
      const answer = projectPress({ may }, "create_app");
      if (answer === UNREAD_PRESS) return UNREAD;
      if (answer.kind !== "offered") return { kind: "closed", reason: answer.why };
      const note = pressSaid(answer);
      return note === undefined ? OPEN : { kind: "open", note };
    }
    const state = organizationOffer(read.derived(organizationOfferStates, orgId), "create_app");
    switch (state.kind) {
      case "allowed":
        return OPEN;
      case "unknown":
        return UNREAD;
      default:
        return { kind: "closed", reason: hqOfferWords(state) };
    }
  },
  equals: sameValue,
} satisfies Projection<string, NewProjectRead>;
