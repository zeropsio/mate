/**
 * Who each project HQ places is, for the reader, as HQ computed it: its
 * owner — HQ's user id (`ownerUserId`), the only word on whose a Mate is, named and pictured from
 * the client's own member list (`zeropsPeople`); never guessed from who signed its agent in —,
 * whether its Mate waits on the reader, and its sign-in history. An owner the member list does not name is drawn
 * as nobody's. A project HQ removed is in none of it.
 * Whether Zerops refused its key — the case a hand-over answers — is HQ's word too (`keyRefused`).
 * What the reader may do with it is no HQ word: the client decides that from live Zerops data
 * (`@t3tools/shared/zeropsPermissions`).
 *
 * @module data/projections/hqProjectPeople
 */
import type { MateProjectKey } from "./mateAttention.ts";
import type { MatePartsValue, PlacementValue } from "../families/hqNavigation.ts";

import { placementsScope } from "../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { mateOwnFacts } from "./mateOwnFacts.ts";
import { zeropsPeople } from "./zeropsPeople.ts";

/** A Mate's owner: HQ's user id, as the member list names them. */
export interface HqMateOwner {
  readonly userId: string;
  readonly name: string;
  /** What every surface calls them (`ZeropsPerson.called`). */
  readonly called: string;
  /** The platform's picture of them; `null` where they have none. */
  readonly avatarUrl: string | null | undefined;
}

export interface HqProjectPeople {
  /** HQ names an owner of it (`ownerUserId`), whether or not the member list names them. */
  readonly owned: boolean | undefined;
  /** The Chief of this Mate's person and whether the reader is that person. */
  readonly chief?: { readonly projectId: string | null; readonly mine: boolean | undefined };
  readonly owner: HqMateOwner | null;
  /** HQ names the reader as its person (`mine`); `undefined` where HQ does not say. */
  readonly mine: boolean | undefined;
  /** What HQ would admit this person to do in the Mate. */
  readonly entry?: NonNullable<PlacementValue["person"]>["entry"];
  /** The reader's effective Zerops role on the project, as HQ read it with `entry`. */
  readonly role?: string | undefined;
  /** Its Mate waits on the reader, as HQ says (`waitsOnViewer`). */
  readonly waitsOnViewer: boolean | undefined;
  /** Zerops refused its key and HQ admitted none since: it cannot connect until handed over. */
  readonly keyRefused?: true | undefined;
  /**
   * Who last signed each login in, by login id, signed out since or not: whether anybody has.
   * Read from its Mate's parts (`mateParts`); `undefined` while they are unread.
   */
  readonly everSignedIn: MatePartsValue["everSignedIn"] | undefined;
}

/** Who ever signed a Mate's logins in, as its parts say (`mateParts`); `undefined` while unread. */
function everSignedInOf(
  read: ProjectionReads,
  projectId: string,
): MatePartsValue["everSignedIn"] | undefined {
  const parts = read.fact("mateParts", projectId);
  if (parts.kind !== "known") return undefined;
  return parts.value.everSignedIn;
}

/** A placement's person facts as the reader may read them (`HqProjectPeople`). */
function peopleOf(
  read: ProjectionReads,
  orgId: string,
  projectId: string,
  placement: PlacementValue,
): HqProjectPeople {
  const { person } = placement;
  const everSignedIn = everSignedInOf(read, projectId);
  return {
    ...(person?.chiefProjectId === undefined
      ? {}
      : {
          chief: { projectId: person.chiefProjectId, mine: person.mine },
        }),
    owned: person?.ownerUserId === undefined ? undefined : person.ownerUserId !== null,
    owner: ownerOf(read, orgId, person?.ownerUserId),
    mine: person?.mine,
    ...(person?.entry === undefined ? {} : { entry: person.entry }),
    ...(person?.role === undefined ? {} : { role: person.role }),
    waitsOnViewer: mateOwnFacts(read, projectId, placement).waitsOnViewer,
    keyRefused: placement.mate?.keyRefused,
    everSignedIn,
  };
}

function ownerOf(
  read: ProjectionReads,
  orgId: string,
  userId: string | null | undefined,
): HqMateOwner | null {
  if (userId == null) return null;
  const person = zeropsPeople(read, orgId).get(userId);
  return person === undefined
    ? null
    : { userId, name: person.name, called: person.called, avatarUrl: person.avatarUrl };
}

export const hqProjectPeople: Projection<string, Readonly<Record<string, HqProjectPeople>>> = {
  name: "hqProjectPeople",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    Object.fromEntries(
      read.members(placementsScope(orgId)).ids.flatMap((projectId) => {
        const placement = read.fact("placement", projectId);
        if (placement.kind !== "known") return [];
        return [[projectId, peopleOf(read, orgId, projectId, placement.value)]];
      }),
    ),
  equals: sameValue,
};

/** One project's person facts. */
export const hqProjectPerson: Projection<MateProjectKey, HqProjectPeople | undefined> = {
  name: "hqProjectPerson",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return undefined;
    const placement = read.fact("placement", projectId);
    if (placement.kind !== "known") return undefined;
    return peopleOf(read, orgId, projectId, placement.value);
  },
  equals: sameValue,
};
