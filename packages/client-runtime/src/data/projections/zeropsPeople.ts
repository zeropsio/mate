/**
 * The people of an organization by their Zerops user id, as the client's own read of its member
 * list names and pictures them (`organizationMembers`, read with the viewer's token). HQ keeps only
 * user ids (a Mate's owner, a login's signer, a Chief's person); every name and face beside one
 * comes from here. Somebody the list does not hold stays unnamed.
 *
 * @module data/projections/zeropsPeople
 */
import type { ZeropsUserId } from "@t3tools/contracts";

import { isTokenMember, mateMemberName } from "../../zerops/mateAccess.ts";
import type { ZeropsOrganizationMember } from "../../zerops/api/account.ts";
import { keptFor } from "../../zerops/keptFor.ts";
import { memberPicture } from "../../zerops/memberPicture.ts";
import type { ProjectionReads } from "../store.ts";

export interface ZeropsPerson {
  /** Their full name, qualified from the same member record when two names match. */
  readonly name: string;
  /**
   * What every surface calls them: their first name where no other member of the organization
   * shares it, else their full name (`name`).
   */
  readonly called: string;
  /** Their membership's id — what a project's `userRoles` names them by. */
  readonly clientUserId: string;
  /** Their picture (`memberPicture`); `null` where nothing says where one would be. */
  readonly avatarUrl: string | null;
}

/** The signed-in person's Zerops user id, as their own `/user/info` names it. */
export function zeropsViewerId(read: ProjectionReads, orgId: string): ZeropsUserId | undefined {
  const viewer = read.fact("organizationUser", orgId);
  switch (viewer.kind) {
    case "known":
      return viewer.value.id;
    case "unknown":
    case "withheld":
    case "deleted":
      return undefined;
  }
}

const text = (value: string | null | undefined) =>
  value !== null && value !== undefined && value.length > 0 ? value : undefined;

/** An e-mail address's name part: `ada` of `ada@shop.example`. */
const handle = (email: string | undefined) => email?.split("@")[0];

function trackName(index: Map<string, Set<string>>, name: string, userId: string): void {
  const key = name.toLocaleLowerCase();
  index.set(key, (index.get(key) ?? new Set()).add(userId));
}

function shortMemberId(
  id: string,
  peers: ReadonlyArray<{ readonly member: { readonly id: string } }>,
) {
  let length = 6;
  while (length < id.length && peers.some(({ member }) => member.id.endsWith(id.slice(-length))))
    length++;
  return id.slice(-length);
}

/** Everybody `orgId`'s member list names, by user id; nobody until a read answered it. */
export function zeropsPeople(
  read: ProjectionReads,
  orgId: string,
): ReadonlyMap<string, ZeropsPerson> {
  const members = read.fact("organizationMembers", orgId);
  if (members.kind !== "known") return new Map();
  return peopleOfMembers(members.value);
}

/** Names and pictures from one admitted organization-member list, built once for that list. */
export const peopleOfMembers = keptFor(namedMembers);

function namedMembers(
  members: ReadonlyArray<ZeropsOrganizationMember>,
): ReadonlyMap<string, ZeropsPerson> {
  const people = new Map<string, ZeropsPerson>();
  const named = members.flatMap((member) => {
    if (isTokenMember(member)) return [];
    const userId = member.userId ?? member.user?.id;
    const name = mateMemberName(member);
    if (userId === undefined || name === undefined) return [];
    const first = text(member.user?.firstName?.trim()) ?? name.split(/\s+/u)[0] ?? name;
    const email = text(member.user?.email?.trim())?.toLowerCase();
    const lastInitial = [...(member.user?.lastName?.trim() ?? "")][0]?.toLocaleUpperCase();
    return [{ member, userId, name, first, email, lastInitial }];
  });
  const firstNames = new Map<string, Set<string>>();
  const fullNames = new Map<string, typeof named>();
  for (const person of named) {
    trackName(firstNames, person.first, person.userId);
    const key = person.name.toLocaleLowerCase();
    const group = fullNames.get(key);
    if (group === undefined) fullNames.set(key, [person]);
    else group.push(person);
  }
  for (const { member, userId, name, first, email, lastInitial } of named) {
    const peers =
      fullNames.get(name.toLocaleLowerCase())?.filter((peer) => peer.userId !== userId) ?? [];
    let qualifier: string | undefined;
    if (peers.length > 0) {
      if (lastInitial !== undefined && !peers.some((peer) => peer.lastInitial === lastInitial))
        qualifier = `${lastInitial}.`;
      else if (email !== undefined && !peers.some((peer) => peer.email === email))
        // The address's name part tells them apart where it can: a whole address is no name.
        qualifier = peers.some((peer) => handle(peer.email) === handle(email))
          ? email
          : handle(email);
      else qualifier = shortMemberId(member.id, peers);
    }
    const label = qualifier === undefined ? name : `${name} (${qualifier})`;
    people.set(userId, {
      name: label,
      called:
        peers.length === 0 && firstNames.get(first.toLocaleLowerCase())?.size === 1 ? first : label,
      clientUserId: member.id,
      avatarUrl: memberPicture({ avatar: member.user?.avatar, email }),
    });
  }
  return people;
}
