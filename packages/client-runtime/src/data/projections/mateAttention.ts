/**
 * Each Mate's attention as the menu and the badge read it: the value HQ's relay holds of it,
 * whether that value is of now, and how many of its results the person has not seen, as HQ counts
 * them from that person's acknowledgements.
 *
 * Of now is HQ's last word relaying this very value while its own link to the Mate was up. HQ away
 * (`hqLink`) changes nothing: only a live HQ saying it no longer hears the Mate does. No clock
 * decides it.
 *
 * @module data/projections/mateAttention
 */
import type { MateAttention } from "@t3tools/contracts";

import { SHOWN_MATES } from "../families/mateLink.ts";
import { placementsScope } from "../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";

export interface MateAttentionRead {
  /** The Mate's attention; `null` while none was said. */
  readonly attention: MateAttention | null;
  /** Whether it is the Mate's word of now. */
  readonly live: boolean;
  /** Its results the person has not seen, as HQ counts them; `null` while HQ has not said. */
  readonly unseen: number | null;
}

function attentionOf(read: ProjectionReads, projectId: string, listed: boolean): MateAttentionRead {
  const placement = read.fact("placement", projectId);
  const parts = read.fact("mateParts", projectId);
  const unseen =
    placement.kind === "known" && listed && parts.kind === "known"
      ? (parts.value.unseen ?? null)
      : null;
  const fact = read.fact("mateAttention", projectId);
  if (fact.kind !== "known") return { attention: null, live: false, unseen };
  const relayed = read.fact("hqMate", projectId);
  const relayedNow =
    relayed.kind === "known" &&
    relayed.value.attentionState === "live" &&
    relayed.value.attention !== null &&
    sameValue(relayed.value.attention.source, fact.value.source);
  return { attention: fact.value, live: relayedNow, unseen };
}

/**
 * Whether HQ's navigation is of now: `false` from the moment its link is away until it has said
 * the navigation whole again. A reconnect's grace does not hold it.
 */
export const navigationLive: Projection<string, boolean> = {
  name: "navigationLive",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => read.phase(placementsScope(orgId)) === "live",
  equals: Object.is,
};

export interface MateProjectKey {
  readonly orgId: string;
  readonly projectId: string;
}

/** One logical row, independent of every list or subset a surface draws. */
export const mateAttention: Projection<MateProjectKey, MateAttentionRead> = {
  name: "mateAttention",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) =>
    attentionOf(read, projectId, read.members(placementsScope(orgId)).ids.includes(projectId)),
  equals: sameValue,
};

/** The Mates HQ places, plus the Mates this page shows of this organization or of none. */
export const attentionProjects: Projection<string, ReadonlyArray<string>> = {
  name: "attentionProjects",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const ids = new Set(read.members(placementsScope(orgId)).ids);
    for (const key of read.index(SHOWN_MATES.name, SHOWN_MATES.key)) {
      const link = read.fact("mateLink", key);
      if (link.kind === "known" && (link.value.orgId === null || link.value.orgId === orgId))
        ids.add(link.value.projectId);
    }
    return [...ids].sort();
  },
  equals: sameValue,
};

/** Pure subset composition for callers that already hold current membership; never cached by list. */
function readAttentionProjects(
  read: ProjectionReads,
  { orgId, projectIds }: { readonly orgId: string; readonly projectIds: ReadonlyArray<string> },
): Readonly<Record<string, MateAttentionRead>> {
  const listed = new Set(read.members(placementsScope(orgId)).ids);
  return Object.fromEntries(projectIds.map((id) => [id, attentionOf(read, id, listed.has(id))]));
}

/** Enumerating consumers share one reader per organization, regardless of list order or churn. */
export const matesAttention: Projection<string, Readonly<Record<string, MateAttentionRead>>> = {
  name: "matesAttention",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    // Membership is read once even when every Mate has an attention value.
    const membership = read.members(placementsScope(orgId));
    const members = {
      ...read,
      members: (scope: Parameters<ProjectionReads["members"]>[0]) =>
        scope === placementsScope(orgId) ? membership : read.members(scope),
    };
    return readAttentionProjects(members, {
      orgId,
      projectIds: attentionProjects.derive(members, orgId),
    });
  },
  equals: sameValue,
};
