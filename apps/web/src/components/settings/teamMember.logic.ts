/**
 * One person on the team, as their own page and the invitation edit them — the shapes legacy
 * Zerops draws: four role cards (*Role preset*) and *Advanced* (a Zerops role and three flags);
 * then *Project access*, the projects whose own level for them differs from what their role gives,
 * as chips, and a picker that adds more; and an invitation's change sent to HQ.
 *
 * Projects are named the way Mate names them — the Mate project, then the place: "Snap ·
 * production" — never by Zerops's raw tags. A Chief is one person's own Mate for the whole
 * organization, never a project to give.
 *
 * Pure: the member, the viewer's role and the projects arrive read.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import type { AccessOperationRow, HqProjectPeople } from "@t3tools/client-runtime/data";
import type { MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import type { HqAccessChange } from "@t3tools/client-runtime/zerops/hq";
import { nameUnderApp, zeropsRoleWords } from "@t3tools/client-runtime/zerops";
import type { ProjectAccessRole } from "@t3tools/client-runtime/zerops/projectAccess";
import {
  membershipLocks,
  MEMBERSHIP_FLAGS,
  ORG_ROLE_CODES,
  roleCardMemberships,
  roleCardOf,
  sameMembership,
  type MembershipFlag,
  type OrgMembership,
  type OrgRoleCode,
  type RoleCardChoice,
  type TeamRole,
} from "@t3tools/client-runtime/zerops/teamRoles";
import {
  asOrgRole,
  projectReach,
  type ProjectReach,
  type ZeropsOrgRole,
} from "@t3tools/shared/zeropsRoles";

import {
  defaultAccessMenu,
  protectsMateGrant,
  sameGrant,
  levelOf,
  mayHide,
  type DefaultAccessAction,
  type GivenLevel,
} from "@t3tools/client-runtime/zerops/projectPeople";
import { ROLE_CODE_WORDS } from "./teamSettings.logic";

/**
 * Each preset as its card says it: what the person can do in Mate, true to what Zerops gives the
 * role — an owner everything; an admin every project and inviting below admin, never billing; a
 * Developer (`NO_ACCESS` that creates projects) the projects given them and their own, merging and
 * releasing there unless the project limits who does (`mergers`); a Guest
 * (`NO_ACCESS`) only the projects given them, read only, starting nothing.
 */
export const PRESET_WORDS: Readonly<
  Record<TeamRole, { readonly label: string; readonly description: string }>
> = {
  owner: { label: "Owner", description: "Everything, billing and the team included." },
  admin: {
    label: "Admin",
    description: "Every project and its Mates; invites developers and guests. No billing.",
  },
  developer: {
    label: "Developer",
    description:
      "Works in the projects you give them and starts projects of their own. Can merge and release, unless the project limits it.",
  },
  guest: {
    label: "Guest",
    description:
      "Follows the work and opens the app in the projects you give them. Starts nothing.",
  },
};

/**
 * What each Zerops role gives by itself, as *Fine-tune permissions* explains it. What a finance
 * switch under it gives is said by the switch alone.
 */
const ROLE_CODE_DESCRIPTIONS: Readonly<Record<OrgRoleCode, string>> = {
  OWNER: "Full control over all projects, company settings, billing, and team.",
  ADMIN: "Full control over all projects. Can manage users below Admin.",
  BASIC_USER: "Can deploy and operate all projects, but cannot delete them or manage the team.",
  READ_ONLY: "Can view all projects, their logs and metrics, but cannot change anything.",
  NO_ACCESS: "No access by default. Can only reach projects they are individually assigned to.",
};

/** Who reaches every project by their role, by how far that role reaches. */
const REACH_WHO: Readonly<Record<Exclude<ProjectReach, "none" | "administer">, string>> = {
  read: "They see",
  work: "They work on",
};

/**
 * What *Project access* says the chosen role reaches by itself, so an invitation never promises
 * what the role does not give: a Guest (`NO_ACCESS`) reaches only the projects given them, a
 * Developer those and the ones they create; every other role reaches every project, a level set
 * here differing on one, except an owner's or admin's, who are limited only by another role. "You
 * add", "Set" and "make them" are said only to a viewer who may change it.
 */
export function projectAccessIntro(input: {
  readonly roleCode: OrgRoleCode;
  /** The member may create projects (a Developer): they reach the ones they create. */
  readonly createsProjects: boolean;
  /** The viewer may give this person projects here. */
  readonly viewerGives: boolean;
}): string {
  const reach = projectReach(input.roleCode);
  if (reach === "none") {
    const given = input.viewerGives ? "the projects you add here" : "the projects they are given";
    return input.createsProjects
      ? `This role reaches no project by itself: they get the projects they create and ${given}.`
      : `This role reaches no project by itself: they get only ${given}.`;
  }
  // Zerops hides no project from an owner or admin: only another role limits them.
  if (reach === "administer")
    return input.viewerGives
      ? "Their role opens every project. To limit them, make them a Guest or Developer and choose their projects."
      : "Their role opens every project.";
  const who = REACH_WHO[reach];
  return input.viewerGives
    ? `${who} every project by their role. Set a different level on a project here.`
    : `${who} every project by their role, a project listed here at a different level.`;
}

/**
 * What a role that opens every project does to the projects hidden from someone, said before the
 * role is saved: Zerops keeps them hidden, and until they are shown it refuses every other change
 * of that person's projects (measured 2026-12-27). `null` where nothing is hidden or the role is no
 * step up to one.
 */
export function hiddenAsAdminLine(input: {
  readonly from: OrgRoleCode;
  readonly to: OrgRoleCode;
  /** Their own level on each project, as saved. */
  readonly held: AccessDraft;
  readonly projects: ReadonlyArray<Pick<AccessProject, "projectId" | "label">>;
}): string | null {
  if (projectReach(input.to) !== "administer" || projectReach(input.from) === "administer")
    return null;
  const hidden = Object.keys(input.held).filter((id) => chipLevel(input.held[id]) === "hidden");
  if (hidden.length === 0) return null;
  const only = hidden.length === 1 ? input.projects.find((p) => p.projectId === hidden[0]) : null;
  const what = oneOrMany(hidden.length, only?.label ?? "One project", `${hidden.length} projects`);
  return oneOrMany(
    hidden.length,
    `${what} stays hidden from them in this role too. If they should see it, show it under Project access and save that first.`,
    `${what} stay hidden from them in this role too. If they should see them, show them under Project access and save that first.`,
  );
}

const FLAG_WORDS: Readonly<Record<MembershipFlag, string>> = {
  canCreateProjects: "Can create projects",
  canViewFinances: "Can view finances",
  canEditFinances: "Can edit finances",
};

interface RoleCard {
  readonly card: RoleCardChoice;
  /**
   * What pressing it sets: the preset's membership with the flags the editor can't change as they
   * are, or the membership the member holds.
   */
  readonly membership: OrgMembership;
  readonly label: string;
  readonly description: string;
  readonly selected: boolean;
  readonly disabled: boolean;
}

/**
 * The role cards, in legacy's order (`roleCardMemberships`): the four presets, and on a member whose
 * role no preset names the one they hold. The card the membership is exactly is lit, none where
 * *Advanced* holds another combination; a card the editor may not give, or every card where they
 * may change nothing, disabled.
 */
export function roleCards(
  editorRole: string | undefined,
  value: OrgMembership,
  editable: boolean,
  /** The membership the member holds now; none on an invitation. */
  held: OrgMembership | undefined,
): ReadonlyArray<RoleCard> {
  const { roles } = membershipLocks(editorRole, value);
  const lit = roleCardOf(value, held, editable ? { role: editorRole } : undefined);
  const by = editable ? { editorRole, current: value } : undefined;
  return roleCardMemberships(held, by).map(({ card, membership }) => ({
    card,
    membership,
    ...(card === "held"
      ? {
          label: zeropsRoleWords(membership) ?? ROLE_CODE_WORDS[membership.roleCode],
          description: ROLE_CODE_DESCRIPTIONS[membership.roleCode],
        }
      : PRESET_WORDS[card]),
    selected: lit === card,
    disabled: !editable || roles[membership.roleCode].disabled,
  }));
}

interface AdvancedChoices {
  /** "Custom (Basic user)" where no card is lit: Fine-tune permissions opens by itself on it. */
  readonly custom: string | null;
  readonly roles: ReadonlyArray<{
    readonly roleCode: OrgRoleCode;
    readonly label: string;
    readonly description: string;
    readonly active: boolean;
    readonly disabled: boolean;
    readonly reason: string | null;
  }>;
  readonly flags: ReadonlyArray<{
    readonly flag: MembershipFlag;
    readonly label: string;
    readonly checked: boolean;
    readonly disabled: boolean;
    readonly reason: string | null;
  }>;
}

/** *Fine-tune permissions*: each Zerops role and flag, what is set, and what the editor may not change. */
export function advancedChoices(
  editorRole: string | undefined,
  value: OrgMembership,
  editable: boolean,
  /** The membership the member holds now; none on an invitation. */
  held: OrgMembership | undefined,
): AdvancedChoices {
  const locks = membershipLocks(editorRole, value);
  return {
    custom:
      roleCardOf(value, held, editable ? { role: editorRole } : undefined) === null
        ? `Custom (${ROLE_CODE_WORDS[value.roleCode]})`
        : null,
    roles: ORG_ROLE_CODES.map((roleCode) => ({
      roleCode,
      label: ROLE_CODE_WORDS[roleCode],
      description: ROLE_CODE_DESCRIPTIONS[roleCode],
      active: value.roleCode === roleCode,
      disabled: !editable || locks.roles[roleCode].disabled,
      reason: locks.roles[roleCode].reason ?? null,
    })),
    flags: MEMBERSHIP_FLAGS.map((flag) => ({
      flag,
      label: FLAG_WORDS[flag],
      checked: value[flag],
      disabled: !editable || locks.flags[flag].disabled,
      reason: locks.flags[flag].reason ?? null,
    })),
  };
}

/** *Update user* waits until the membership differs from the one saved. */
export const membershipChanged = (saved: OrgMembership, draft: OrgMembership): boolean =>
  !sameMembership(saved, draft);

/** A project a person can be given, by Mate's name for it. */
export interface AccessProject {
  readonly ownerUserId: string | null | undefined;
  readonly projectId: string;
  /** "Snap · production", "Snap · Fen", or a project outside any Mate project by its own name. */
  readonly label: string;
}

const KIND_WORDS: Readonly<Record<string, string>> = {
  production: "production",
  stage: "stage",
  devstage: "dev / stage",
};

/**
 * Every project the organization can give, by its Mate name, in order: each Mate project's places
 * and Mates — a place by its kind, or by its own name under the app (`nameUnderApp`: "Snap - stage
 * 2" is Snap's "stage 2") where the group has several of that kind, a Mate by its row's name — then
 * projects outside any Mate project by their own names. Chiefs never.
 */
export function accessProjects(input: {
  readonly groups: ReadonlyArray<{
    readonly name: string;
    readonly projects: ReadonlyArray<{ readonly projectId: string; readonly kind: string }>;
  }>;
  /** Every project the viewer can name: its Zerops name. */
  readonly roster: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly chiefs: ReadonlySet<string>;
  readonly people: Readonly<Record<string, Pick<HqProjectPeople, "ownerUserId">>>;
  readonly placementsComplete: boolean;
  /** Each project's Mate row (`orgMateRows`): whether HQ holds it as a Mate, and its name. */
  readonly mates: Readonly<Record<string, Pick<MateRowFacts, "mate" | "name">>>;
}): ReadonlyArray<AccessProject> {
  const names = new Map(input.roster.map(({ id, name }) => [id, name]));
  const grouped = new Set<string>();
  const inGroups = input.groups.flatMap((group) => {
    for (const { projectId } of group.projects) grouped.add(projectId);
    if (group.projects.some(({ projectId }) => input.chiefs.has(projectId))) return [];
    return group.projects.map(({ projectId, kind }) => {
      const mate = input.mates[projectId];
      if (mate?.mate === true) return { projectId, label: `${group.name} · ${mate.name}` };
      const several = group.projects.filter((other) => other.kind === kind).length > 1;
      const whole = names.get(projectId);
      const own = whole === undefined ? undefined : nameUnderApp(whole, group.name);
      const place = several && own !== undefined ? own : (KIND_WORDS[kind] ?? kind);
      return { projectId, label: `${group.name} · ${place}` };
    });
  });
  const outside = input.roster.flatMap(({ id, name }) =>
    grouped.has(id) || input.chiefs.has(id) ? [] : [{ projectId: id, label: name }],
  );
  return [...inGroups, ...outside]
    .map((project) => ({
      ...project,
      ownerUserId:
        !input.placementsComplete || input.mates[project.projectId]?.mate
          ? input.people[project.projectId]?.ownerUserId
          : null,
    }))
    .toSorted((a, b) => a.label.localeCompare(b.label));
}

/** A person's own level on each project, by project id: what *Project access* edits. */
export type AccessDraft = Readonly<Record<string, string>>;

/** The draft as their grants read it: each project's own level. */
export const draftOf = (
  grants: ReadonlyArray<{ readonly projectId: string; readonly roleCode: string }>,
): AccessDraft =>
  Object.fromEntries(grants.map(({ projectId, roleCode }) => [projectId, roleCode]));

/** A chip's level: full, a developer's, read only, hidden — or theirs, a project they own. */
type ProjectChipLevel = "full" | "basic" | "read" | "hidden" | "owner";

/** One menu entry of a project chip: a level, or their own level there dropped. */
export interface ProjectChipAction {
  readonly choice: GivenLevel | "remove";
  readonly label: string;
}

export interface ProjectChip {
  readonly projectId: string;
  readonly label: string;
  readonly level: ProjectChipLevel;
  /** Changed since it was saved. */
  readonly changed: boolean;
  /** Their menu; empty where it is theirs or the viewer may change nothing. */
  readonly actions: ReadonlyArray<ProjectChipAction>;
}

const chipLevel = (roleCode: string | undefined) => levelOf(roleCode) ?? "hidden";

export function protectedMates(
  projects: ReadonlyArray<AccessProject>,
  userId: string | undefined,
  grants: AccessDraft,
  memberRole: string | undefined,
) {
  return new Set(
    projects.flatMap(({ projectId, ownerUserId }) =>
      protectsMateGrant(ownerUserId, userId, grants[projectId], memberRole) ? [projectId] : [],
    ),
  );
}

/** Show their own Mates and the projects with a grant in the draft. */
export function projectChips(input: {
  readonly owned: ReadonlySet<string>;
  readonly userId: string | undefined;
  readonly draft: AccessDraft;
  readonly saved: AccessDraft;
  readonly projects: ReadonlyArray<AccessProject>;
  readonly memberRole: string | undefined;
  readonly viewerRole: string | undefined;
  /** The viewer may change their access: an owner, or an admin on someone below admin. */
  readonly editable: boolean;
  /** The viewer's own page. */
  readonly self: boolean;
}): ReadonlyArray<ProjectChip> {
  const role = asOrgRole(input.memberRole);
  return input.projects.flatMap(({ projectId, label, ownerUserId }) => {
    const roleCode = input.draft[projectId];
    const owner = input.owned.has(projectId);
    const inherited =
      ownerUserId !== undefined && ownerUserId === input.userId ? levelOf(role) : null;
    if (!owner && roleCode === undefined && inherited === null) return [];
    const level = owner ? "owner" : chipLevel(roleCode ?? role);
    return [
      {
        projectId,
        label,
        level,
        changed: !owner && input.saved[projectId] !== roleCode,
        actions:
          !input.editable || level === "owner"
            ? []
            : projectReach(role) === "none"
              ? [
                  level === "full"
                    ? { choice: "read" as const, label: "Make read only" }
                    : { choice: "full" as const, label: "Give full access" },
                  { choice: "remove" as const, label: "Remove" },
                ]
              : (
                  defaultAccessMenu({
                    viewerRole: input.viewerRole,
                    memberRole: role,
                    self: input.self,
                    held: level,
                    override: true,
                  }) ?? []
                ).map(({ choice, label: words }: DefaultAccessAction) => ({
                  choice,
                  label: words,
                })),
      },
    ];
  });
}

const GIVEN: Readonly<Record<GivenLevel, ProjectAccessRole>> = {
  full: "ADMIN",
  read: "READ_ONLY",
  none: "NO_ACCESS",
};

/** One project's level as the person changed it here; `null`: no level of their own there. */
interface AccessEdit {
  /** What it was when they changed it. */
  readonly from: string | null;
  readonly to: ProjectAccessRole | null;
}

/**
 * What the person changed and hasn't saved, by project id. A project they left alone is never in
 * it, so saving never writes a level somebody else gave or took meanwhile.
 */
export type AccessEdits = Readonly<Record<string, AccessEdit>>;

export const NO_EDITS: AccessEdits = {};

/** The levels as the page draws them: what was read, with what the person changed over it. */
export function withAccessEdits(read: AccessDraft, edits: AccessEdits): AccessDraft {
  const shown: Record<string, string> = { ...read };
  for (const [projectId, { to }] of Object.entries(edits)) {
    if (to === null) delete shown[projectId];
    else shown[projectId] = to;
  }
  return shown;
}

/**
 * The edits with one project's level set — or, `remove`, their own level there dropped. A project
 * changed again keeps what it was at first; set back to that, it is no longer changed.
 */
export function withChoice(
  edits: AccessEdits,
  read: AccessDraft,
  projectId: string,
  choice: GivenLevel | "remove",
): AccessEdits {
  const { [projectId]: earlier, ...rest } = edits;
  const from = earlier === undefined ? (read[projectId] ?? null) : earlier.from;
  const to = choice === "remove" ? null : GIVEN[choice];
  return sameGrant(from, to) ? rest : { ...rest, [projectId]: { from, to } };
}

/**
 * The levels the picker offers for someone with this role, each besides *Unset*: read only and
 * full for someone the organization gives nothing; for anyone else the levels their role doesn't
 * give, and hiding for someone who works on or sees every project — never an owner or admin.
 */
export function pickerLevels(memberRole: string | undefined): ReadonlyArray<GivenLevel> {
  const role: ZeropsOrgRole = asOrgRole(memberRole);
  if (projectReach(role) === "none") return ["read", "full"];
  const base = levelOf(role);
  return [
    ...(base === "read" ? [] : (["read"] as const)),
    ...(base === "full" ? [] : (["full"] as const)),
    ...(mayHide(role) ? (["none"] as const) : []),
  ];
}

/** The picker's choices added to the edits: every project given a level, *Unset* ones left out. */
export function withPicks(
  edits: AccessEdits,
  read: AccessDraft,
  picks: Readonly<Record<string, GivenLevel | undefined>>,
): AccessEdits {
  return Object.entries(picks).reduce(
    (next, [projectId, level]) =>
      level === undefined ? next : withChoice(next, read, projectId, level),
    edits,
  );
}

/**
 * What saving writes: each project the person changed, its level now — `null` where their own level
 * there goes — and what it was when they changed it. Nothing where it already is so, nor on a
 * protected Mate.
 */
export function editedAccess(
  read: AccessDraft,
  edits: AccessEdits,
  owned: ReadonlySet<string>,
): Extract<HqAccessChange, { readonly kind: "projects" }>["set"] {
  return Object.entries(edits).flatMap(([projectId, { from, to }]) => {
    const now = read[projectId] ?? null;
    if (owned.has(projectId) || sameGrant(now, to)) return [];
    return [{ projectId, roleCode: to, from: { roleCode: from } }];
  });
}

/** A person's project access changes HQ stopped, by id. */
export const refusedAccess = (
  operations: ReadonlyArray<Pick<AccessOperationRow, "id" | "kind" | "state">>,
): ReadonlyArray<string> =>
  operations.flatMap(({ id, kind, state }) =>
    kind === "projects" && state === "failed" ? [id] : [],
  );

/** What a save sent, shown until their grants are read again. */
export interface SentAccess {
  readonly draft: AccessDraft;
  /** Their grants as the save started from them. */
  readonly before: AccessDraft | null;
  /** The changes already stopped then (`refusedAccess`). */
  readonly refused: ReadonlyArray<string>;
}

/**
 * Whether the page still shows what it sent: until their grants are read again, and no longer once
 * HQ stopped the change, or it would draw a level the person does not have.
 */
export const showsSent = (
  sent: SentAccess,
  grants: AccessDraft | null,
  refused: ReadonlyArray<string>,
): boolean =>
  (grants === sent.before || grants === null) && refused.every((id) => sent.refused.includes(id));

/** Something with one `@` and a dot after it; Zerops judges the rest. */
const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/** What stops an address before Zerops is asked; `null` where nothing does. */
export function addressProblem(value: string): string | null {
  const address = value.trim();
  if (address === "") return "Enter their e-mail address.";
  return ADDRESS.test(address) ? null : "That isn't an e-mail address.";
}

/** Why an invitation was not sent when the person closed Zerops' confirmation that it's them. */
export const INVITE_UNCONFIRMED = "Zerops sends an invitation only once you confirm it's you.";

/** A new account needs both names: Zerops makes it with them. */
export function nameProblem(first: string, last: string): string | null {
  return first.trim() === "" || last.trim() === "" ? "Enter their first and last name." : null;
}

/** An invitation always carries the typed names; HQ decides whether the account needs them. */
export function invitationChange(input: {
  readonly email: string;
  readonly names: { readonly firstName: string; readonly lastName: string };
  readonly membership: OrgMembership;
  readonly grants: ReturnType<typeof inviteGrants>;
}): Extract<HqAccessChange, { readonly kind: "invite" }> {
  return {
    kind: "invite",
    email: input.email,
    names: input.names,
    membership: input.membership,
    ...(input.grants.length === 0 ? {} : { grants: input.grants }),
  };
}

/** One project an invitation gives: a Mate project whole, or a Zerops project outside any. */
export interface InviteProject {
  /** The Mate project's group id, or the outside project's own id. */
  readonly key: string;
  readonly name: string;
  /** Every Zerops project it holds: its places and its Mates. */
  readonly projectIds: ReadonlyArray<string>;
}

/**
 * What an invitation offers to give, by name: each Mate project as one choice holding all of its
 * places and Mates — the same projects its People section gives — then projects outside any by
 * their own names. Chiefs never.
 */
export function inviteProjects(input: {
  readonly groups: ReadonlyArray<{
    readonly groupId: string;
    readonly name: string;
    readonly projects: ReadonlyArray<{ readonly projectId: string; readonly kind: string }>;
  }>;
  readonly roster: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly chiefs: ReadonlySet<string>;
}): ReadonlyArray<InviteProject> {
  const grouped = new Set(
    input.groups.flatMap(({ projects }) => projects.map(({ projectId }) => projectId)),
  );
  const apps = input.groups.flatMap((group) =>
    group.projects.length === 0 ||
    group.projects.some(({ projectId }) => input.chiefs.has(projectId))
      ? []
      : [
          {
            key: group.groupId,
            name: group.name,
            projectIds: group.projects.map(({ projectId }) => projectId),
          },
        ],
  );
  const outside = input.roster.flatMap(({ id, name }) =>
    grouped.has(id) || input.chiefs.has(id) ? [] : [{ key: id, name, projectIds: [id] }],
  );
  return [...apps, ...outside].toSorted((a, b) => a.name.localeCompare(b.name));
}

/**
 * The projects an invitation starts with: the one it was opened from, else the organization's
 * only project; none where there are several to choose from.
 */
export function invitePreselect(input: {
  readonly projects: ReadonlyArray<InviteProject>;
  /** The project the invitation was opened from (its group id). */
  readonly from: string | undefined;
}): ReadonlyArray<string> {
  if (input.from !== undefined)
    return input.projects.some(({ key }) => key === input.from) ? [input.from] : [];
  return input.projects.length === 1 ? [input.projects[0]!.key] : [];
}

/** The access an invitation gives on its projects. */
export type InviteLevel = "full" | "read";

/**
 * The levels an invitation offers for a membership, the first chosen: a Developer works (Full) or
 * looks (Read); a Guest only looks; a role that reaches every project by itself is given none.
 */
export function inviteLevels(membership: OrgMembership): {
  readonly levels: ReadonlyArray<InviteLevel>;
  readonly level: InviteLevel | null;
} {
  if (projectReach(membership.roleCode) !== "none") return { levels: [], level: null };
  return membership.canCreateProjects
    ? { levels: ["full", "read"], level: "full" }
    : { levels: ["read"], level: "read" };
}

const INVITE_ROLE: Readonly<Record<InviteLevel, ProjectAccessRole>> = {
  full: "ADMIN",
  read: "READ_ONLY",
};

/** What the invitation sends: every project of each picked one, at the level chosen. */
export function inviteGrants(input: {
  readonly projects: ReadonlyArray<InviteProject>;
  readonly picked: ReadonlyArray<string>;
  readonly level: InviteLevel;
}): ReadonlyArray<{ readonly projectId: string; readonly roleCode: ProjectAccessRole }> {
  return input.projects.flatMap(({ key, projectIds }) =>
    input.picked.includes(key)
      ? projectIds.map((projectId) => ({ projectId, roleCode: INVITE_ROLE[input.level] }))
      : [],
  );
}

/**
 * What the invitation's projects say the chosen role reaches: a Developer the projects picked and
 * their own, a Guest only those picked — or, with no project to pick yet, what they will get —
 * and a role that reaches every project says so, with nothing to pick.
 */
export function inviteReachLine(membership: OrgMembership, projects: number): string {
  switch (membership.roleCode) {
    case "OWNER":
      return "An owner reaches every project.";
    case "ADMIN":
      return "An admin reaches every project.";
    case "BASIC_USER":
      return "They work on every project by their role.";
    case "READ_ONLY":
      return "They see every project by their role.";
    case "NO_ACCESS":
      if (membership.canCreateProjects)
        return projects === 0
          ? "No projects to give yet: they can start their own."
          : "They get the projects you pick here, and the ones they start.";
      return projects === 0
        ? "No projects to give yet: they see the ones you add them to later."
        : "They see only the projects you pick here.";
  }
}

/**
 * What an invitation with no project picked says in place of its access: there is nothing to give
 * access to, so nothing is asked — a Developer starts their own, and either can be added later.
 */
export function noPickLine(membership: OrgMembership): string {
  return membership.canCreateProjects
    ? "No project picked: they can start their own, and you can add them to one later."
    : "No project picked: you can add them to one later.";
}
