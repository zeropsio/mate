/**
 * Whether an application's GitHub issue source is down, as HQ's navigation answers its health
 * from its last comment attempt (`intake.health`). The one home of `project.intakeDown`.
 *
 * @module data/projections/project/projectIntakeDown
 */
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import type { HqAppKey } from "../hqAppDetail.ts";
import { hqNavigation } from "../hqNavigation.ts";
import type { SourceDown } from "./index.ts";
import { sourceDownOf } from "./sourceDown.ts";

/**
 * Facts `project.intakeDown` · Is this application's GitHub issue source down, since when, and
 * why? `null` while it delivers, before its first attempt, and where it has no intake.
 * · Demand: navigation (key: the organization and the application).
 */
export const intakeDownOfProject = {
  name: "projectIntakeDown",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const app = read.derived(hqNavigation, orgId).structure?.apps.find(({ id }) => id === appId);
    return sourceDownOf(app?.intake?.health);
  },
  equals: sameValue,
} satisfies Projection<HqAppKey, SourceDown | null>;
