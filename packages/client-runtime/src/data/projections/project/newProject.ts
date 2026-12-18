/**
 * May the reader make a project in this organization, and if not, why: the organization's
 * `create_app` from the person's Zerops membership alone (`organizationOfferStates`, HQ's
 * `AppPermission`), never waiting on HQ's navigation or the project roster. The one home of
 * `project.create`.
 *
 * @module data/projections/project/newProject
 */
import { createAppClosedWords } from "../../../zerops/hq/refusals.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { organizationOffer, organizationOfferStates } from "../permissionFacts.ts";

/**
 * `open`: Create stands. `unread`: the membership is not read yet; the form stands with Create
 * held, never drawn as a no. `closed`: refused, or the membership could not be read, in words
 * that say which.
 */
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
    const state = organizationOffer(read.derived(organizationOfferStates, orgId), "create_app");
    switch (state.kind) {
      case "allowed":
        return OPEN;
      case "unknown":
        return UNREAD;
      case "refused":
      case "unreadable":
        return { kind: "closed", reason: createAppClosedWords(state) };
    }
  },
  equals: sameValue,
} satisfies Projection<string, NewProjectRead>;
