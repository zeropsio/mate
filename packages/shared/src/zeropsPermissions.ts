/**
 * The verb rule: what a person may do in Mate, decided from Zerops roles alone — every reason a
 * refusal names, a decision's shape, and the rule for each verb HQ enforces. The client runs it over
 * its own live read of Zerops (the person's membership and each project's override for them) to
 * decide what it offers; HQ runs the same rule over the fresh read each verb carries and answers
 * the write, and its refusal wins. Nobody streams a verdict.
 *
 * Pure: no clock, no network.
 *
 * @module zeropsPermissions
 */
import {
  activeMember,
  effectiveRole,
  isMateKind,
  mayCreateProjects,
  projectReach,
  roleAtLeast,
  type MembershipFacts,
} from "./zeropsRoles.ts";

const REASONS = [
  "not_active_member",
  "unknown_kind",
  "not_project_reader",
  "not_mate_operator",
  "app_not_seen",
  "not_structure_writer",
  "cannot_create_projects",
  "not_project_admin",
  "not_own_new_mate",
  "kind_class_change",
  "project_gone",
  "held_as_environment",
  "not_a_mate",
  "mate_not_in_app",
  "not_your_change",
  "not_your_app",
  "changes_not_seen",
  "slot_taken",
  "not_app_developer",
  "not_app_merger",
  "author_not_in_app",
  "no_production",
  "not_releaser",
  "no_own_mate",
  "task_not_queued",
  "task_for_other_mate",
  "task_not_taken",
  "task_not_live",
  "not_task_taker",
  "not_task_putter",
  "not_task_stopper",
  "not_pool_held",
  "not_need_dropper",
  "task_not_held",
  "not_editor",
  "task_started",
] as const;

export type Reason = (typeof REASONS)[number];

export type Decision =
  | { readonly allow: true }
  | { readonly allow: false; readonly reason: Reason };

const ALLOW: Decision = { allow: true };
const refuse = (reason: Reason): Decision => ({ allow: false, reason });

/**
 * What the rule reads of Zerops for one person: their membership, and each project Zerops lists
 * them with their own override there (`override` absent: their org role holds). A project Zerops
 * does not list them is `undefined`: gone, or not theirs to know.
 */
export interface PermissionFacts {
  readonly member: MembershipFacts | undefined;
  readonly project: (projectId: string) => { readonly override?: string | undefined } | undefined;
}

type Member = MembershipFacts;

const roleOn = (facts: PermissionFacts, member: Member, projectId: string) =>
  effectiveRole(facts.project(projectId)?.override, member.roleCode);

/** How far a role reaches on a project (`projectReach`): sees it, works on it, administers it. */
const reads = (role: string | undefined) => projectReach(role) !== "none";
const works = (role: string | undefined) => {
  const reach = projectReach(role);
  return reach === "work" || reach === "administer";
};
const administers = (role: string | undefined) => projectReach(role) === "administer";

const writer = (member: Member) => roleAtLeast(member.roleCode, "ADMIN");

/** Basic user or above on one of the projects Zerops still lists. */
const developsIn = (facts: PermissionFacts, member: Member, projectIds: ReadonlyArray<string>) =>
  projectIds.some((id) => facts.project(id) !== undefined && works(roleOn(facts, member, id)));

/**
 * Read only or above on one of the application's projects, or in the organization while Zerops lists
 * them none of those projects; an owner or admin sees every application. One whose every project is
 * hidden from the person is hidden with them.
 */
const seesApp = (facts: PermissionFacts, member: Member, projectIds: ReadonlyArray<string>) => {
  if (writer(member)) return true;
  const listed = projectIds.filter((id) => facts.project(id) !== undefined);
  return listed.length === 0
    ? reads(member.roleCode)
    : listed.some((id) => reads(roleOn(facts, member, id)));
};

/** Creating an application: Zerops' own *can create projects*. */
export function createAppPermission(facts: PermissionFacts): Decision {
  const member = activeMember(facts.member);
  if (member === undefined) return refuse("not_active_member");
  return mayCreateProjects(member) ? ALLOW : refuse("cannot_create_projects");
}

/**
 * Whether the reader made this application, as far as the client can know it. HQ's rule reads the
 * application's maker (mate-hq `internal/permissions` `Target.CreatedBy`, its P5 case): one holding no
 * project is seen and pushed to by whoever made it. HQ sends no maker, but it lists an application to
 * its reader by that same rule (`tree.go` `SeesApp`), so one it lists holding no project to a member
 * whose organization role reads nothing is theirs. `listed`: HQ lists it to this reader.
 */
export function madeByReader(
  facts: PermissionFacts,
  app: { readonly projectIds: ReadonlyArray<string>; readonly listed?: boolean | undefined },
): boolean {
  const member = activeMember(facts.member);
  return (
    member !== undefined &&
    app.listed === true &&
    app.projectIds.length === 0 &&
    !reads(member.roleCode)
  );
}

/**
 * Reading an application (`read_app`) or pushing to its code (`push_repo`), by its projects and
 * whether the reader made it (`creator`, `madeByReader`): its maker sees and pushes to it while it
 * holds no project.
 */
export function appPermission(
  facts: PermissionFacts,
  verb: "read_app" | "push_repo",
  projectIds: ReadonlyArray<string>,
  creator = false,
): Decision {
  const member = activeMember(facts.member);
  if (member === undefined) return refuse("not_active_member");
  const made = creator && projectIds.length === 0;
  if (!made && !seesApp(facts, member, projectIds)) return refuse("app_not_seen");
  if (verb === "read_app") return ALLOW;
  return developsIn(facts, member, projectIds) ||
    (projectIds.length === 0 && (works(member.roleCode) || made))
    ? ALLOW
    : refuse("not_app_developer");
}

/**
 * The organization's structure — applications, environments, remotes, its automated Mates' key, its
 * tasks' stops, its GitHub app: an owner or admin.
 */
export function structurePermission(facts: PermissionFacts): Decision {
  const member = activeMember(facts.member);
  if (member === undefined) return refuse("not_active_member");
  return writer(member) ? ALLOW : refuse("not_structure_writer");
}

/** Adding a Mate to an application: whoever sees it and may create projects. */
export function addMatePermission(
  facts: PermissionFacts,
  projectIds: ReadonlyArray<string>,
  creator = false,
): Decision {
  const seen = appPermission(facts, "read_app", projectIds, creator);
  if (!seen.allow) return seen;
  return mayCreateProjects(facts.member!) ? ALLOW : refuse("cannot_create_projects");
}

/** Operating a Mate (`observe_mate`): who its door opens for, Basic user or above on its project. */
export function operateMatePermission(facts: PermissionFacts, projectId: string): Decision {
  const member = activeMember(facts.member);
  if (member === undefined) return refuse("not_active_member");
  if (facts.project(projectId) === undefined) return refuse("project_gone");
  return works(roleOn(facts, member, projectId)) ? ALLOW : refuse("not_mate_operator");
}

/**
 * Writing a Mate's record — making one (`create`) for a project held as `held`, or editing it: an
 * admin of its project; a project held as an environment takes no new Mate record.
 */
export function mateRecordPermission(
  facts: PermissionFacts,
  projectId: string,
  input: { readonly create: boolean; readonly held: string },
): Decision {
  const member = activeMember(facts.member);
  if (member === undefined) return refuse("not_active_member");
  if (facts.project(projectId) === undefined) return refuse("project_gone");
  if (!administers(roleOn(facts, member, projectId))) return refuse("not_project_admin");
  return input.create && (input.held === "stage" || input.held === "production")
    ? refuse("held_as_environment")
    : ALLOW;
}

/**
 * Attaching a project to an application as `kind`, from how it is held now (`held`, `none` for
 * nowhere). `projectId` `null` is a project the person is about to make: theirs as its owner.
 */
export interface AttachTarget {
  readonly projectId: string | null;
  readonly projectIds: ReadonlyArray<string>;
  readonly kind: string;
  readonly held: string;
  readonly slotTaken: boolean;
}

export function attachPermission(facts: PermissionFacts, target: AttachTarget): Decision {
  const member = activeMember(facts.member);
  if (member === undefined) return refuse("not_active_member");
  const listed =
    target.projectId === null ? { override: "OWNER" } : facts.project(target.projectId);
  if (listed === undefined) return refuse("project_gone");
  if (writer(member)) return ALLOW;
  const grant = listed.override;
  if (isMateKind(target.kind)) {
    if (!(member.canCreateProjects === true && administers(grant)))
      return refuse("not_own_new_mate");
    if (target.held === "stage" || target.held === "production") return refuse("kind_class_change");
    return appPermission(facts, "read_app", target.projectIds);
  }
  if (!administers(effectiveRole(grant, member.roleCode))) return refuse("not_project_admin");
  if (isMateKind(target.held)) return refuse("kind_class_change");
  if (target.held !== "" && target.held !== "none") return refuse("not_structure_writer");
  if (target.projectIds.length === 0) return refuse("not_app_developer");
  const develop = appPermission(facts, "push_repo", target.projectIds);
  if (!develop.allow) return develop;
  return target.slotTaken ? refuse("slot_taken") : ALLOW;
}

/**
 * Setting a Mate up on the project that holds it, as HQ's start decides it: `add_mate` and `attach`
 * in its application, or, held in none, making its record.
 */
export function setUpMatePermission(
  facts: PermissionFacts,
  projectId: string,
  projectIds: ReadonlyArray<string>,
  held: string,
): Decision {
  if (projectIds.length === 0)
    return mateRecordPermission(facts, projectId, { create: true, held });
  const adds = addMatePermission(facts, projectIds);
  if (!adds.allow) return adds;
  return attachPermission(facts, { projectId, projectIds, kind: "mate", held, slotTaken: false });
}

/**
 * Who merges an application's changes, where it limits that (`HqMergers`): the organization's
 * owners and admins, and the people it names by Zerops user id. `undefined`: whoever may push.
 */
export interface MergeLimit {
  readonly people: ReadonlyArray<string>;
}

/** Inside an application's merge limit: an owner or admin of the organization, or a named person. */
const mergesWithin = (member: Member, limit: MergeLimit) =>
  writer(member) || (member.userId !== undefined && limit.people.includes(member.userId));

/** Application-wide change grants. HQ publishes per-change presses separately. */
export function changePermission(
  facts: PermissionFacts,
  verb: "read_change" | "comment_change" | "merge_change",
  projectIds: ReadonlyArray<string>,
  mergers?: MergeLimit | null,
  creator = false,
): Decision {
  const read = appPermission(facts, "read_app", projectIds, creator);
  if (!read.allow || verb === "read_change") return read;
  if (verb === "comment_change" && projectIds.length === 0)
    return appPermission(facts, "push_repo", projectIds, creator);
  const member = facts.member!;
  if (!developsIn(facts, member, projectIds)) return refuse("not_app_developer");
  return verb === "merge_change" && mergers != null && !mergesWithin(member, mergers)
    ? refuse("not_app_merger")
    : ALLOW;
}

/**
 * An environment's deploys: keeping its deploy token takes Basic user or above on its project or
 * the structure; deploying again, Basic user or above on it — and, on a production whose application
 * limits who merges (`productionMergers`), a place inside that limit: the same people release.
 * A stage passes none.
 */
export function deployPermission(
  facts: PermissionFacts,
  verb: "keep_deploy_token" | "redeploy",
  projectId: string,
  productionMergers?: MergeLimit | null,
): Decision {
  const member = activeMember(facts.member);
  if (member === undefined) return refuse("not_active_member");
  const listed = facts.project(projectId) !== undefined;
  if (verb === "keep_deploy_token") {
    if (writer(member)) return listed ? ALLOW : refuse("project_gone");
    return listed && works(roleOn(facts, member, projectId)) ? ALLOW : refuse("not_app_developer");
  }
  if (!(listed && works(roleOn(facts, member, projectId)))) return refuse("not_app_developer");
  return productionMergers != null && !mergesWithin(member, productionMergers)
    ? refuse("not_app_merger")
    : ALLOW;
}

/** An application's production: its Zerops project, a Git production, or none. */
export type ReleaseProduction =
  | { readonly kind: "zerops"; readonly projectId: string }
  | { readonly kind: "git" }
  | null;

/**
 * Deleting a stage's or a production's Zerops project with its application: an admin of that
 * project, as Zerops itself lets only full access delete a project, the organization's own role
 * lowered there included. A project Zerops does not list is gone, or not theirs to know.
 */
export function deleteProjectPermission(facts: PermissionFacts, projectId: string): Decision {
  const member = activeMember(facts.member);
  if (member === undefined) return refuse("not_active_member");
  if (facts.project(projectId) === undefined) return refuse("project_gone");
  return administers(roleOn(facts, member, projectId)) ? ALLOW : refuse("not_project_admin");
}

/**
 * Taking a project out of its application: an environment by the structure's writers, a Mate by an
 * admin of its project. Who a person is on it comes before whether it exists.
 */
export function detachPermission(
  facts: PermissionFacts,
  projectId: string,
  held: string,
): Decision {
  const member = activeMember(facts.member);
  if (member === undefined) return refuse("not_active_member");
  const projectAdmin = administers(roleOn(facts, member, projectId));
  if (!writer(member) && !projectAdmin) return refuse("not_project_admin");
  if (facts.project(projectId) === undefined) return refuse("project_gone");
  if (writer(member) && !isMateKind(held)) return ALLOW;
  if (!projectAdmin) return refuse("not_project_admin");
  return isMateKind(held) ? ALLOW : refuse("not_structure_writer");
}

/**
 * A task of an application's Board, as its verbs read it: where it stands as HQ stores it
 * (`stored` — a taken task whose every change closed unmerged is still `taken`, though HQ shows it
 * `closed`: the verbs decide on what it is, the Board draws what HQ shows), who put it there (the
 * person who put it, from a conversation or on the Board directly, by Zerops user id; `null` for
 * every other source), the least Board protocol a Mate reads its source at
 * (`mateBoardProtocolOf`), who has it, and whether a queued task was given back by a Mate that may
 * still hold it (`givenBack`: handed out, its link down, no other Mate on it yet), and the Mate its
 * put named to take it (`forMate`; `null`: any Mate).
 */
export interface BoardTask {
  readonly stored: string;
  /** It ended with its change closed unmerged, and nobody has it. */
  readonly dropped: boolean;
  readonly putBy: string | null;
  readonly givenBack: boolean;
  readonly protocol: number;
  readonly taker:
    | { readonly kind: "pool"; readonly mateProjectId: string }
    | { readonly kind: "person"; readonly userId: string; readonly mateProjectId: string }
    | null;
  readonly forMate: string | null;
  /** It failed, and a Try again of it waits to begin: Stop withdraws it. */
  readonly retrying?: boolean;
  /** While that Try again waits: the Zerops user id of who pressed it, where HQ names them. */
  readonly retriedBy?: string | undefined;
}

/**
 * The reader of a Board, as its verbs read them: who they are in the organization, from Zerops, and
 * whether HQ lets them act on every task of it (`any_task`; `false` while HQ has not said so).
 */
export interface TaskReader {
  readonly member: MembershipFacts | undefined;
  readonly anyTask: boolean;
}

/**
 * One of the application's Mates, as a Take reads it: whom HQ names its owner, whether it is
 * automated, and the Board protocol its server reads (`identity.board`, the `MATE_BOARD_PROTOCOL`
 * its overview advertises; 0 where it says none): one below a task's ignores the task it is sent,
 * so it would never be linked to its conversation or end.
 */
export interface BoardMate {
  readonly projectId: string;
  readonly ownerUserId: string | undefined;
  readonly automated: boolean;
  readonly boardProtocol: number;
}

/** A task still on the Board: held, queued, handed out, at work, waiting on a person, or taken. */
const LIVE_TASK: ReadonlySet<string> = new Set([
  "held",
  "queued",
  "assigned",
  "working",
  "waiting",
  "taken",
]);

const takes = (member: Member, task: BoardTask) =>
  task.taker?.kind === "person" &&
  member.userId !== undefined &&
  task.taker.userId === member.userId;

const puts = (member: Member, task: BoardTask) =>
  task.putBy !== null && member.userId !== undefined && task.putBy === member.userId;

/** Who pressed the Try again that waits on it: theirs to take back until its Mate begins. */
const retries = (member: Member, task: BoardTask) =>
  task.retrying === true && member.userId !== undefined && task.retriedBy === member.userId;

/**
 * Taking a queued task (`take_task`) for one of the person's own Mates in the application — one HQ
 * names them owner of, never an automated one, and only one whose server reads the task's source;
 * of a task its put named a Mate for, only that Mate (`task_for_other_mate`). `mateProjectId` names
 * the Mate, absent: any of theirs (whether the Board offers Take at all).
 */
export function takeTaskPermission(
  reader: TaskReader,
  task: BoardTask,
  mates: ReadonlyArray<BoardMate>,
  mateProjectId?: string,
): Decision {
  const member = activeMember(reader.member);
  if (member === undefined) return refuse("not_active_member");
  const own = mates.filter(
    (mate) =>
      !mate.automated &&
      mate.boardProtocol >= task.protocol &&
      member.userId !== undefined &&
      mate.ownerUserId === member.userId &&
      (mateProjectId === undefined || mate.projectId === mateProjectId),
  );
  if (own.length === 0) return refuse("no_own_mate");
  if (task.forMate !== null && !own.some((mate) => mate.projectId === task.forMate))
    return refuse("task_for_other_mate");
  return task.stored === "queued" ? ALLOW : refuse("task_not_queued");
}

/** Giving a taken task back to the queue (`release_task`): its taker, or whoever may act on any task. */
export function releaseTaskPermission(reader: TaskReader, task: BoardTask): Decision {
  const member = activeMember(reader.member);
  if (member === undefined) return refuse("not_active_member");
  if (!takes(member, task) && !reader.anyTask) return refuse("not_task_taker");
  return task.stored === "taken" ? ALLOW : refuse("task_not_taken");
}

/** Marking a taken task done (`done_task`): its taker alone. */
export function doneTaskPermission(reader: TaskReader, task: BoardTask): Decision {
  const member = activeMember(reader.member);
  if (member === undefined) return refuse("not_active_member");
  if (!takes(member, task)) return refuse("not_task_taker");
  return task.stored === "taken" ? ALLOW : refuse("task_not_taken");
}

/**
 * Stopping a task still on the Board, or withdrawing a failed one's Try again that has not begun
 * (`stop_task`): whoever may act on any task, its putter, or its taker; that Try again, also who
 * pressed it.
 */
export function stopTaskPermission(reader: TaskReader, task: BoardTask): Decision {
  const member = activeMember(reader.member);
  if (member === undefined) return refuse("not_active_member");
  if (!reader.anyTask && !puts(member, task) && !takes(member, task) && !retries(member, task))
    return refuse("not_task_stopper");
  return LIVE_TASK.has(task.stored) || task.retrying === true ? ALLOW : refuse("task_not_live");
}

/**
 * Dropping one of a held task's needs (`drop_need`): its putter, or whoever may act on any task. A need
 * dropped no longer holds it; the last, and it is queued.
 */
export function dropNeedPermission(reader: TaskReader, task: BoardTask): Decision {
  const member = activeMember(reader.member);
  if (member === undefined) return refuse("not_active_member");
  if (!reader.anyTask && !puts(member, task)) return refuse("not_need_dropper");
  return task.stored === "held" ? ALLOW : refuse("task_not_held");
}

/**
 * Editing a person's put's title and brief (`edit_task`): its putter, or whoever may act on any task, and
 * only while no Mate works on it — held, or queued with no Mate that may still hold it — so the
 * words never change under a Mate's work. Another source's task is nobody's: its words are its
 * source's.
 */
export function editTaskPermission(reader: TaskReader, task: BoardTask): Decision {
  const member = activeMember(reader.member);
  if (member === undefined) return refuse("not_active_member");
  if (task.putBy === null || (!reader.anyTask && !puts(member, task))) return refuse("not_editor");
  return task.stored === "held" || (task.stored === "queued" && !task.givenBack)
    ? ALLOW
    : refuse("task_started");
}

/** Whether a task's panel offers to edit its title and brief in place. */
export type TaskWords = "edit" | "none";

export function taskEditable(reader: TaskReader, task: BoardTask): TaskWords {
  return editTaskPermission(reader, task).allow ? "edit" : "none";
}
