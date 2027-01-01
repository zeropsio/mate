import {
  mayWithin,
  projectPress,
  UNREAD_PRESS,
  type ProjectPress,
} from "../../zerops/hq/projectPress.ts";
import {
  hqAppDeploysScope,
  hqOrganizationScope,
  hqStructuresScope,
  placementsScope,
} from "../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { scopeFreshness } from "./freshness.ts";
import { hqWritesAway } from "./hqLink.ts";
import { mateRestartsAtZerops } from "./mateRestart.ts";

export function currentScope(read: ProjectionReads, scope: Parameters<typeof scopeFreshness>[1]) {
  const freshness = scopeFreshness(read, scope);
  return freshness.live && freshness.complete;
}

/** The organization's own answers, which carry the refusals all of it shares (`mayWithin`). */
export function organizationMay(read: ProjectionReads, orgId: string) {
  const org = read.fact("hqOrganization", orgId);
  const scope = hqOrganizationScope(orgId);
  return org.kind === "known" && org.scope === scope && currentScope(read, scope)
    ? org.value.may
    : undefined;
}

type Key = { readonly orgId: string } & (
  | { readonly appId: string; readonly act: "app_rename" | "app_deletion" }
  | {
      readonly appId: string;
      readonly environmentId: string;
      readonly act: "stage_removal" | "production_removal";
    }
  | {
      readonly projectId: string;
      readonly act:
        | "mate_restart"
        | "mate_rename"
        | "mate_deletion"
        | "mate_stop"
        | "mate_handover"
        | "project_move"
        | "detach";
      /** The computer a Restart is for: Zerops takes it where HQ cannot (`mateRestartsAtZerops`). */
      readonly serviceId?: string | undefined;
    }
);

export const pressOn: Projection<Key, ProjectPress> = {
  name: "pressOn",
  keyOf: (key) => JSON.stringify(key),
  equals: sameValue,
  derive: (read, key) => {
    const away = read.derived(hqWritesAway, key.orgId);
    const unread: ProjectPress = away === null ? UNREAD_PRESS : { kind: "held", why: away };
    if ("projectId" in key) {
      const row = read.fact("placement", key.projectId);
      const { orgId, projectId, serviceId, act } = key;
      if (
        act === "mate_restart" &&
        serviceId !== undefined &&
        read.derived(mateRestartsAtZerops, { orgId, projectId, serviceId })
      ) {
        if (row.kind !== "known") return { kind: "offered" };
        const last = projectPress(row.value.mate, act);
        return last.kind === "absent" ? last : { kind: "offered" };
      }
      if (
        row.kind !== "known" ||
        row.scope !== placementsScope(key.orgId) ||
        !currentScope(read, row.scope)
      )
        return unread;
      if (key.act === "project_move" || key.act === "detach")
        return projectPress(row.value, key.act);
      return projectPress(
        { may: mayWithin(row.value.mate?.may, organizationMay(read, key.orgId)) },
        key.act,
      );
    }
    if ("environmentId" in key) {
      const row = read.fact("hqAppDeploys", key.appId);
      if (
        row.kind !== "known" ||
        row.scope !== hqAppDeploysScope(key.orgId) ||
        !currentScope(read, row.scope)
      )
        return unread;
      const place = row.value.environments?.find((e) => e.id === key.environmentId);
      return projectPress(place && "may" in place ? place : undefined, key.act);
    }
    const row = read.fact("hqStructure", key.appId);
    if (
      row.kind !== "known" ||
      row.scope !== hqStructuresScope(key.orgId) ||
      !currentScope(read, row.scope)
    )
      return unread;
    return projectPress(
      { may: mayWithin(row.value.may, organizationMay(read, key.orgId)) },
      key.act,
    );
  },
};
