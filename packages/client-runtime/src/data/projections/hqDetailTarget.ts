import { hqAppsScope, placementsScope } from "../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";

interface HqDetailTarget {
  readonly kind: "app" | "mate";
  readonly id: string;
  readonly shownOrgId: string | null;
  readonly sessionOrgId: string | null;
}

interface HqDetailKey {
  readonly orgId: string;
  readonly id: string;
}

function appListed(read: ProjectionReads, orgId: string, id: string): boolean {
  return (
    read.members(hqAppsScope(orgId)).ids.includes(id) && read.fact("hqApp", id).kind === "known"
  );
}

/** HQ detail demand follows only a target its own navigation places in the selected session. */
export const hqDetailTarget: Projection<HqDetailTarget, HqDetailKey | null> = {
  name: "hqDetailTarget",
  keyOf: ({ kind, id, shownOrgId, sessionOrgId }) =>
    JSON.stringify([kind, id, shownOrgId, sessionOrgId]),
  equals: sameValue,
  derive: (read, { kind, id, shownOrgId, sessionOrgId }) => {
    if (shownOrgId === null || shownOrgId !== sessionOrgId) return null;
    const key = { orgId: shownOrgId, id };
    if (kind === "app") return appListed(read, shownOrgId, id) ? key : null;
    if (!read.members(placementsScope(shownOrgId)).ids.includes(id)) return null;
    const placement = read.fact("placement", id);
    if (placement.kind !== "known" || placement.value.mate == null) return null;
    const appId = placement.value.appId;
    return appId != null && appListed(read, shownOrgId, appId) ? key : null;
  },
};
