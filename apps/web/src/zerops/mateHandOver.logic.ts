/**
 * A Mate's hand-over as the web offers it: to an owner or admin of the organization
 * (`handsOverMates`), to one of the organization's active members as Zerops answers the person's own
 * read of them, who can open it. HQ decides again who may hand over and to whom at the call.
 *
 * Pure (rule R1).
 */
import { peopleOfMembers, type HqProjectPeople } from "@t3tools/client-runtime/data";
import {
  mateKeyRefusedLine,
  GIVE_KEY_ACCESS,
  RESTORE_PROJECT_ACCESS,
} from "@t3tools/client-runtime/zerops/candidates";
import { zeropsRoleWords, type ZeropsOrganizationMember } from "@t3tools/client-runtime/zerops";
import { mateMemberName } from "@t3tools/client-runtime/zerops/mateAccess";
import {
  isKnownRole,
  projectReach,
  ZEROPS_ACTIVE_MEMBER_STATUS,
} from "@t3tools/shared/zeropsRoles";
import type { ProjectGrant } from "@t3tools/client-runtime/zerops/projectAccess";

/** The verb, in the Mate's menu and as its refused page's primary action. */
export const HAND_OVER_VERB = "Hand over this Mate";
/** The press HQ offers beside a failed hand-over (`again`): its person is chosen again. */
export const HAND_OVER_AGAIN = "Hand over again";

/**
 * A person a Mate may be handed to: their person id (HQ's `ownerUserId`), their name, and the line
 * that tells them from another of the same name — their address and organization role.
 */
export interface HandOverCandidate {
  readonly userId: string;
  readonly name: string;
  readonly detail: string | null;
  /** Why they cannot be picked: they could not open the Mate. Absent for whom HQ takes. */
  readonly refused?: string | undefined;
}

const projectRoleWords = {
  none: "No access to this project",
  read: "Read access to this project",
  work: "Works on this project",
  administer: "Full access to this project",
};

/** Why a person of a role that opens no Mate of the project cannot be picked. */
const cannotOpenWords = {
  none: "Can't open this Mate: no access to its project",
  read: "Can't open this Mate: only read access to its project",
};

/**
 * The person's role on the project as HQ decides it: their grant, else their organization role. A
 * role nobody could read refuses nobody here, since HQ reads it again.
 */
export function cannotOpen(
  member: ZeropsOrganizationMember,
  grants: ReadonlyMap<string, ProjectGrant> | undefined,
): string | undefined {
  if (grants === undefined) return undefined;
  const role = grants.get(member.id)?.roleCode ?? member.roleCode;
  if (!isKnownRole(role)) return undefined;
  const reach = projectReach(role);
  return reach === "none" || reach === "read" ? cannotOpenWords[reach] : undefined;
}

/** The address, unless it is already the name, then the role; `null` where Zerops gives neither. */
function candidateDetail(
  member: ZeropsOrganizationMember,
  name: string,
  grant: ProjectGrant | undefined,
): string | null {
  const email = member.user?.email?.trim();
  const reach = grant === undefined ? null : projectReach(grant.roleCode);
  const role = reach === null ? zeropsRoleWords(member) : projectRoleWords[reach];
  const facts = [email === name ? undefined : email, role].filter(Boolean);
  return facts.length > 0 ? facts.join(" · ") : null;
}

/** Whether the Mate on `projectId` is the reader's live Chief; nobody else reads another's Chief. */
export const isLiveChief = (
  people: Readonly<Record<string, Pick<HqProjectPeople, "chief">>>,
  projectId: string,
): boolean => people[projectId]?.chief?.projectId === projectId;

/**
 * The organization's active members by name. A Mate whose key was refused can be handed back to
 * its current owner for a new key. An invitation not yet taken supplies no candidate. Who could not
 * open the Mate follows the others and says why; a live Chief goes to nobody but its own person.
 */
export function handOverCandidates(
  members: ReadonlyArray<ZeropsOrganizationMember>,
  {
    grants,
    ownerUserId,
    keyRefused,
    chief,
  }: {
    readonly grants?: ReadonlyArray<ProjectGrant> | undefined;
    readonly ownerUserId?: string | undefined;
    readonly keyRefused?: boolean | undefined;
    readonly chief?: boolean | undefined;
  } = {},
): ReadonlyArray<HandOverCandidate> {
  const byMember = grants && new Map(grants.map((grant) => [grant.clientUserId, grant]));
  const people = peopleOfMembers(members);
  return members
    .flatMap((member) => {
      const userId = member.userId ?? member.user?.id;
      const name = mateMemberName(member);
      const active = member.status === undefined || member.status === ZEROPS_ACTIVE_MEMBER_STATUS;
      const choosingOwner = userId === ownerUserId && keyRefused !== true;
      const another = chief === true && userId !== ownerUserId;
      return active && userId !== undefined && name !== undefined && !choosingOwner && !another
        ? [
            {
              userId,
              name: member.user?.email?.trim() ? name : (people.get(userId)?.name ?? name),
              detail: candidateDetail(member, name, byMember?.get(member.id)),
              refused: cannotOpen(member, byMember),
            },
          ]
        : [];
    })
    .toSorted(
      (a, b) =>
        Number(a.refused !== undefined) - Number(b.refused !== undefined) ||
        a.name.localeCompare(b.name),
    );
}

/**
 * What a Mate whose key Zerops refused says in place of a Mate that does not connect, and whether
 * its hand-over is offered there — to whoever hands Mates over (`handsOverMates`); `null` for a
 * Mate HQ does not say that of. An automated Mate has no owner to hand it to. The hand-over comes
 * `second` where giving the key its project back is tried first.
 */
export function mateKeyRefused(
  people: Pick<HqProjectPeople, "keyRefused" | "keyWithoutProject"> | undefined,
  name: string,
  handOver: boolean,
  automated: boolean,
): {
  readonly headline: string;
  readonly sentence: string;
  readonly handOver: boolean;
  readonly second?: true;
} | null {
  if (people?.keyRefused !== true) return null;
  if (people.keyWithoutProject)
    return {
      headline: mateKeyRefusedLine(undefined, true),
      sentence: automated
        ? `${GIVE_KEY_ACCESS} If the key is gone, delete the Mate in its settings and add another automated Mate.`
        : handOver
          ? RESTORE_PROJECT_ACCESS
          : `${GIVE_KEY_ACCESS} If the key is gone, an owner or admin of the organization hands the Mate over: it gets a new one.`,
      handOver: handOver && !automated,
      second: true,
    };
  const headline = mateKeyRefusedLine(name.length > 0 ? name : "This Mate");
  if (automated)
    return {
      headline,
      sentence:
        "It connects again on its own if Zerops accepts its key. If it doesn't, delete it in its settings and add another automated Mate.",
      handOver: false,
    };
  return {
    headline,
    sentence: handOver
      ? "It connects again on its own if Zerops accepts its key. Hand it over to give it a new key; whoever you pick becomes its owner."
      : "It connects again on its own if Zerops accepts its key, or once an owner or admin of the organization hands it over.",
    handOver,
  };
}
