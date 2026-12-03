/**
 * The merge policy controls and the people they name. HQ owns the rule that admits a merge or release.
 */
import {
  peopleOfMembers,
  sameMergers,
  type MergersPeople,
  type RepoGovernanceProjection,
} from "@t3tools/client-runtime/data";
import type { DraftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import { zeropsRoleWords, type ZeropsOrganizationMember } from "@t3tools/client-runtime/zerops";
import { isTokenMember } from "@t3tools/client-runtime/zerops/mateAccess";
import type { HqRepoGovernance, RepoListEntry } from "@t3tools/shared/hqChanges";
import { HQ_MERGERS_MAX } from "@t3tools/shared/hqMergers";
import { roleAtLeast, ZEROPS_ACTIVE_MEMBER_STATUS } from "@t3tools/shared/zeropsRoles";

import { githubName } from "../gitMirror.logic";

export const DRAFT_MODE_HASH = "draft-mode";

const listMergers = new Intl.ListFormat("en", { type: "disjunction" });

export function draftModeReason(
  reason: DraftModeRows["rows"][number]["reasonKey"],
  mergers: MergersPeople,
  nameOf: (id: string) => string | undefined,
  setBy: string | undefined,
) {
  switch (reason) {
    case "not-merger": {
      const names = mergers?.map(nameOf);
      return names !== undefined && names.length > 0 && names.every((name) => name !== undefined)
        ? `${listMergers.format(names)} ${names.length === 1 ? "merges" : "merge"} here.`
        : "Only this project's mergers can choose this mode.";
    }
    case "automatic-off":
      return setBy === undefined
        ? "Automatic steps are off for this project."
        : `${setBy} turned automatic steps off for this project.`;
    case undefined:
      return undefined;
  }
}

/**
 * A connected repository whose `main`, on GitHub, takes a push or a merge nobody merged in Mate: a
 * limit on who merges holds in Mate, and whoever can write to the repository on GitHub still
 * reaches such a `main` there.
 */
export interface OpenMain {
  /** `owner/name` on GitHub. */
  readonly repository: string;
  /** What closes it, in one sentence. */
  readonly fix: string;
  /** Its rulesets on GitHub, where that is done; absent where the step is not a ruleset's. */
  readonly rulesUrl: string | undefined;
}

/** The check a ruleset requires, and from whom: the app's id where HQ names it. */
const gateFrom = (appId: number | null | undefined) =>
  `the check mate/gate from ${appId == null ? "Mate's GitHub app" : `app ID ${String(appId)}`}`;

/** What closes a `main` GitHub leaves open, by the first step missing (`HqRepoGovernance`). */
const OPEN_MAIN_FIX: Readonly<
  Record<Exclude<HqRepoGovernance, "governed">, (appId: number | null | undefined) => string>
> = {
  permission_not_approved: () =>
    "Mate's GitHub app can't approve merges there yet. On GitHub, its owner adds Commit statuses: write to its permissions, then an organization owner approves them.",
  no_ruleset: (appId) =>
    `Add a ruleset on main there that requires a pull request and ${gateFrom(appId)}.`,
  gate_not_required: (appId) => `Its ruleset on main has to require ${gateFrom(appId)}.`,
  gate_not_pinned: (appId) =>
    `Its ruleset on main has to require ${gateFrom(appId)}, not from any source.`,
};

/**
 * The project's repositories whose `main` is open on GitHub: connected through the organization's
 * app, and GitHub's rules, as HQ last read them, let something into `main` past Mate. None for a
 * repository connected with a token, one HQ no longer reaches, or one whose rules it has not read.
 */
export function openMains(
  repos: ReadonlyArray<Pick<RepoListEntry, "name" | "remote">> | undefined,
  rules: RepoGovernanceProjection["of"],
): ReadonlyArray<OpenMain> {
  return (repos ?? []).flatMap(({ name, remote }): ReadonlyArray<OpenMain> => {
    if (remote?.via !== "app" || remote.invalidSince !== null) return [];
    const read = rules[name];
    const governance = read?.kind === "read" ? (read.governance ?? undefined) : undefined;
    if (governance === undefined || governance === "governed") return [];
    const repository = githubName(remote.url);
    if (repository === null) return [];
    return [
      {
        repository,
        fix: OPEN_MAIN_FIX[governance](remote.githubAppId),
        rulesUrl:
          governance === "permission_not_approved"
            ? undefined
            : `https://github.com/${repository}/settings/rules`,
      },
    ];
  });
}

/** The Merging row's line: where the setting stands. The same people merge and release. */
export function mergingLine(people: MergersPeople): string {
  if (people === null) return "Everyone working here can merge and release";
  if (people.length === 0) return "Only the Owner and Admins merge and release";
  return `Owner, Admins and ${String(people.length)} ${people.length === 1 ? "person" : "people"} merge and release`;
}

/** One person of the checklist. */
export interface MergingPerson {
  readonly userId: string;
  readonly name: string;
  /** Their role in the organization in its plain words; `no longer active` for one who left. */
  readonly role: string;
  /** An Owner or Admin: merges whoever is picked, so checked and not to uncheck. */
  readonly always: boolean;
}

const active = (member: ZeropsOrganizationMember) =>
  (member.status ?? ZEROPS_ACTIVE_MEMBER_STATUS) === ZEROPS_ACTIVE_MEMBER_STATUS;

const userIdOf = (member: ZeropsOrganizationMember) => member.userId ?? member.user?.id;

/** What a picked person the organization no longer lists as active is called. */
const LEFT_NAME = "Someone no longer in the organization";

/**
 * The checklist: the organization's active members, Owners and Admins first, then everyone else by
 * name; then whoever the project still names that Zerops no longer lists as an active member, so
 * they can be unchecked (HQ takes no list naming one).
 */
export function mergingPeople(
  members: ReadonlyArray<ZeropsOrganizationMember>,
  named: ReadonlyArray<string>,
): ReadonlyArray<MergingPerson> {
  const names = peopleOfMembers(members);
  const listed = members.flatMap((member) => {
    const userId = userIdOf(member);
    return userId === undefined || isTokenMember(member) ? [] : [{ member, userId }];
  });
  const people = listed
    .filter(({ member }) => active(member))
    .map(({ member, userId }): MergingPerson & { readonly rank: number } => {
      const always = roleAtLeast(member.roleCode, "ADMIN");
      return {
        userId,
        name: names.get(userId)?.name ?? "Unnamed member",
        role: zeropsRoleWords(member) ?? "Member",
        always,
        rank: member.roleCode === "OWNER" ? 0 : always ? 1 : 2,
      };
    })
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
    .map(({ rank: _rank, ...person }) => person);
  const shown = new Set(people.map(({ userId }) => userId));
  const left = [...new Set(named)]
    .filter((userId) => !shown.has(userId))
    .map((userId): MergingPerson => ({
      userId,
      name: names.get(userId)?.name ?? LEFT_NAME,
      role: "no longer active",
      always: false,
    }));
  return [...people, ...left];
}

/** Who merges where the project limits it: the Owner and Admins, and whoever it names. */
export const mergingNow = (
  people: ReadonlyArray<MergingPerson>,
  named: ReadonlyArray<string>,
): ReadonlyArray<MergingPerson> =>
  people.filter((person) => person.always || named.includes(person.userId));

/** Everyone applies immediately. A restricted policy needs the people picked in the sheet. */
export function whoDecidesChoice(current: MergersPeople, value: string) {
  if (value === "everyone" && current !== null) return { kind: "apply", people: null } as const;
  if (value === "limited" && current === null) return { kind: "pick" } as const;
  return { kind: "keep" } as const;
}

export function pickMerger(
  people: ReadonlyArray<string>,
  userId: string,
  picked: boolean,
): ReadonlyArray<string> {
  const others = people.filter((candidate) => candidate !== userId);
  return picked ? [...others, userId] : others;
}

export function mergingPicksFailure(people: ReadonlyArray<string>): string | undefined {
  if (people.length > HQ_MERGERS_MAX) return `Pick at most ${String(HQ_MERGERS_MAX)} people.`;
}

/** Close after HQ takes the selection, or when the selection already stands. */
export async function finishMergingPicks(
  current: MergersPeople,
  people: ReadonlyArray<string>,
  apply: (people: MergersPeople) => Promise<boolean>,
  onClose: () => void,
): Promise<void> {
  if (sameMergers(current, people) || (await apply(people))) onClose();
}
