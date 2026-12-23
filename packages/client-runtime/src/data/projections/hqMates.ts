/**
 * Each Mate HQ places, as HQ relays it: whether it is online and its report's summary, by project,
 * read from the navigation's `mate:<projectId>` key (`hqMate`). A Mate HQ said nothing of yet is
 * absent; one it relayed keeps its last word while HQ is away (`hqLink`): HQ away says nothing of
 * a Mate.
 *
 * @module data/projections/hqMates
 */
import type { MateLiveView } from "@t3tools/shared/hqMates";
import { MATE_PREVIEWS_PROTOCOL } from "@t3tools/shared/mateLink";
import type { HqPresence, Reachability } from "../../zerops/environments/index.ts";
import type { HqLinkRefusal } from "../../zerops/hq/client.ts";

import { hqMatesScope } from "../families/hqMate.ts";
import { hqMateReportScope } from "../families/hqMateReport.ts";
import {
  hqStructuresScope,
  hqBirthsScope,
  placementsScope,
  type HqBirthValue,
} from "../families/hqNavigation.ts";
import type { ScopeKey } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import type { MateProjectKey } from "./mateAttention.ts";
import { sameValue } from "./equal.ts";
import { scopeSlow } from "./freshness.ts";
import { zeropsPeople } from "./zeropsPeople.ts";

export interface HqMatesRead {
  readonly mates: Readonly<Record<string, MateLiveView>>;
}

export const hqMates: Projection<string, HqMatesRead> = {
  name: "hqMates",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const mates: Record<string, MateLiveView> = {};
    for (const projectId of read.members(placementsScope(orgId)).ids) {
      const fact = read.fact("hqMate", projectId);
      if (fact.kind !== "known") continue;
      mates[projectId] = { presence: fact.value.presence, ...fact.value.overview };
    }
    return { mates };
  },
  equals: sameValue,
};

/**
 * Whether HQ answered for this Mate: its summary on the navigation, or the answer to the open
 * Mate's demand of its report (`hqMateReport`), a definitive refusal included.
 */
export const hqMateAnswered: Projection<MateProjectKey, boolean> = {
  name: "hqMateAnswered",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    const scope = hqMateReportScope(orgId, projectId);
    return (
      read.fact("hqMate", projectId).kind === "known" ||
      read.fact("hqMateReport", projectId).kind === "known" ||
      read.coverage(scope) === "complete" ||
      read.phase(scope) === "refused"
    );
  },
  equals: Object.is,
};

/**
 * Where HQ's index of the Mates the reader observes stands for the organization — whether it may
 * still name the project an environment's Mate serves:
 *
 * - `answered`: its placements and the Mates' summaries are read whole, and each placed Mate's
 *   summary names the environment it serves, the navigation carries no summary of it (HQ relays
 *   nothing of it to this reader), or it never connected (`neverConnected`): an environment none
 *   of them names is none of its Mates. What it said so stands through a later outage.
 * - `slow`: that answer is not whole, and a scope it waits on is slow (`scopeSlow`): HQ's
 *   connection is open and the scope still waits past a first answer's patience — the menu's own
 *   word for HQ slow.
 * - `due`: that answer is not whole — placements or summaries unread, a row of them unknown, or a
 *   placed Mate's summary naming no environment — and nothing says HQ is slow. Its silence proves
 *   nothing; an outage is the menu's to say (`hqOutage`).
 */
export type HqIndexWord = "answered" | "slow" | "due";

export const hqIndexWord: Projection<string, HqIndexWord> = {
  name: "hqIndexWord",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const placements = placementsScope(orgId);
    const summaries = hqMatesScope(orgId);
    const waiting: ScopeKey[] = [];
    if (read.coverage(placements) !== "complete") waiting.push(placements);
    if (read.coverage(summaries) !== "complete") waiting.push(summaries);
    for (const projectId of read.members(placements).ids) {
      const placement = read.fact("placement", projectId);
      if (placement.kind !== "known") {
        waiting.push(placements);
        continue;
      }
      if (placement.value.mate == null || neverConnected(read, projectId, placement.value.appId))
        continue;
      const mate = read.fact("hqMate", projectId);
      if (mate.kind !== "known" || mate.value.overview.identity?.environmentId != null) continue;
      waiting.push(summaries);
    }
    if (waiting.length === 0) return "answered";
    return waiting.some((scope) => scopeSlow(read, scope)) ? "slow" : "due";
  },
  equals: Object.is,
};

/**
 * Whether HQ says the project's Mate never connected: its application still holds the Mate's
 * birth open. HQ ends a birth on the Mate's first admitted link (mate-hq `matelink/link.go`, the
 * `hq_birth_intent SET ended_at` on link) and lists only open ones (`structure/read.go`,
 * `ended_at IS NULL`), so an open birth bound to the project is a Mate that has never had the
 * HQ link a conversation's ticket needs. A Chief's birth stays open past its link until it is
 * registered, and an adopted one may name a Mate that linked before: neither says so.
 */
function neverConnected(
  read: ProjectionReads,
  projectId: string,
  appId: string | null | undefined,
): boolean {
  if (appId == null) return false;
  const structure = read.fact("hqStructure", appId);
  return (
    structure.kind === "known" &&
    (structure.value.births ?? []).some(
      (birth) => birth.projectId === projectId && birth.chief !== true && birth.adopted !== true,
    )
  );
}

function overviewOf(
  read: ProjectionReads,
  { orgId, projectId }: MateProjectKey,
): MateLiveView | null {
  if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return null;
  const fact = read.fact("hqMate", projectId);
  return fact.kind === "known" ? { presence: fact.value.presence, ...fact.value.overview } : null;
}

export const hqMateOverview: Projection<MateProjectKey, MateLiveView | null> = {
  name: "hqMateOverview",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: overviewOf,
  equals: sameValue,
};

/** Resolve the Chief owner's Zerops user id against the organization's member list. */
function chiefOwnerName(read: ProjectionReads, orgId: string, userId: string): string {
  return zeropsPeople(read, orgId).get(userId)?.name ?? "another person";
}

/** A targeted HQ refusal names an inaccessible Chief without adding it to personal navigation. */
export const hqMateRefusal: Projection<
  MateProjectKey,
  Extract<Reachability, { readonly kind: "refused-role" }> | null
> = {
  name: "hqMateRefusal",
  keyOf: hqMateOverview.keyOf,
  derive: (read, { orgId, projectId }) => {
    const stream = read.stream(hqMateReportScope(orgId, projectId));
    return stream.phase === "refused" && stream.fault?.code === "chief_owner_required"
      ? { kind: "refused-role", chiefOwnerName: chiefOwnerName(read, orgId, stream.fault.message) }
      : null;
  },
  equals: sameValue,
};

/**
 * Facts: `hqMate`'s overview identity. Question: does this Mate wake its asleep previews when a
 * person opens one (`MATE_PREVIEWS_PROTOCOL.wake`)? Demand: the address lists, which list an asleep
 * preview only of such a Mate.
 */
export const mateWakesPreviews: Projection<MateProjectKey, boolean> = {
  name: "mateWakesPreviews",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) =>
    (overviewOf(read, key)?.identity?.previews?.protocol ?? 0) >= MATE_PREVIEWS_PROTOCOL.wake,
  equals: sameValue,
};

/**
 * Facts: `hqMate`'s overview identity. Question: does this Mate also wake a Draft's asleep dev copy
 * when a person opens it (`MATE_PREVIEWS_PROTOCOL.pools`)? Demand: the address lists, which list an
 * asleep Draft only of such a Mate.
 */
export const mateWakesDevCopies: Projection<MateProjectKey, boolean> = {
  name: "mateWakesDevCopies",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) =>
    (overviewOf(read, key)?.identity?.previews?.protocol ?? 0) >= MATE_PREVIEWS_PROTOCOL.pools,
  equals: sameValue,
};

/** Field readers retain access/freshness dependencies without publishing unrelated overview sections. */
export const hqMatePresence: Projection<MateProjectKey, MateLiveView["presence"] | null> = {
  name: "hqMatePresence",
  keyOf: hqMateOverview.keyOf,
  derive: (read, key) => overviewOf(read, key)?.presence ?? null,
  equals: sameValue,
};
/**
 * Where HQ's menu says an online Mate is served; null for one that is not online, whose address
 * nothing should dial, or that the reader may not open.
 */
export const hqMateAddress: Projection<
  MateProjectKey,
  { readonly origin: string; readonly serviceId: string } | null
> = {
  name: "hqMateAddress",
  keyOf: hqMateOverview.keyOf,
  derive: (read, key) => {
    if (overviewOf(read, key)?.presence.online !== true) return null;
    const parts = read.fact("mateParts", key.projectId);
    const placement = read.fact("placement", key.projectId);
    if (parts.kind !== "known" || placement.kind !== "known") return null;
    const { origin } = parts.value;
    const serviceId = placement.value.mate?.serviceId;
    return origin == null || serviceId == null ? null : { origin, serviceId };
  },
  equals: sameValue,
};
/** The open births HQ holds on the project: under its applications and in none. */
function projectBirths(
  read: ProjectionReads,
  { orgId, projectId }: MateProjectKey,
): HqBirthValue[] {
  const births: HqBirthValue[] = [];
  for (const id of read.members(hqStructuresScope(orgId)).ids) {
    const structure = read.fact("hqStructure", id);
    if (structure.kind !== "known") continue;
    for (const birth of structure.value.births ?? [])
      if (birth.projectId === projectId) births.push(birth);
  }
  for (const id of read.members(hqBirthsScope(orgId)).ids) {
    const birth = read.fact("hqBirth", id);
    if (birth.kind === "known" && birth.value.projectId === projectId) births.push(birth.value);
  }
  return births;
}

/**
 * HQ's one word on a Mate's link, which every read of its container obeys. An open birth on its
 * project with no link is `coming`: HQ ends the birth on the Mate's admitted hello, so until then
 * no server is there to ask.
 */
export const hqMateLink: Projection<MateProjectKey, HqPresence | null> = {
  name: "hqMateLink",
  keyOf: hqMateOverview.keyOf,
  derive: (read, key) => {
    const presence = overviewOf(read, key)?.presence ?? null;
    if (presence?.restarting === true)
      return presence.restartFor === "update" ? "updating" : "restarting";
    if (presence?.online === true) return "live";
    if (projectBirths(read, key).length > 0) return "coming";
    return presence === null ? null : "offline";
  },
  equals: Object.is,
};

/**
 * Why HQ refused the hello of the Mate its open birth on the project made, and when: HQ's own
 * verdict, put on the birth; null while HQ refused none, or holds no open birth there.
 */
export const hqMateLinkRefusal: Projection<MateProjectKey, HqLinkRefusal | null> = {
  name: "hqMateLinkRefusal",
  keyOf: hqMateOverview.keyOf,
  derive: (read, key) =>
    projectBirths(read, key).find((birth) => birth.linkRefusal !== undefined)?.linkRefusal ?? null,
  equals: sameValue,
};
export const hqMateLogins: Projection<MateProjectKey, MateLiveView["logins"]> = {
  name: "hqMateLogins",
  keyOf: hqMateOverview.keyOf,
  derive: (read, key) => overviewOf(read, key)?.logins,
  equals: sameValue,
};
export const hqMateReady: Projection<MateProjectKey, boolean | undefined> = {
  name: "hqMateReady",
  keyOf: hqMateOverview.keyOf,
  derive: (read, key) => overviewOf(read, key)?.identity?.runsWithoutSignIn,
  equals: Object.is,
};
