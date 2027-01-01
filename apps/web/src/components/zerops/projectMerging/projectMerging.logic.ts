/**
 * Who merges a project's changes and releases it, as its page says and sets it: the row's one line, the people an
 * Owner or Admin picks from, the draft they edit, and whether it can be saved. The rule itself is
 * HQ's, mirrored in `@t3tools/shared/zeropsPermissions`; nothing here decides who merges.
 *
 * Pure.
 */
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  peopleOfMembers,
  sameMergers,
  type MergersPeople,
  type RepoGovernanceProjection,
} from "@t3tools/client-runtime/data";
import { zeropsRoleWords, type ZeropsOrganizationMember } from "@t3tools/client-runtime/zerops";
import { isTokenMember } from "@t3tools/client-runtime/zerops/mateAccess";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import type { HqRepoGovernance, RepoListEntry } from "@t3tools/shared/hqChanges";
import { HQ_MERGERS_MAX, type HqMergersRequest } from "@t3tools/shared/hqMergers";
import { activeMember } from "@t3tools/shared/zeropsRoles";

import { githubName, hqMirrors } from "@t3tools/client-runtime/zerops/repoState";
import type { MergersSaved, MergingPress, StandingMergers } from "~/zerops/useAppMergers";

/** What the section is called, above its card and as its choice's name. */
export const MERGING_TITLE = "Who can merge and release";

/**
 * A connected repository whose `main`, on GitHub, takes a push or a merge nobody merged in Mate: a
 * limit on who merges holds in Mate, and whoever can write to the repository on GitHub still
 * reaches such a `main` there.
 */
export interface OpenMain {
  /** `owner/name` on GitHub. */
  readonly repository: string;
  /** The branch `main` is there: GitHub's default branch, by its own name. */
  readonly branch: string;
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
  Record<
    Exclude<HqRepoGovernance, "governed">,
    (branch: string, appId: number | null | undefined) => string
  >
> = {
  permission_not_approved: () =>
    "Mate's GitHub app can't approve merges there yet. On GitHub, its owner adds Commit statuses: write to its permissions, then an organization owner approves them.",
  no_ruleset: (branch, appId) =>
    `Add a ruleset on ${branch} there that requires a pull request and ${gateFrom(appId)}.`,
  gate_not_required: (branch, appId) =>
    `Its ruleset on ${branch} has to require ${gateFrom(appId)}.`,
  gate_not_pinned: (branch, appId) =>
    `Its ruleset on ${branch} has to require ${gateFrom(appId)}, not from any source.`,
};

/**
 * The project's repositories whose `main` is open on GitHub: connected through the organization's
 * app, and GitHub's rules, as HQ last read them, let something into `main` past Mate. None for a
 * repository connected with a token, one HQ no longer reaches, or one whose rules it has not read.
 */
export function openMains(
  repos: ReadonlyArray<Pick<RepoListEntry, "name" | "remote" | "main">> | undefined,
  rules: RepoGovernanceProjection["of"],
): ReadonlyArray<OpenMain> {
  return (repos ?? []).flatMap(({ name, remote, main }): ReadonlyArray<OpenMain> => {
    if (!hqMirrors(remote)) return [];
    const read = rules[name];
    const governance = read?.kind === "read" ? (read.governance ?? undefined) : undefined;
    if (governance === undefined || governance === "governed") return [];
    const repository = githubName(remote.url);
    if (repository === null) return [];
    return [
      {
        repository,
        branch: main.branch,
        fix: OPEN_MAIN_FIX[governance](main.branch, remote.githubAppId),
        rulesUrl:
          governance === "permission_not_approved"
            ? undefined
            : `https://github.com/${repository}/settings/rules`,
      },
    ];
  });
}

/**
 * What the Merging row adds under its line where a limit stands and GitHub's `main` is open, the
 * branches by their own names: "GitHub's develop is still open".
 */
export function openMainLine(open: ReadonlyArray<Pick<OpenMain, "branch">>): string {
  const branches = [...new Set(open.map(({ branch }) => branch))];
  return `GitHub's ${listWords(branches)} ${oneOrMany(branches.length, "is", "are")} still open`;
}

/** The Merging row's line: where the setting stands. The same people merge and release. */
export function mergingLine(people: MergersPeople): string {
  if (people === null) return "Everyone working here can merge and release";
  if (people.length === 0) return "Only the Owner and Admins merge and release";
  return `Owner, Admins and ${String(people.length)} ${oneOrMany(people.length, "person", "people")} merge and release`;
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
    .filter(({ member }) => activeMember(member) !== undefined)
    .map(({ member, userId }): MergingPerson & { readonly rank: number } => {
      const { mergeProjects: always } = viewerOffers({ activeOrganization: member });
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

/** What an Owner or Admin is editing: the choice, and the people picked for the second one. */
export interface MergingDraft {
  readonly limited: boolean;
  /** Kept while "Everyone" is chosen, so choosing back loses no pick. */
  readonly people: ReadonlyArray<string>;
}

export const mergingDraft = (people: MergersPeople): MergingDraft => ({
  limited: people !== null,
  people: people ?? [],
});

/** The draft with one person picked or not. */
export function draftPicked(draft: MergingDraft, userId: string, picked: boolean): MergingDraft {
  const others = draft.people.filter((candidate) => candidate !== userId);
  return { ...draft, people: picked ? [...others, userId] : others };
}

const peopleNamed = (standing: StandingMergers): MergersPeople => standing?.people ?? null;

const sameStanding = (a: StandingMergers, b: StandingMergers): boolean =>
  a?.setAt === b?.setAt && sameMergers(peopleNamed(a), peopleNamed(b));

/** A choice being edited: what it began from, which Save names to HQ whatever comes later. */
interface MergingEdit {
  readonly from: StandingMergers;
  readonly draft: MergingDraft;
  /** HQ's answer, shown until its navigation says it. */
  readonly saved: boolean;
  /** What HQ's navigation said last. */
  readonly at: StandingMergers;
  /** The navigation moved while Save was under way: it is read from then on, not the answer. */
  readonly moved: boolean;
}

/** One project's edit of who merges; another project's or organization's starts with none. */
export interface MergingEditing {
  readonly target: string;
  readonly edit: MergingEdit | null;
  readonly press: MergingPress;
}

export const mergingUnedited = (target: string): MergingEditing => ({
  target,
  edit: null,
  press: { kind: "idle" },
});

/** The edit over what HQ's navigation says now; the same value where nothing changes. */
export function mergingFollowed(now: MergingEditing, held: StandingMergers): MergingEditing {
  const { edit } = now;
  if (edit === null || sameStanding(edit.at, held)) return now;
  if (now.press.kind === "saving") return { ...now, edit: { ...edit, at: held, moved: true } };
  const sends = draftSends(edit.draft);
  // Nothing of the person's own is left to save: the list follows HQ again.
  if (
    edit.saved ||
    sameMergers(sends, peopleNamed(held)) ||
    sameMergers(sends, peopleNamed(edit.from))
  )
    return mergingUnedited(now.target);
  return { ...now, edit: { ...edit, at: held } };
}

/** The person's pick: the first one keeps the list it began from. */
export function mergingEdited(
  now: MergingEditing,
  held: StandingMergers,
  draft: MergingDraft,
): MergingEditing {
  const { from, at } = now.edit ?? { from: held, at: held };
  return {
    target: now.target,
    edit: { from, draft, saved: false, at, moved: false },
    press: { kind: "idle" },
  };
}

/** Save pressed: what it sends is settled, and only its own answer ends it. */
export const mergingPressed = (now: MergingEditing, sinceMs: number): MergingEditing => ({
  ...now,
  edit: now.edit === null ? null : { ...now.edit, moved: false },
  press: { kind: "saving", sinceMs },
});

/**
 * HQ's answer to one Save; an answer that comes back to anything else than that Save under way
 * changes nothing. Taken, it stands in until HQ's navigation says anything else than at the press.
 * Refused, the draft stays, except over another choice than it began from: the person starts from
 * that one.
 */
export function mergingAnswered(
  now: MergingEditing,
  press: MergingPress,
  answer: MergersSaved,
): MergingEditing {
  const { target, edit } = now;
  if (now.press !== press || edit === null) return now;
  // The navigation already says it: the list as they left it, also where the answer was lost.
  const landed = edit.moved && sameMergers(draftSends(edit.draft), peopleNamed(edit.at));
  if (answer.kind === "refused")
    return landed
      ? mergingUnedited(target)
      : {
          target,
          edit: answer.code === "changed_since_seen" ? null : edit,
          press: { kind: "refused", words: answer.words },
        };
  if (edit.moved) return mergingUnedited(target);
  const draft = mergingDraft(peopleNamed(answer.mergers));
  return {
    target,
    edit: { ...edit, from: answer.mergers, draft, saved: true },
    press: { kind: "idle" },
  };
}

/** What the section draws of it: who merges as it stands, and the draft over it. */
export function mergingShown(
  { edit }: MergingEditing,
  held: StandingMergers,
): { readonly people: MergersPeople; readonly draft: MergingDraft } {
  const people = peopleNamed(edit?.saved === true ? edit.from : held);
  return { people, draft: edit?.draft ?? mergingDraft(people) };
}

/** What Save sends: the draft over the list it began from; `null` where nothing is edited. */
export const mergingRequest = ({ edit }: MergingEditing): HqMergersRequest | null =>
  edit === null || edit.saved
    ? null
    : { seen: peopleNamed(edit.from), people: draftSends(edit.draft) };

/** Who merges where the project limits it: the Owner and Admins, and whoever it names. */
export const mergingNow = (
  people: ReadonlyArray<MergingPerson>,
  named: ReadonlyArray<string>,
): ReadonlyArray<MergingPerson> =>
  people.filter((person) => person.always || named.includes(person.userId));

/** What saving the draft sends: the people picked, or `null` to lift the limit. */
export const draftSends = (draft: MergingDraft): MergersPeople =>
  draft.limited ? draft.people : null;

/**
 * Whether Save has anything to send: the draft differs from what stands, and names no more people
 * than HQ takes. `tooMany` says the second in words.
 */
export function mergingSave(
  current: MergersPeople,
  draft: MergingDraft,
): { readonly enabled: boolean; readonly tooMany: string | undefined } {
  const sends = draftSends(draft);
  const over = sends !== null && sends.length > HQ_MERGERS_MAX;
  return {
    enabled: !over && !sameMergers(current, sends),
    tooMany: over ? `Pick at most ${String(HQ_MERGERS_MAX)} people.` : undefined,
  };
}
