/**
 * A person's native role on a Mate's project, from the project row and their org role as Zerops
 * pushes them, and HQ's verdict on whether the Mate opens for them (`mateEntryVisibility`). What they
 * may do to it is `mateState`'s; provider ownership is separate.
 */

import { asOrgRole, isKnownRole, type ZeropsOrgRole } from "@t3tools/shared/zeropsRoles";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import { type MateConversation, mateReach, type MateReach } from "@t3tools/shared/mateReach";
import type { HqPlacement } from "./hq/placement.ts";

/** As much of a project as this decision needs. */
interface MateAccessProject {
  readonly id: string;
  readonly clientId?: string | undefined;
  readonly userRoles?:
    | ReadonlyArray<{ readonly clientUserId: string; readonly roleCode: string }>
    | undefined;
  /** The viewer's own grant, where the listing named theirs alone (`mine`) and nobody else's. */
  readonly viewerRoleCode?: string | undefined;
  /**
   * Where HQ places it: its Mate's logins name who signed each of its agents in (D6), joined from
   * HQ's overview for whoever may operate it (`observe_mate`).
   */
  readonly hq?: HqPlacement | undefined;
}

/** As much of the viewer's org membership as this decision needs. */
interface MateAccessViewer {
  /** The org this membership is in. */
  readonly id: string;
  /** The `clientUser` id — what a project's `userRoles` names. */
  readonly membershipId: string;
  readonly roleCode?: string | undefined;
  readonly canCreateProjects?: boolean | undefined;
}

/** Whether a Mate opens for the person or is only listed to them. */
export type MateVisibility = "open" | "listed";

const OPERATING_CONVERSATION = { read: true, live: true, write: true } as const;
const WATCHING_CONVERSATION = { read: true, live: true, write: false } as const;
const CLOSED_CONVERSATION = { read: false, live: false, write: false } as const;

/** What HQ's entry offers in the Mate's conversation, including when entry is still unknown. */
export function mateConversationOffers(entry: HqMateEntry | undefined) {
  switch (entry) {
    case "operates":
      return OPERATING_CONVERSATION;
    case "watches":
      return WATCHING_CONVERSATION;
    default:
      return CLOSED_CONVERSATION;
  }
}

const REACHES = new Map<string, MateReach>();

function reachOf(conversation: MateConversation, role: string | undefined): MateReach {
  const key = `${conversation}:${role ?? ""}`;
  const known = REACHES.get(key);
  if (known !== undefined) return known;
  const reach = mateReach({ conversation, role: asOrgRole(role) });
  REACHES.set(key, reach);
  return reach;
}

/**
 * What the person reaches in a Mate, by door (`mateReach`), from HQ's entry and their project role
 * in the person facts: the Mate's gate reads the same rule from the same two answers. Until the
 * role arrives the entry's own floor stands: HQ lets operate only Basic user and above, and lets
 * watch only a project reader. An entry that opens no conversation reaches no door.
 */
export function mateDoors(entry: HqMateEntry | undefined, role: string | undefined): MateReach {
  switch (entry) {
    case "operates":
      return reachOf("operates", role ?? "BASIC_USER");
    case "watches":
      return reachOf("reads", role ?? "READ_ONLY");
    default:
      return reachOf("reads", undefined);
  }
}

/** Every door: a connection HQ admits nobody to (a local or desktop server) is its person's own. */
export const OWN_MATE_REACH: MateReach = reachOf("operates", "OWNER");

/**
 * HQ's verdict on a Mate for the person (`person.entry`). `unknown` while
 * the entry has not arrived: nothing is judged on a guess.
 */
export const mateEntryVisibility = (entry: HqMateEntry | undefined): MateVisibility | "unknown" =>
  entry === undefined ? "unknown" : mateConversationOffers(entry).read ? "open" : "listed";

/** The viewer's grant on this project: the one its roles name for them, else their own one. */
export function viewerProjectGrant(input: {
  readonly project: MateAccessProject;
  readonly viewer: MateAccessViewer;
}): string | undefined {
  return (
    input.project.userRoles?.find((entry) => entry.clientUserId === input.viewer.membershipId)
      ?.roleCode ?? input.project.viewerRoleCode
  );
}

/**
 * This viewer's effective role on this project: their grant there when the
 * project names one, their org role otherwise; `unknown` where that word is empty or
 * not one this build knows, which gives nothing and refuses nothing.
 */
export function resolveMateProjectRole(input: {
  readonly project: MateAccessProject;
  readonly viewer: MateAccessViewer;
}): ZeropsOrgRole | "unknown" {
  if (input.project.clientId !== input.viewer.id) return "NO_ACCESS";
  const role = viewerProjectGrant(input) ?? input.viewer.roleCode;
  return isKnownRole(role) ? role : "unknown";
}

/**
 * What a person whose role only reads a Mate has, in the product's words (Read access): said as
 * what they have, never as another product's permission or as what they may not do.
 */
export const MATE_READ_ACCESS_LINE = "You have Read access to this Mate.";

/**
 * The one line a row the person cannot open carries, in place of the verb.
 *
 * Names the owner when the account can be read for one. Without a name it says
 * the same access without inventing ownership.
 */
export function mateOnlyOwnerOpensIt(ownerName?: string | undefined): string {
  const owner = ownerName?.trim() ?? "";
  return owner.length === 0 ? MATE_READ_ACCESS_LINE : `${owner}'s Mate — you have Read access.`;
}

/**
 * The door's own reason for refusing a `READ_ONLY` member
 * (`environmentHttp.ts`). Its whole purpose is that this case never reads as
 * the generic permission error: "the environment credential does not grant the
 * required access" is true and says nothing, and this is not a fault to
 * recover from — it is the role Zerops gives them in the project.
 */
export const ZEROPS_READ_ONLY_DOOR_REASON = "zerops_read_only";

/** A member row, as much of it as naming an owner needs. */
interface MateOwnerCandidate {
  /** The `clientUser` id — what a project's `userRoles` names. */
  readonly id: string;
  readonly user?:
    | {
        /** The user id — what a Mate's signers name. */
        readonly id?: string | undefined;
        readonly fullName?: string | undefined;
        readonly firstName?: string | undefined;
        readonly lastName?: string | undefined;
        readonly email?: string | undefined;
        readonly avatar?:
          | {
              readonly smallAvatarUrl?: string | null | undefined;
              readonly largeAvatarUrl?: string | null | undefined;
              readonly externalAvatarUrl?: string | null | undefined;
            }
          | null
          | undefined;
      }
    | undefined;
}

/** What to call a member. An e-mail beats a blank; a blank beats a guess. */
export function mateMemberName(member: MateOwnerCandidate): string | undefined {
  const user = member.user;
  if (user === undefined) return undefined;
  const full = user.fullName?.trim();
  if (full) return full;
  const joined = [user.firstName?.trim(), user.lastName?.trim()].filter(Boolean).join(" ");
  if (joined.length > 0) return joined;
  const email = user.email?.trim();
  return email && email.length > 0 ? email : undefined;
}

/**
 * Whether anybody has ever signed one of a Mate's logins in, any agent's: a current signer, the
 * last one a sign-out keeps, or the signer HQ saved before its live logins arrive. A Mate signed
 * in once has arrived for good (`mateArrivingUntil`); it never says the login is signed in now.
 */
export function mateSignedInOnce(project: Pick<MateAccessProject, "hq">): boolean {
  return Object.values(project.hq?.mate?.logins ?? {}).some((login) =>
    [login?.signedInBy, login?.lastSignedInBy].some(
      (userId) => typeof userId === "string" && userId.length > 0,
    ),
  );
}

/** A member row is an integration token when its address is the token's own (`token-<id>@zerops.io`). */
const TOKEN_EMAIL = /^token-[^@]+@zerops\.io$/iu;

/** Whether a member row is one of the organization's integration tokens, not a person. */
export function isTokenMember(member: {
  readonly user?: { readonly email?: string | undefined } | undefined;
}): boolean {
  return TOKEN_EMAIL.test(member.user?.email ?? "");
}
