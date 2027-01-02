import type { HqUnbuildable } from "@t3tools/shared/hqProblems";
import { oneOrMany, listWords } from "@t3tools/shared/listWords";
import { ORG_PERSONA_TEMPLATES_MAX } from "@t3tools/shared/personaTemplates";
import * as Schema from "effect/Schema";
import {
  HqRemoteRefusalReason,
  REMOTE_REFUSED_UNWORDED,
  remoteRefusalWords,
  HqGitEnvironmentRefusalReason,
  HqGitRequestRefusalReason,
  type HqRemoteRefusal,
} from "@t3tools/shared/hqGitTargets";
/**
 * HQ's refusals in the person's words. HQ answers a refusal with a code and, for its structure, a
 * reason (`mate-hq spec/protocol.md` § Refusals and retries): a permission's
 * (`@t3tools/shared/zeropsPermissions`'s `REASONS`, every one of which has words here, or the type fails) or
 * one of the structure's own. The words are the client's; a reason this build has none for is named by
 * itself.
 *
 * Pure (rule R1).
 *
 * @module hq/refusals
 */
import type { MERGE_REFUSALS } from "@t3tools/shared/hqChanges";
import { CHAT_LINK_NOT_FOUND } from "@t3tools/shared/hqChatLinks";
import { HQ_MERGERS_MAX } from "@t3tools/shared/hqMergers";
import { ARTIFACT_TITLE_MAX, ARTIFACTS_PER_APP } from "@t3tools/shared/hqArtifacts";
import { SERVICE_ASK_WORDS } from "../mateServiceAsks.ts";
import { fileSize } from "../gitBrowse/blob.ts";
import { releaseOnItsWay } from "../gitDelivery.ts";
import type { HqOfferState } from "@t3tools/shared/hqOffers";
import type { HqGateReason } from "@t3tools/shared/hqWork";
import type { PushTagRefusal, ReleaseRefusal } from "@t3tools/shared/hqRelease";
import type { HqZeropsAnswer } from "@t3tools/shared/hqOperationFailure";
import type { Reason } from "@t3tools/shared/zeropsPermissions";

/** Every permission's refusal, in words: a reason left out does not compile. */
const PERMISSION_WORDS: { readonly [R in Reason]: string } = {
  not_active_member: "You are not an active member of this organization in Zerops.",
  unknown_kind: "This version of Mate doesn't know this kind of project, so it is left as it is.",
  not_project_reader: "You have no access to this Zerops project.",
  not_mate_operator: "You need more than Read access to this Mate's Zerops project.",
  app_not_seen: "You have no access to that project.",
  cannot_create_projects:
    "Your Zerops membership does not allow adding Mates or creating projects.",
  not_structure_writer: "Only an owner or admin of the organization can do this.",
  not_project_admin: "You need Admin access to this Zerops project.",
  not_own_new_mate:
    "Only an owner or admin of the organization adds this here, or you, with a Mate you have just made.",
  kind_class_change:
    "Only an owner or admin of the organization turns a Mate into a stage or production, or back.",
  project_gone: "This Zerops project is gone.",
  held_as_environment: "This Zerops project is its project's stage or production, not a Mate.",
  not_a_mate: "This Zerops project isn't set up as a Mate.",
  mate_not_in_app: "This Mate is in no project yet.",
  not_your_change: "Only the change's author, or its own Mate, can do this.",
  not_your_app: "A Mate reaches only its own project's repositories.",
  changes_not_seen:
    "You need more than Read access to one of this project's Zerops projects to see its changes.",
  slot_taken:
    "This project has one of this kind already. Only an owner or admin of the organization replaces it.",
  not_app_developer:
    "You need more than Read access to one of this project's Zerops projects to do this.",
  not_app_merger:
    "Only the organization's Owner and Admins, and the people they pick, merge and release here.",
  author_not_in_app: "Only a Mate of this project proposes its recipe.",
  no_production: "This project has no production yet.",
  not_releaser: "You need more than Read access to production to release.",
  no_own_mate: "Only a person with a Mate of their own in this project takes its tasks.",
  task_not_queued: "This task is no longer waiting in the queue.",
  task_for_other_mate: "This task was put for another Mate, so only that Mate takes it.",
  task_not_taken: "Nobody has this task taken now.",
  task_not_live: "This task is over.",
  not_task_taker: "Only the person who took this task does this.",
  not_task_putter: "Only the person who put this task on the Board answers it.",
  not_task_stopper:
    "Only the person who put this task on the Board, the person who took it, or an owner or admin stops it.",
  not_pool_held: "No automated Mate is on this task now.",
  not_need_dropper:
    "Only the person who put this task on the Board, or an owner or admin, drops what it waits for.",
  task_not_held: "This task waits for no other task now.",
  not_editor: "Only the person who put this task on the Board, or an owner or admin, edits it.",
  task_started: "A Mate has this task now, so its words stay as they are.",
};

/**
 * Why HQ did not merge a change (`MERGE_REFUSALS`), in words: what stopped it, so the person knows
 * whether pressing again can help. A refusal left out does not compile.
 */
const MERGE_WORDS: { readonly [R in (typeof MERGE_REFUSALS)[number]]: string } = {
  head_moved: "Its Mate pushed to it since you opened it. Review it again.",
  conflict: "It no longer merges cleanly.",
  empty: "There is nothing in it the merged code doesn't already have.",
  already_merged: "It is merged already.",
  unrelated: "It shares no history with the merged code.",
  no_change: "Nothing was pushed to it yet.",
  unknown:
    "Git could not check whether it merges cleanly: nothing was pushed to it, or it is too large to check.",
  main_moved: "Other changes merged since its Preview was built. Update its Preview first.",
  change_not_open: "This change is merged or closed already.",
  github_blocked:
    "GitHub won't merge its pull request yet: the repository's rules or required checks hold it back. See its pull request on GitHub.",
  github_refused: "GitHub refused to merge its pull request. See its pull request on GitHub.",
  github_unreachable: "GitHub did not answer, so nothing was merged. Try again.",
  github_no_pull: "Its pull request on GitHub isn't open yet. Try again in a minute.",
  github_closed: "Its pull request was closed on GitHub.",
  github_wrong_base:
    "Its pull request on GitHub now merges into another branch, not the repository's default one, so Mate won't merge it. See the pull request on GitHub.",
};

/** A press that deletes, replaces or disconnects a thing other than the one its page showed. */
export const CHANGED_SINCE_SEEN =
  "This changed since your page showed it, so nothing was done. Look at it again before you press.";

/** HQ's code for a merge it refused before Git merged anything: a file above its limit, or more than its box has memory for. */
export const MERGE_TOO_LARGE = "too_large";

/**
 * A merge HQ refused for its size (`413 too_large`), as one sentence the person hands
 * to their Mate as it is. HQ names no file: the Mate finds it itself. Every merge `too_large` gets
 * it, as the review's Copy beside it keys on the code alone; the sizes are said where HQ gave them.
 */
export const mergeTooLargeWords = (limit: number | undefined, size: number | undefined) =>
  limit === undefined || size === undefined
    ? "Automatic merge refused: it is too large for Mate to merge. Merge main into the branch and push."
    : `Automatic merge refused: a file of ${fileSize(size)} changed both in the merged code and in this change, above the ${fileSize(limit)} merge limit. Merge main into the branch, resolve the file, and push.`;

/**
 * HQ's code for a call Zerops refused HQ outright (`mate-hq spec/protocol.md` § Refusals and retries):
 * never retried.
 */
const ZEROPS_REFUSED = "zerops_refused";

type ZeropsRefusal = "unauthorized" | "forbidden" | "not_found" | "invalid";

/**
 * What Zerops said no to when it refused HQ itself, and who can change it: Zerops' reason, never
 * the person's permission. A reason left out does not compile.
 */
const ZEROPS_REFUSAL_WORDS: { readonly [R in ZeropsRefusal]: string } = {
  unauthorized:
    "Zerops no longer accepts Mate's access. An owner or admin of the organization has to restore it.",
  forbidden:
    "Zerops does not let Mate read this. An owner or admin of the organization checks Mate's access in Platform.",
  not_found: "Zerops has no such project or service any more.",
  invalid: "Zerops did not accept this request. Tell an owner or admin of the organization.",
};

const isZeropsRefusal = (reason: string): reason is ZeropsRefusal =>
  Object.hasOwn(ZEROPS_REFUSAL_WORDS, reason);

/**
 * The one form of a call Zerops refused, wherever HQ carries Zerops' answer (a refusal's `zerops`,
 * an operation's failure of origin `zerops`): Zerops' own sentence exactly as sent, or `code` where
 * Zerops sent none.
 */
export const zeropsRefusedWords = (code: string, words: string | null): string =>
  `Zerops refused: ${words ?? code}`;

/**
 * A release that changes a running service's settings, or of which HQ can't tell what the setup changed in them,
 * asked without the plan a person reviewed.
 */
const SETTINGS_REVIEW =
  "This release changes a setting of a service Production runs, or it isn't clear what the setup changed. Review it, then release what you reviewed.";

/** A release of which HQ could not tell whether it changes a running service's settings. */
const SETTINGS_UNKNOWN =
  "It isn't clear which of Production's settings this release changes, so nothing went out. Review it again in a minute.";

/**
 * Why HQ made no release or rollback (`RELEASE_REFUSALS`), in words: only a main or a plan that
 * moved, a newer release, a service production lacks, or production once it is set up, is helped by
 * reviewing it again. A refusal left out does not compile.
 */
const RELEASE_WORDS: { readonly [R in ReleaseRefusal]: string } = {
  production_moved: "Production changed since you read this.",
  group_moved: "What goes out changed. Read it again.",
  candidate_moved: "What goes out changed. Read it again.",
  no_group_main: "The project's setup files aren't merged yet, so there is nothing to tag.",
  tag_taken: "A release of this version exists already. Choose a newer version.",
  tag_not_newer: "A newer release exists. Choose a version newer than every release.",
  unknown_service: "It lists a service the project's production does not have.",
  entry_not_on_main: "It lists a commit that isn't merged.",
  release_not_approved: "That release was refused, so production cannot go back to it.",
  git_release_blocked:
    "Mate couldn't confirm the production branch is ready for this release, so nothing was pushed. Review it again.",
  release_running: "A release is on its way. Release once it ends.",
  production_preparing:
    "Production is still being set up. Its first release goes out with it; review again once it's ready.",
  release_review_blocked:
    "The review found something to correct before this release; its finding says what.",
  release_creation_review_required:
    "Production lacks a service this release needs. Review the release, with that service's settings and cost, then approve it.",
  release_plan_changed: "Production changed since you read this.",
  release_settings_review_required: SETTINGS_REVIEW,
  release_settings_unknown: SETTINGS_UNKNOWN,
  release_setup_missing:
    "A service this release lists has no matching setup in its zerops.yaml at that commit; its finding names which.",
  release_rollback_service_missing:
    "Production has no service this version needs, and a rollback cannot create one. Release what is merged with that service in the setup, then roll back again.",
};

/** HQ's code for a deploy it will not run again: its release could not create services in Production. */
const CREATION_UNRESOLVED = "release_creation_unresolved";

/**
 * A deploy HQ will not run again (`release_creation_unresolved`), in words: the release by the tag
 * HQ names (`This release` where it has none) and the services whose creation did not succeed.
 */
const creationUnresolvedWords = (
  tag: string | undefined,
  services: ReadonlyArray<string> | undefined,
) => {
  const named = services ?? [];
  const names = named.length === 0 ? "a service" : listWords(named);
  const it = oneOrMany(Math.max(named.length, 1), "it", "them");
  return `${tag === undefined || tag === "" ? "This release" : tag} needs ${names}, and creating ${it} in Production did not succeed. Review a new release: it creates what Production lacks before it deploys.`;
};

/** What a release says where the application's merge limit names nobody who may release now. */
export const NOBODY_RELEASES = "An Owner or Admin can release this.";

/** What a roll back says where the application's merge limit names nobody who may roll back now. */
export const NOBODY_ROLLS_BACK = "An Owner or Admin can roll this back.";

/**
 * Why the release permission keeps a person from rolling production back (`not_releaser`), as the
 * roll back says it: the permission's own words name a release.
 */
export const NOT_ROLLBACKER = "You need more than Read access to production to roll back.";

/**
 * Why HQ pushed no tag again (`PUSH_TAG_REFUSALS`), in words; a release or repository with no tag
 * is `release_tag_not_found`'s own. A refusal left out does not compile.
 */
const PUSH_TAG_WORDS: { readonly [R in PushTagRefusal]: string } = {
  tag_not_refused: "GitHub has this tag already, or Mate is pushing it now.",
  not_kept_on_github: "This repository is no longer kept on GitHub, so the tag has nowhere to go.",
};

const isPushTagRefusal = (reason: string | undefined): reason is PushTagRefusal =>
  reason !== undefined && Object.hasOwn(PUSH_TAG_WORDS, reason);

/** How long a name HQ takes is. */
const NAME_LENGTH = "A name has 1 to 100 characters.";

/** What to do about a project's name another holds, and whose rule it is. */
const NAMES_UNIQUE = "Mate keeps project names unique, so choose another name.";

/** Where a project with no Mate is found, as its name's refusal says it: a surface links it. */
export const KEPT_CODE_PLACE = "Code, Kept code";

/**
 * Why a project's name will not do, before its press: too long, or held by a project of the
 * organization — one the menu does not draw is found, and freed, where its code is kept.
 */
export function projectNameWords(
  problem:
    | { readonly kind: "too_long" }
    | { readonly kind: "taken"; readonly name: string; readonly drawn: boolean },
): string {
  if (problem.kind === "too_long") return NAME_LENGTH;
  const held = `${problem.name} is already a project in this organization`;
  return problem.drawn
    ? `${held}. ${NAMES_UNIQUE}`
    : `${projectNameHiddenHolder(problem.name)} Choose another name.`;
}

/** A typed name a project the menu does not draw (it has no Mate) holds, in one short sentence. */
export const projectNameHiddenHolder = (name: string): string =>
  `${name} is taken by a project with no Mate.`;

/** The person's Chief stands already, said of a Create HQ refused and of a birth that stopped. */
export const CHIEF_ALREADY_REGISTERED = "You already have a Chief.";

/** HQ could not read a repository: the same call may read it yet. */
const REPO_UNREAD = "The repository couldn't be read. Try again.";

/** A request with a field HQ could not read: the page's own fault, nothing the person can mend. */
const UNREAD_REQUEST = "This request couldn't be read, so nothing was done.";

/** What a Create whose Zerops sign-in HQ did not take says. */
const SIGN_IN_RAN_OUT = "Your Zerops sign-in ran out. Sign in again.";

/**
 * HQ's own refusals — its structure's (`mate-hq spec/protocol.md` § Structure, lifecycle, deploys, recipes
 * and Mate observation) and its changes' (`mate-hq spec/protocol.md` § Changes) — in words.
 */
const STRUCTURE_WORDS: Readonly<Record<string, string>> = {
  // A change's "try" list, the pages its Mate offers a person to try (mate-hq internal/changes/routes.go):
  // the Mate writes them, so the words say whose to fix.
  try: "The change's list of pages to try can't be read. Ask your Mate to write it again.",
  try_repo: "A page to try names a repository that can't be read. Ask your Mate to fix it.",
  try_setup: "A page to try names a setup that can't be read. Ask your Mate to fix it.",
  try_item: "A page to try needs a page or a path, one of them. Ask your Mate to fix it.",
  try_page: "A page to try names a page that can't be read. Ask your Mate to fix it.",
  try_path: "A page to try has a path that can't be read. Ask your Mate to fix it.",
  try_port:
    "A page to try has a port outside 1 to 65535, or a port beside a page. Ask your Mate to fix it.",
  try_caption: "A page to try has a caption that can't be read. Ask your Mate to fix it.",
  // An ask between Mates, or its approval (`mate-hq spec/mate-link.md`, Who may ask a Mate): who lacks
  // access, and the way on.
  project_not_reached:
    "Someone who can use the asking Mate can't open the asked Mate's project in Zerops, so nothing was sent. Give them Basic user or above there, or ask from a Mate only people with access use.",
  owner_only:
    "That Mate's owner lets only their own Mates ask it, so nothing was sent. Its owner can change that in the Mate's settings.",
  not_owner: "Only this Mate's owner can set who may ask it.",
  // A task put as the answer to a Mate's question (`POST /api/apps/:id/tasks`, `answers`).
  answers:
    "There is no such question of a Mate, so the task was not added. Reload the page and try again.",
  // Whether a Mate's questions ring one's devices (`PUT /api/me/bell/mates/:projectId`).
  rings:
    "Couldn't check whether this Mate may ring you, so nothing changed. Reload the page and try again.",
  // Connected apps (`mate-hq spec/assistants.md`): the approval page, and an app's own calls.
  assistants_off: "Your organization has turned off connected apps.",
  request: "This link is too old. Start again in the app you came from.",
  assistant_calls: "The app asks too often. It can go on in a minute.",
  // Claiming a Mate (`POST /api/mates/:projectId/owner`) another person owns already.
  mate_owned: "Another person owns this Mate now.",
  // Put live before the project's setup is merged (`mate-hq spec/structure.md` S13d).
  setup_not_merged: "Waits for this project's setup to be merged into main.",
  combine_not_own:
    "A change can only combine with its own Mate's other open changes in the same repository. Ask your Mate to combine others.",
  // A started connection to GitHub whose attempts HQ spent without an answer it could keep.
  not_finished: "Connecting the repository to GitHub didn't finish. Try again.",
  not_behind: "This Stage already runs its source's newest commit. There is nothing to update.",
  change_half_merged:
    "A change is merged in only some of its repositories. Update this Stage once it is merged in all of them.",
  bad_branch: "Git does not accept this branch name. Enter another one.",
  after_merge: "This rule can't be used for a Stage. Reload the page and pick again.",
  not_stage: "Only a Stage builds from a source by its own rule. Reload the page.",
  // Put live's start where production's setup files hold no production (`release_tier_absent`),
  // HQ's sentence as its reason.
  "This project's setup has no production tier.":
    "This project's setup doesn't describe production yet, so it can't go live. Ask your Mate to add it.",
  // A release asked without its reviewed plan that changes a running service's settings, or can't tell what
  // the setup changed in them, HQ's sentence as its reason beside `reasonCode` release_settings_review_required.
  "This release changes the settings of a service Production runs, or cannot tell what the setup changed in them; review it, then release the reviewed plan.":
    SETTINGS_REVIEW,
  // A release over a version put there by hand that its review did not name, beside `reasonCode`
  // release_review_required.
  "Reload to review what this release replaces.": "Reload to review what this release replaces.",
  // A release whose effect on a running service's settings HQ could not tell, beside `reasonCode`
  // release_settings_unknown: HQ's sentence now, and the one it sent before.
  "The settings of the services Production runs could not be compared with this release, so nothing was released. Review it again in a minute.":
    SETTINGS_UNKNOWN,
  "HQ could not tell which settings of the services Production runs this release changes, so nothing was released. Review it again in a minute.":
    SETTINGS_UNKNOWN,
  // A write in a shape HQ no longer takes: the page is of an older build.
  client_outdated: "This page is from an older version of Mate. Reload it, then try again.",
  // A Mate's stage (`mate-hq spec/structure.md`, Stage): Hold on a Mate whose zcp cannot hold it, Update on one
  // that follows main.
  // A task given to a Mate with its crew (mate-hq internal/tasks/takers.go).
  crew: "The crew this task names can't be read. Reload the page and give it again.",
  mate_cannot_take_crew:
    "This Mate can't take a task with its crew yet: update the Mate, then try again.",
  // A vault change's restarts (mate-hq internal/structure/vault_restarts.go): the page sends them.
  service_ids:
    "The services this vault change restarts can't be read. Reload the page and save again.",
  writes: "Where this vault change writes can't be read. Reload the page and save again.",
  keys: "The names this vault change writes can't be read. Reload the page and save again.",
  tell: "Which Mate this vault change tells, or what, can't be read. Reload the page and save again.",
  mate_cannot_hold_stage:
    "This Mate's computer can't keep its app as it is yet: update the Mate, then try again.",
  stage_follows: "Its app already stays up to date, so there is nothing to update.",
  mode_not_allowed: "This project no longer offers that mode.",
  name_length: NAME_LENGTH,
  face_length: "A face has at most 64 characters.",
  // The organisation's tier tags (`PUT /api/org/tier-tags`, mate-hq internal/structure/tier_tags.go).
  stage_tag: "Give the stage tag 1 to 50 characters.",
  production_tag: "Give the production tag 1 to 50 characters.",
  tag_reserved: "Mate reads the mate and chief tags itself. Pick other words.",
  tags_same: "Give stage and production different tags.",
  // A page of the Board's live work or of releases asked after a change or a tag HQ does not read as
  // one, or for a version that is none: the page is of an older read.
  before: "This earlier page can't be read. Reload this page and try again.",
  since: "The work of this version isn't known. Reload this page and try again.",
  // HQ's own project named where a write changes a project (a restart, a start, a rename, an
  // approved value or restart): HQ keeps it out of every project's writes.
  hq_project: "That is Mate's own project, which isn't changed from here.",
  mate_record_missing: "There is no record of this Mate yet.",
  app_name_taken: `Another project in this organization already has this name. ${NAMES_UNIQUE}`,
  app_not_found: "That project is gone.",
  app_has_mate:
    "A Mate still works on this project. Delete it first, or try again in a minute if it was just deleted.",
  // A write HQ sent to a Zerops project is not answered yet: a birth's create, a deploy's submit.
  project_write_in_flight:
    "Zerops has not yet answered a change sent to one of its projects. Try again in a few seconds.",
  // A birth whose job ended before HQ placed the project it made: only its own Delete reaches it.
  birth_project_unplaced:
    "A Mate being set up here has a Zerops project that was never taken in. Delete that Mate on its own first, then delete this again.",
  mate_not_found: "There is no such Mate.",
  // A press that came after HQ had closed it as never arrived (mate-hq internal/press).
  never_arrived: "It reached Mate too late, so nothing was done. Try again.",
  // A Stage's removal (mate-hq structure lifecycle, start admission).
  mate_inside: "This Stage holds its own Mate. Delete that Mate, and the Stage goes with it.",
  stage_rollout_running:
    "A deploy or another change to this Stage is running. Remove it once that ends.",
  // A change whose branch shares no history with main (mate-hq changes).
  unrelated_history: "This branch shares no history with main, so it can't be merged into it.",
  // Push tag again, said by its own words wherever it reaches a person (`PUSH_TAG_WORDS`).
  tag_not_refused: PUSH_TAG_WORDS.tag_not_refused,
  not_kept_on_github: PUSH_TAG_WORDS.not_kept_on_github,
  release_tag_not_found: "This release has no tag in that repository.",
  tag: "That release tag can't be pushed.",
  // A Mate's ask naming a message it does not serve (mate-hq matelink chainOf).
  serving: "The Mate named a message that was not sent to it, so nothing was sent.",
  placed_or_production_taken:
    "This Zerops project is in a project already, or that project has its production.",
  production_taken:
    "That project has its production already. Close this form and open the existing production.",
  branch_taken: "An environment already uses this branch. Choose another branch.",
  class_move_receipt_required:
    "This Move needs a credential and job migration that can't be completed yet.",
  held_changed: "Somebody changed this project meanwhile. Try again.",
  changed_since_seen: CHANGED_SINCE_SEEN,
  // A roll back to what Production runs (mate-hq internal/releases).
  nothing_to_change: "Production runs these already.",
  // A Mate's hand-over (`POST /api/mates/:projectId/hand-over`).
  not_owner_or_admin: "Only an owner or admin of the organization can hand this Mate over.",
  owner_not_member: "That person is not an active member of this organization.",
  // A person's access change (`POST /api/access-changes`, `DELETE /api/access-changes/:id`).
  admin_required: "Only an owner or admin of the organization changes who is on the team.",
  already_member: "That address is already on the team or invited.",
  not_invited: "They are no longer waiting on an invitation: they joined, or it was withdrawn.",
  role_gives_project:
    "An Owner's or Admin's role opens every project, so none can be hidden from them and nothing was sent. Invite them as a Guest or Developer to limit them.",
  project_stays_hidden:
    "This invitation hides a project, which Zerops refuses for an Admin, so nothing was sent again. Withdraw it and invite them again.",
  operation_in_flight: "Something else is still running here. Try again once it ends.",
  operation_running: "It's still running.",
  // A member's tokens before their removal (`POST /api/members/:userId/take-over/:tokenId`).
  key_awaits_mate:
    "A new Mate has yet to connect with this key. Try again once it has, or in an hour if it hasn't.",
  own_take_over: "You can't take over your own tokens. Another Owner or Admin does it.",
  owner_required: "This Mate needs a new owner. Pick who gets it, then replace the key.",
  owner_role_required: "An Owner made this token, so only an Owner can delete it.",
  // A call with a Mate and the keys it runs on (`/api/voice`). The call and Settings say their own, with a press.
  "no-key": "There is no OpenAI key for this call. Add one in Settings.",
  "not-yours": "The OpenAI key for this call isn't yours to use.",
  "key-refused": "OpenAI refused the key.",
  "model-refused": "The key may not use OpenAI's voice model.",
  "no-credit": "The credit of the OpenAI key has run out.",
  "too-busy": "OpenAI is too busy right now. Try again in a moment.",
  "openai-failed": "OpenAI couldn't go on with this call.",
  "key-removed": "The key was removed, so the call ended.",
  moved: "This call moved to another window or device.",
  longest: "OpenAI ends a call after two hours.",
  left: "This call has ended.",
  failed: "This call didn't start. Call again.",
  call_not_found: "This call is no longer there.",
  sets_it_themselves: "You can set up voice for the organization yourself, in Settings.",
  offer: UNREAD_REQUEST,
  seen: UNREAD_REQUEST,
  unread: "Not everything in this project could be read. Read it again.",
  session: UNREAD_REQUEST,
  report: UNREAD_REQUEST,
  language: UNREAD_REQUEST,
  month: UNREAD_REQUEST,
  added_at: UNREAD_REQUEST,
  set_at: UNREAD_REQUEST,
  // What a press says it read (a change, a task, a list of who merges).
  basis: UNREAD_REQUEST,
  words_mark: UNREAD_REQUEST,
  // A release's review of a Production whose deploy key is missing or refused.
  "Production's vault could not be read, because Mate has no deploy key for it. Renew the key on Production's page.":
    "Production's vault couldn't be read: Mate has no deploy key for it. Renew the key on Production's page.",
  "Production's vault could not be read, because Zerops refused its deploy key. Renew the key on Production's page.":
    "Production's vault couldn't be read: Zerops refused its deploy key. Renew the key on Production's page.",
  "Production moved to another organization, so its vault could not be read. Remove it from the application in Projects, or move it back in Zerops, open Mate again and renew its deploy key in Projects.":
    "Production moved to another organization, so its vault couldn't be read. Remove it from the application in Projects, or move it back in Zerops, open Mate again and renew its deploy key in Projects.",
  // An organization's persona templates (`@t3tools/shared/personaTemplates`).
  revision_conflict: "Someone else changed this template meanwhile.",
  too_many_templates: `An organization keeps at most ${ORG_PERSONA_TEMPLATES_MAX} templates. Delete one first.`,
  // A Mate's changes (`@t3tools/shared/hqChanges`), as a person meets them.
  repo_not_found: "There is no such repository.",
  // A repository HQ will not delete (`DELETE /api/apps/:appId/repos/:repo`).
  group_repository: "This is the project's main repository, so it can't be deleted.",
  "in_use:git_environment":
    "A Git environment delivers this repository. Remove that environment first.",
  "in_use:remote": "This repository mirrors to GitHub or GitLab. Disconnect the mirror first.",
  "in_use:open_change": "This repository has an open change. Merge or close it first.",
  "in_use:deploy": "A deploy of this repository is running. Try again when it finishes.",
  // A repository's Git storage limit (`PUT /api/apps/:appId/repos/:repo/storage`).
  cap_range: "A repository's storage limit is a whole number of GiB from 1 to 100.",
  cap_below_usage: "This repository already holds more than that. Choose a larger limit.",
  repo_not_moved:
    "This repository's Git isn't in storage of its own yet, so its limit can't be changed.",
  change_not_found: "There is no such change.",
  // A wake of a change's asleep previews (`POST /api/apps/:appId/changes/:n/wake`).
  mate_cannot_wake: "Its Mate can't wake previews yet.",
  task_not_taken_or_assigned: "This change has no active task to end.",
  attachment_not_found: "There is no such picture.",
  commit_not_found: "There is no such commit.",
  // A Chief's Create on a project that already stands.
  chief_needs_new_project:
    "A Chief always gets a new Zerops project of its own. Choose Set up Chief to make one.",
  // An application's recipe (`@t3tools/shared/hqRecipe`).
  recipe_too_large: "This project's recipe is too large to read here.",
  recipe_tier_absent: "This project's recipe no longer declares that tier. Read the recipe again.",
  recipe_declares_zcp:
    "The recipe declares a zcp service. Remove it from the recipe before adding a Mate. The Mate brings its own zcp service.",
  service_not_buildable:
    "The setup files declare a service Mate can't build. It needs one of this project's repositories and a build setup.",
  repo_unavailable: REPO_UNREAD,
  mate_service_unknown: "The Mate's service in this project could not be identified.",
  // A scope HQ no longer shows the reader: they lost access to it, or it is gone.
  "no-access": "This is no longer open to you: your access to it ended, or it is gone.",
  base_one_repo: "A change built on another change stays in its base's repository.",
  ticket_refused:
    "This Mate's sign-in ticket was used already or has expired. Connect the Mate again.",
  parts: "The parts this Mate asked for couldn't be read.",
  // An application's environments and their deploy keys (`mate-hq spec/protocol.md` § Git remotes,
  // environments and delivery).
  environment_name_missing: "An environment needs a name.",
  environment_name_long: "An environment's name has at most 63 characters.",
  environment_name_invalid:
    "An environment's name starts with a letter and has only small letters, digits and dashes.",
  environment_name_taken:
    "This project has an environment of that name already. Close this form and open Add again to get a new name.",
  environment_not_found: "There is no such environment.",
  // HQ keeps every secret it is given (a deploy key, an AI key, a webhook's, an intake's, Slack's,
  // Discord's) only sealed under its own key (`mate-hq spec/protocol.md` § Health, `keys`).
  no_key_secret:
    "There is no key to keep secrets with yet. Whoever runs Mate for your organization sets its HQ_KEY_SECRET.",
  // A deploy asked again ("Run again", `mate-hq spec/protocol.md` § Structure, lifecycle, deploys, recipes
  // and Mate observation).
  deploy_not_found: "There is no such deploy.",
  deploy_superseded: "Another deploy stands in this one's place now.",
  deploy_running: "It is being deployed now.",
  service_not_declared: "The recipe declares no such service here.",
  // A release rolled back to (`mate-hq spec/protocol.md` § Releases).
  release_not_found: "There is no such release.",
  // Asking for a release (`mate-hq spec/protocol.md` § Releases).
  release_not_offered: "There is nothing to release right now.",
  changes_not_waiting: "These changes no longer wait for a release: they are live or were dropped.",
  recipient_cannot_release: "Somebody you picked can no longer release. Pick again.",
  // A page at a public link (`mate-hq spec/artifacts.md`); `artifactRefusalWords` words a link's own.
  artifact_refused: "The link can't hold this page.",
  files: "The page could not be sent for its link.",
  source: "The page's name is too long for a link.",
  artifact_not_found: "This link is off already.",
  artifacts_off: "Public links are not set up here.",
  // People in a room (`mate-hq spec/live.md` § Rooms).
  too_many_rooms: "This tab shows too many rooms at once. Close one.",
  room_full: "This room is full.",
};

/** HQ has not read from Zerops what the person may do here. */
const RIGHT_UNREAD = "Zerops hasn't said what you may do here.";

/**
 * Why HQ refused a press on a change (`mate-hq spec/changes.md`, the person change presses: accept,
 * stop, rebuild, merge, not-now, try-again, merge-ask, send-back and close, with their common
 * refusals), where no table above words it: keyed by HQ's reason, or by its code where it sends the
 * code alone.
 */
const CHANGE_ACT_WORDS: Readonly<Record<string, string>> = {
  // The link of a Mate whose Zerops key lost its project (mate-hq internal/projectkeys).
  key_without_project:
    "This Mate's key has no access to its project. Give the key access to this project in Zerops again and the Mate reconnects on its own.",
  revision_moved: "It changed since you opened it, so nothing was done. Look at it again.",
  revision_not_ready: "There is nothing new to build: its Preview already matches this version.",
  no_acceptance:
    "This version came in without an Accept, so it cannot merge by itself. Check it again, then merge it.",
  acceptance_open: "It is accepted already, and its Preview is on its way.",
  build_open: "Its Preview is building already. Wait for it to finish.",
  change_merging: "It is being merged right now.",
  mate_gone: "Its Mate is gone, so nothing can build it.",
  mate_repairs: "Its Mate is fixing it, so it cannot be merged yet.",
  core_judging: "It is merging by itself, so there is nothing to merge here yet.",
  mate_needs_update: "Its Mate needs an update before it can take this change.",
  base_not_accepted: "Its base has not been accepted. Accept that change first.",
  base_dropped: "Its base was dropped, so it cannot go on.",
  base_first: "Its base has to merge first.",
  holds_other_work: "It holds work from other changes. Settle those first.",
  held_work_dropped: "It holds work from a change that was dropped.",
  held_by_combination: "Its work is held in a combined change. Accept that change instead.",
  repo_unavailable: "The repository couldn't be reached. Try again.",
  still_judging: "Mate is still checking this change. Try again in a moment.",
  not_author_or_admin: "Only its author or an admin can stop this.",
  build_not_found: "That Preview build is gone.",
  build_not_passed: "Its Preview build has not passed.",
  github_disconnected: "GitHub is disconnected, so nothing was merged.",
  github_branch_not_in_step: "Its branch on GitHub is not at the accepted version.",
  github_checks_required: "GitHub's required checks have not passed.",
  github_check_failed: "GitHub's checks failed.",
  github_review_required: "GitHub needs an approving review.",
  recipe_validation_invalid:
    "The project's setup files have a mistake, so nothing was merged. Ask its Mate to correct them.",
  recipe_validation_unavailable:
    "Zerops did not answer, so the project's setup files couldn't be checked and nothing was merged. Try again.",
  too_large: "It is too large for Mate to take.",
  not_author_or_merger: "Only its author or a person who merges can do this.",
  automatic_merge_not_waiting: "It is no longer waiting to merge automatically.",
  not_your_mate: "Only the person who owns its Mate can do this.",
  rule_not_stopped: "Its automatic merge has not stopped, so there is nothing to try again.",
  ask_not_needed: "You can do this yourself, so there is nobody to ask.",
  recipient_cannot_merge: "Somebody you asked cannot merge it. Ask someone else.",
  ask_moved: "This ask is gone already, so nothing was done.",
  conflict_not_current: "It no longer conflicts with the merged code.",
  mate_unavailable: "Its Mate is not available right now. Try again later.",
  notice_kept: "Its Mate has been asked already.",
  draft_not_ready: "The Draft is not ready yet.",
  // A first change into an empty repository (`mate-hq spec/mate-link.md`, the first code answer).
  coming: "The repository's code is still being brought in. Wait for it to finish.",
  asked: "Another Mate asked where to keep this repository's code. Answer it there first.",
  unborn: "The repository has no code yet. Bring its code in first.",
  draft: "GitHub keeps this repository, so its first code goes in through a Draft.",
  // What the person may do here is not read (`may`'s `not`).
  unread: RIGHT_UNREAD,
  invalid: UNREAD_REQUEST,
  browser_unproven: "Reload Mate here to confirm it",
  browser_new: "Only a browser you already confirmed can do this.",
  browser_ended: "It was signed out from another browser, so it stays signed out.",
  browser_not_found: "It is signed out already.",
  session_required: "Your sign-in ran out. Sign in again.",
  assistant_required: "The app's connection to Mate ended. Connect it again.",
  organisation_required: "You belong to more than one organization. Choose one to continue.",
  zerops_person_required: "Your sign-in was refused. Sign in again.",
  app_not_found: "This project is gone, or you can no longer reach it.",
  change_not_found: "This change is gone, or you can no longer reach it.",
  branch_protected:
    "GitHub's rules keep this branch for pull requests, so Mate can't push to it. Use another branch.",
  change_held: "Another open change carries this one: it lands and closes with that change.",
  repository_without_id:
    "GitHub named a repository without its id, so Mate couldn't tell which repository it was.",
};

/**
 * Why HQ says a press is not the person's (`may`'s `not`), where HQ sent no sentence with it;
 * `undefined` for a code this build has no words for.
 */
export function rightRefusalWords(code: string): string | undefined {
  if (code === "unread") return RIGHT_UNREAD;
  if (code === "admin_required") return hqRefusalWords({ code: "forbidden", reason: code });
  return Object.hasOwn(PERMISSION_WORDS, code) ? PERMISSION_WORDS[code as Reason] : undefined;
}

/** What a refusal says when this build has no words for HQ's code or reason: never the bare code. */
const HQ_REFUSED_UNWORDED = "This was refused for a reason this version of Mate cannot name yet.";

/** What a press on a task says where its words are no longer the ones the person read. */
export const ASK_CHANGED_WORDS = "The task changed. Read it again.";

/** What Try again says where the failure the person read is not the latest. */
export const TASK_FAILED_AGAIN = "This task failed again. Check the latest failure.";

/** What an answer to a task's question says where the question is another by now. */
export const QUESTION_CHANGED = "This question has changed. Read it again.";

/** What a press on an earlier take says where nobody can name who has the task now. */
export const TAKEN_AGAIN = "This task has been taken again.";

/** What an edit of a task says where somebody rewrote it since its fields opened. */
export const EDIT_CHANGED_WORDS =
  "Somebody rewrote this task while you were editing, so yours wasn't saved. Copy your words, press Cancel, then edit the new ones.";

/**
 * Why HQ refused a setting of automated Mates' sources — an intake, the organization's Slack app or
 * Discord application, its GitHub app, an application's channel, webhooks and schedules, the limits
 * on each task (`AutomationRefused` in
 * `mate-hq spec/protocol.md` § Automation and issue intake, Slack, Discord and the GitHub webhook, GitHub) —
 * in words: what is wrong, and what the person does.
 */
const AUTOMATION_WORDS = {
  // A Mate's word of a task its agent never began (mate-hq internal/tasks/mate_door.go).
  not_started: "This Mate hasn't started this task yet.",
  // An Accept of a task that waits for approval.
  ask_changed: ASK_CHANGED_WORDS,
  // A press on a task by what its reader saw of it, which is no more.
  failure_moved: TASK_FAILED_AGAIN,
  question_moved: QUESTION_CHANGED,
  take_over: TAKEN_AGAIN,
  // An intake (GitHub).
  repo_not_connected: "Connect this repository to the project first.",
  repo: "That is no GitHub repository. Name it as owner/name.",
  label: "A label has 1 to 50 characters and isn't mate:blocked, which Mate uses itself.",
  repository_changed:
    "The repository on GitHub is no longer the one connected. Connect it again under Repositories.",
  // The organization's GitHub app (`mate-hq spec/protocol.md` § GitHub).
  // GitHub did not answer HQ: setting an app up, adding it, or saying who owns it.
  github_unavailable: "GitHub didn't answer just now, so nothing changed. Try again in a moment.",
  // An app a person's own GitHub account owns: GitHub lets only that person add it.
  personal_app:
    "Only the person who set this GitHub app up can add it on GitHub: it belongs to their own GitHub account. Ask them to add it, or have an Owner or Admin set up an app on your organization's GitHub account in Settings › Automation.",
  needs_owner_seal:
    "Nobody is recorded to have set this GitHub app up, so Mate uses it for nothing. An Owner or Admin makes it again.",
  // Slack.
  slack_workspace_taken: "Another organization takes tasks from this Slack workspace already.",
  bot_token: "That is not a bot token. Copy it again from the app's settings.",
  bot_token_refused: "Slack refused that bot token. Install the app again and copy its new token.",
  signing_secret: "That is not a signing secret. Copy it again from Basic Information.",
  slack_unreachable: "Slack could not be reached. Try again in a moment.",
  slack_not_connected: "Connect Slack first.",
  channel: "That is not a Slack channel ID. Copy it from the channel's details.",
  not_in_channel: "Invite @Mate to the channel first, then try again.",
  // Slack and Discord.
  channel_not_found:
    "There is no such channel the bot can see. Copy the ID from the channel's details, and add the bot first.",
  channel_taken: "Another project takes tasks from that channel already.",
  // Discord.
  discord_application_taken: "Another organization uses this Discord application already.",
  discord_unreachable: "Discord could not be reached. Try again in a moment.",
  application_id:
    "That application ID does not match the bot token. Copy both again from the Developer Portal.",
  public_key:
    "That public key does not match the application. Copy it again from General Information.",
  commands_refused:
    "Discord refused Mate's /mate command. Check the bot token and the application, then connect again.",
  channel_id: "That is not a Discord channel ID. Copy it with Developer Mode on.",
  not_connected: "Connect Discord first.",
  channel_kind: "Mate opens threads only in a text or announcement channel. Choose one of those.",
  // Webhooks and schedules.
  name: "A name has at most 80 characters.",
  too_many: "A project holds at most 20 of these. Delete one first.",
  webhook_not_found: "That webhook is gone already.",
  brief: "A brief has at most 16,000 characters.",
  day: "Choose the day of the week it runs on.",
  time_zone: "That time zone isn't known. Use one like Europe/Prague.",
  schedule_not_found: "That schedule is gone already.",
  schedule_changed: "The schedule changed. Check its next run.",
  // Muting an organization.
  muted: "Say whether the organization is muted or not.",
  // The limits on each task.
  minutes: "Minutes are a whole number from 1 to 1,440.",
  cost: "Cost is an amount above $0 and at most $10,000, or empty for none.",
  budget: "A budget is an amount above $0 and at most $1,000,000, or empty for none.",
  model: "There is no such model. Choose one from the list.",
  // The organization's AI keys.
  key_value:
    "That is not a key: a key is up to 1,024 characters with no spaces. Copy it again from the provider.",
  unknown_provider: "No keys are kept for that provider.",
  // The keys that pay for calls, pictures and videos (`/api/media/keys`), and what a Mate makes on them.
  key_provider: "This key is another provider's. Choose that one, or paste this one's key.",
  not_the_giver: "Only the person who gave the key can let it pay for more.",
  pays: "Choose what the key pays for.",
  use: UNREAD_REQUEST,
  month_usd: "A limit is an amount above $0 and at most $10,000.",
  person_usd: "Each person's share is an amount above $0 and at most the month's limit.",
  "provider-failed": "The provider didn't answer as it should. Try again in a moment.",
  "not-on": "The key here doesn't pay for this yet. Whoever gave it can allow it in Settings.",
  "over-limit": "This month's limit of the key is spent.",
  "price-changed": "The price changed since it was shown. Nothing was charged.",
  "refused-words": "The provider won't make what these words ask for.",
  "too-large": "What came back is larger than 20 MB, so it wasn't kept.",
  unusable: "What came back is no picture or video a page can show.",
  lost: "It didn't come back in time.",
  interrupted: "HQ restarted while it was being made, and nothing came back. Make it again.",
  busy: "Too much is going on at once. Try again in a moment.",
  made_not_found: "This picture or video is no longer kept.",
  act: UNREAD_REQUEST,
  asked_by: UNREAD_REQUEST,
  askedBy: UNREAD_REQUEST,
  design: UNREAD_REQUEST,
  file: UNREAD_REQUEST,
  inputs: UNREAD_REQUEST,
  kind: UNREAD_REQUEST,
  place: UNREAD_REQUEST,
  price: UNREAD_REQUEST,
  ratio: UNREAD_REQUEST,
  seconds: UNREAD_REQUEST,
  // What a Mate asks HQ of who came into it (`no_word`), and of the services its setup needs.
  watcher_silent: "HQ hasn't heard who came into this Mate for a while. It asks again by itself.",
  watcher_unnamed: "HQ hasn't heard who came into this Mate yet. It asks again by itself.",
  watcher_ahead: "HQ doesn't know yet who came into this Mate. It asks again by itself.",
  change_running: "Something is changing at this Mate right now. It asks again once that ends.",
  service_unknown: "HQ doesn't know which service this Mate runs in.",
  no_signer: "HQ can't vouch for who came into this Mate right now. It asks again by itself.",
  application_moved: "This Mate belongs to another project now, so nothing was created.",
  recipe_moved: "The setup files changed meanwhile. Read them again, then ask again.",
  card: UNREAD_REQUEST,
  id: UNREAD_REQUEST,
  numbers: UNREAD_REQUEST,
  question: UNREAD_REQUEST,
  signature: UNREAD_REQUEST,
  take: UNREAD_REQUEST,
} as const;

const isAutomationRefusal = (reason: string): reason is keyof typeof AUTOMATION_WORDS =>
  Object.hasOwn(AUTOMATION_WORDS, reason);

/**
 * What a write HQ refused says when Zerops did not answer the roles it is decided over
 * (`503 zerops_unanswered`): nothing was done, and pressing again may go through.
 */
export const ZEROPS_UNANSWERED = "Zerops is not answering, so nothing was done. Try again.";

export const GIT_BOX_UNAVAILABLE = "The Git box is not available right now. Try again later.";

/**
 * What a call says where HQ failed on a defect of its own (`500 internal`): HQ answered, and the
 * same ask fails the same way until HQ is fixed, so the words never invite another try.
 */
export const HQ_DEFECT =
  "Something is broken on Mate's side, so asking again will fail the same way.";

/**
 * What a call says where HQ holds no credential that reads what it needs of the project
 * (`503 zerops_unavailable`, reason `no_credential`): no presented key, environment deploy token
 * or Mate key covers it, so HQ decided nothing. Trying again changes nothing until one does.
 */
export const ZEROPS_NO_CREDENTIAL =
  "Mate has no access key for this project in Platform, so nothing was done. Open the project's Mate, or renew its deploy token, then try again.";

/** What anything asked of the organization's HQ says where its official HQ is not open here. */
export const HQ_NOT_OPEN = "This organization is not open here.";

/** Reasons HQ gives when it refuses a release press. */
export const RELEASE_GATE_WORDS: { readonly [R in HqGateReason]: string } = {
  // A way forward, not a dead end: Production comes with the first release.
  "first-setup": "No Production yet: putting the app live makes it.",
  "outside-production":
    "This project's production runs outside Mate, so Mate releases nothing to it.",
  pending: "Reading what a release would carry…",
  "in-flight": "A release is on its way.",
  "no-group-main":
    "There is nothing to release yet: the project's setup isn't merged, or its part for Production is missing or too large. It comes with a merged change to the setup.",
  "nothing-merged": "Nothing is merged to release.",
  "nothing-new": "Production already runs what is merged.",
  "git-unsettled": "The last production hand-over needs to be settled.",
  "git-credential":
    "A repository's GitHub connection stopped. Repair it under Repositories before releasing.",
};

const isGateReason = (reason: string): reason is HqGateReason =>
  Object.hasOwn(RELEASE_GATE_WORDS, reason);
/**
 * Why HQ starts no hand-over of a Mate to a person who could not open it. The dialog refuses both
 * itself (`mateHandOver.logic.ts`), so like the verb rule's reasons these are not HQ's alone.
 */
export const HAND_OVER_WORDS = {
  receiver_without_project:
    "That person can't open this Mate yet. Give them access to work on its project first.",
  chief_stays: "A Chief stays with its own person, so it can't be handed over.",
};
const isHandOverReason = (reason: string): reason is keyof typeof HAND_OVER_WORDS =>
  Object.hasOwn(HAND_OVER_WORDS, reason);

const isPermissionReason = (reason: string): reason is Reason =>
  Object.hasOwn(PERMISSION_WORDS, reason);
const isMergeRefusal = (reason: string): reason is keyof typeof MERGE_WORDS =>
  Object.hasOwn(MERGE_WORDS, reason);
const isReleaseRefusal = (reason: string): reason is ReleaseRefusal =>
  Object.hasOwn(RELEASE_WORDS, reason);

/** A release refusal's words by its code, where a finding carries that code; else `undefined`. */
export const releaseRefusalSaid = (code: string): string | undefined =>
  isReleaseRefusal(code) ? RELEASE_WORDS[code] : undefined;

const GIT_ENVIRONMENT_WORDS: Record<HqGitEnvironmentRefusalReason, string> = {
  forbidden:
    "Your role cannot change Git environments. Ask an organization owner or admin to do this.",
  app_not_found:
    "This application is no longer available. Return to the application list and choose another.",
  environment_not_found:
    "This environment is no longer available. Refresh the application and choose another.",
  production_taken:
    "This application already has a production environment. Remove it before adding another.",
  branch_taken:
    "This branch already has a Git environment. Choose another branch or open its existing environment.",
  environment_name_taken: "An environment already uses this name. Choose another name.",
  environment_name_missing: "The environment needs a name. Enter one to continue.",
  environment_name_long: "The environment name is too long. Use at most 63 characters.",
  environment_name_invalid:
    "The environment name is invalid. Start with a letter and use lowercase letters, digits and dashes.",
  review_stale: "The repositories changed since your review. Review them again before continuing.",
  no_repositories:
    "This application has no connected repositories. Connect a repository before adding a Git environment.",
  history_loss_confirmation_required:
    "This adoption would replace repository history. Review the changes and confirm the replacement to continue.",
};
const GIT_REQUEST_WORDS: Record<HqGitRequestRefusalReason, string> = {
  request_changed:
    "This request was already used for different settings. Close Git setup and start it again.",
};
const decodeRemoteReason = Schema.decodeSync(HqRemoteRefusalReason);
const isGitEnvironmentRefusal = Schema.is(HqGitEnvironmentRefusalReason);
const isGitRequestRefusal = Schema.is(HqGitRequestRefusalReason);

/**
 * The one sentence for an answer HQ gave in a shape this Mate does not decode: a version mismatch
 * about `what` ("the Slack app"), and either side may be the older one.
 */
const DISAGREES_LEAD = "This page and Mate's servers disagree on ";

export const hqDisagreesOn = (what: string): string =>
  `${DISAGREES_LEAD}${what}: one of them needs an update.`;

/**
 * The one failure line of a read, from HQ or the platform: what could not be read, then the
 * reason the source gave, when it gave one. The surface puts its *Try again* beside it.
 */
export const couldntRead = (what: string, reason?: string | null): string => {
  const why = reason?.trim() ?? "";
  if (why === "") return `Couldn't read ${what}.`;
  // A disagreement already says what could not be read, and why: said once, not after itself.
  if (why.startsWith(DISAGREES_LEAD)) return why;
  return `Couldn't read ${what}. ${why}`;
};

/**
 * The words this build has for HQ's refusal; undefined where the refusal is new to it. Every code and
 * reason of the HQ this build pins has words here, save those its unit's list of unworded pairs still holds.
 */
export function knownRefusalWords(refusal: Said): string | undefined {
  const words = refusalWords(refusal);
  // A reason HQ filled with its own code says no more than the code: worded as the code alone.
  if (words !== undefined || refusal.reason !== refusal.code) return words;
  return refusalWords({ ...refusal, reason: undefined });
}

/** What HQ said in a refusal, as knownRefusalWords reads it. */
type Said = {
  readonly code: string;
  readonly reason: string | undefined;
  readonly remote?: HqRemoteRefusal;
  readonly gitSetup?: boolean;
  /** Zerops' answer, where HQ carried one (`zerops_refused`). */
  readonly zerops?: HqZeropsAnswer | undefined;
  /** The release and the services HQ names beside `release_creation_unresolved`. */
  readonly tag?: string | undefined;
  readonly services?: ReadonlyArray<string | HqUnbuildable> | undefined;
  /** The change HQ names beside `change_half_merged`, and what its open part adds. */
  readonly change?: number | undefined;
  readonly needs?: ReadonlyArray<string> | undefined;
  /** The repository an open change (`change`) keeps, and the one of that change that stays. */
  readonly repo?: string | undefined;
  readonly stays?: string | undefined;
  /** What to say where this build has no words for it; the composer's own sentence otherwise. */
  readonly unworded?: string;
};

/** Why nobody can build a service the setup files declare, and what they should say instead. */
export function notBuildableWords({ hostname, why, address }: HqUnbuildable): string {
  switch (why) {
    case "foreign_build": {
      // Without its scheme and any sign-in it carries, which is never shown.
      const from = address?.replace(/^[a-z+]+:\/\//iu, "").replace(/^.*@/u, "");
      return `Mate can't build ${hostname} from ${from || "its address"}. The setup files need one of this project's repositories there.`;
    }
    case "no_setup":
      return `The setup files don't say which build setup ${hostname} uses.`;
    case "no_code":
      return `The setup files don't say where the code of ${hostname} is.`;
    default:
      return `Mate can't build ${hostname} from what the setup files say.`;
  }
}

/** Which change holds a Stage's Update, what it still adds, and the step that lets the Update go. */
export function halfMergedWords(change: number, needs: ReadonlyArray<string> = []): string {
  return needs.length === 0
    ? `Change #${String(change)} is only partly merged. Merge the rest, then update.`
    : `Change #${String(change)} is merged in its code, its setup part isn't: it adds ${listWords(needs)}. Merge it, then update.`;
}

/** Which open change keeps a repository from its deletion, and through which other one. */
const joinedRepositoryWords = (repo: string, stays: string, change: number): string =>
  `${repo} can't be deleted yet: change #${String(change)} is open in it and in ${stays}, which stays. Merge or close the change first.`;

function refusalWords(refusal: Said): string | undefined {
  const { reason } = refusal;
  if (reason === "change_half_merged" && refusal.change !== undefined)
    return halfMergedWords(refusal.change, refusal.needs);
  if (
    reason === "in_use:open_change" &&
    refusal.change !== undefined &&
    refusal.repo !== undefined &&
    refusal.stays !== undefined
  )
    return joinedRepositoryWords(refusal.repo, refusal.stays, refusal.change);
  if (refusal.code === CREATION_UNRESOLVED)
    return creationUnresolvedWords(
      refusal.tag,
      refusal.services?.filter((service) => typeof service === "string"),
    );
  const unbuildable = refusal.services?.filter((service) => typeof service !== "string") ?? [];
  if (reason === "service_not_buildable" && unbuildable.length > 0)
    return unbuildable.map(notBuildableWords).join(" ");
  if (refusal.code === "release_tag_not_found")
    return "This release has no tag in that repository.";
  // A token to replace or delete (a take-over's, an environment's renewal's) that is none of
  // Mate's now; whether it still exists in Zerops is not known.
  if (refusal.code === "token_not_found") return "Mate no longer uses this token.";
  if (refusal.code === "conflict" && reason === "services_changed")
    return SERVICE_ASK_WORDS.changed;
  if (refusal.code === "conflict" && reason === "services_being_created")
    return SERVICE_ASK_WORDS.alreadyCreating;
  if (refusal.code === "conflict" && isPushTagRefusal(reason)) return PUSH_TAG_WORDS[reason];
  if (refusal.zerops !== undefined)
    return zeropsRefusedWords(reason ?? refusal.code, refusal.zerops.words);
  if (refusal.code === "remote_refused") {
    // An open reason this build does not know has no words of its own: hqRefusalWords says it generally.
    const remote =
      refusal.remote ?? (reason === undefined ? undefined : { reason: decodeRemoteReason(reason) });
    if (remote === undefined) return undefined;
    // What only a send to GitHub is refused with reads in the send's own words.
    return typeof remote.reason === "string" ? remoteRefusalWords(remote) : sendWords(reason);
  }
  if (refusal.code === "conflict" && reason === "changed") return sendWords(reason);
  if (isGitRequestRefusal(reason)) return GIT_REQUEST_WORDS[reason];
  if (
    refusal.gitSetup &&
    (refusal.code === "conflict" || refusal.code === "forbidden") &&
    isGitEnvironmentRefusal(reason)
  )
    return GIT_ENVIRONMENT_WORDS[reason];
  if (refusal.code === ZEROPS_REFUSED && reason !== undefined && isZeropsRefusal(reason)) {
    return ZEROPS_REFUSAL_WORDS[reason];
  }
  if (reason !== undefined) {
    if (isPermissionReason(reason)) return PERMISSION_WORDS[reason];
    if (isHandOverReason(reason)) return HAND_OVER_WORDS[reason];
    if (isMergeRefusal(reason)) return MERGE_WORDS[reason];
    if (reason === "release_running") {
      if (refusal.tag) return releaseOnItsWay(refusal.tag);
    }
    if (isReleaseRefusal(reason)) return RELEASE_WORDS[reason];
    // A release refusal HQ says as its code and what to do ("release_plan_changed; review the release again").
    const lead = reason.split(";", 1)[0] ?? reason;
    if (lead !== reason && isReleaseRefusal(lead)) return RELEASE_WORDS[lead];
    if (isGateReason(reason)) return RELEASE_GATE_WORDS[reason];
    const words = STRUCTURE_WORDS[reason];
    if (words !== undefined) return words;
    if (isAutomationRefusal(reason)) return AUTOMATION_WORDS[reason];
  }
  const act = reason ?? refusal.code;
  return Object.hasOwn(CHANGE_ACT_WORDS, act) ? CHANGE_ACT_WORDS[act] : undefined;
}

/** What HQ's refusal says to the person: its words, else what failed, never as a bare code. */
export function hqRefusalWords(refusal: Parameters<typeof knownRefusalWords>[0]): string {
  const words = knownRefusalWords(refusal);
  if (words !== undefined) return words;
  if (refusal.code === "remote_refused") return REMOTE_REFUSED_UNWORDED;
  if (refusal.gitSetup)
    return "Mate could not complete Git setup. Review the settings and try again.";
  return refusal.unworded ?? HQ_REFUSED_UNWORDED;
}

/**
 * Why HQ did not send a change to GitHub (`POST …/changes/:number/github-sends`, or the send's
 * end in the application's detail), where a send says it otherwise than a connection would: what
 * happened, and what the person can do. HQ names each as the refusal's reason or, at a send's end,
 * as its code.
 */
const GITHUB_SEND_WORDS: Readonly<Record<string, string>> = {
  branch_taken:
    "That branch on GitHub holds work this change didn't put there, so nothing was sent. Choose another branch name and send again.",
  protected_ref:
    "That branch is the GitHub repository's main branch, which a send never writes. Choose another branch name and send again.",
  unrelated:
    "That GitHub repository shares no history with this code, so nothing was sent. Choose the repository this code came from.",
  github_refused:
    "GitHub refused it: a rule of that repository, or a permission Mate's GitHub app lacks there. Check the repository's settings on GitHub, then send again.",
  already_connected:
    "This code is connected to that GitHub repository already, so nothing was sent: accepting the change opens its pull request there.",
  changed: "The change moved on just then, so nothing was sent. Send it again as it stands now.",
  bad_branch:
    "GitHub doesn't take that branch name. Use letters, digits, dashes, dots and slashes, then send again.",
  bad_name: "That isn't a GitHub repository's name. Choose one from the list.",
  archived:
    "That repository is archived on GitHub, so nothing can be pushed there. Unarchive it on GitHub, or choose another repository.",
  app_ambiguous:
    "More than one of the organization's GitHub apps reaches that repository. Choose it again under one account, then send again.",
  github_unavailable: "GitHub didn't answer just now, so nothing was sent. Try again in a moment.",
  repository_changed:
    "That GitHub repository isn't the one picked any more: it was renamed or replaced. Choose it again, then send.",
  superseded: "This code repository was deleted from Mate meanwhile, so nothing was sent.",
  not_finished:
    "GitHub kept failing, so Mate stopped trying and nothing was finished. Try again in a while.",
  change_not_found: "This change doesn't touch that code repository any more, so nothing was sent.",
  not_structure_writer: "Only an Owner or Admin can send code to GitHub.",
};

const sendWords = (key: string | undefined): string | undefined =>
  key !== undefined && Object.hasOwn(GITHUB_SEND_WORDS, key) ? GITHUB_SEND_WORDS[key] : undefined;

/** HQ's refusal of a send to GitHub in the person's words: a send's own, else as HQ's refusals read. */
export function githubSendRefusalWords(refusal: {
  readonly code: string;
  readonly reason?: string | undefined;
}): string {
  return (
    sendWords(refusal.reason) ??
    sendWords(refusal.code) ??
    hqRefusalWords({ code: refusal.code, reason: refusal.reason })
  );
}

/**
 * Why HQ did not link a chat account (`POST /api/chat-links`), where its words are this route's own:
 * a code it holds no open link of in the organization, or one cut short. Every other refusal is said
 * as `hqRefusalWords` says it.
 */
export function chatLinkRefusalWords(refusal: {
  readonly code: string;
  readonly reason: string | undefined;
}): string | undefined {
  if (refusal.reason === CHAT_LINK_NOT_FOUND)
    return "This link has been used, has expired, or is for another organization. Ask Mate for a new link, or switch to the link's organization and open the link again.";
  if (refusal.code === "invalid")
    return "This link is incomplete. Open the whole link Mate sent you.";
  return undefined;
}

/**
 * The link service's own sentence on what it does not take (`invalid/artifact_refused`), as the
 * page's link says it; without one, the reason's own words.
 */
export const artifactRefusedWords = (words: string | undefined): string => {
  const said = words?.trim() ?? "";
  return said === "" ? "The link can't hold this page." : `The link can't hold this page: ${said}`;
};

/**
 * Why HQ took no page to a public link, or did not change one (`mate-hq spec/artifacts.md`), where its
 * words are a link's own: a reason another route sends too (`too_many`, `title`, `too_large`) says
 * the link's bound here. Every other refusal is said as `hqRefusalWords` says it.
 */
export function artifactRefusalWords(refusal: {
  readonly code: string;
  readonly reason: string | undefined;
}): string | undefined {
  switch (refusal.reason ?? refusal.code) {
    case "too_many":
      return `A project keeps at most ${String(ARTIFACTS_PER_APP)} public links. Turn one off first.`;
    case "title":
      return `A link's title has at most ${String(ARTIFACT_TITLE_MAX)} characters.`;
    case "too_large":
      return "A link holds at most 20 MB. This page is larger.";
    default:
      return undefined;
  }
}

/** A Mate is already being made here: its own setup is the one to follow. */
const ALREADY_SET_UP = "A Mate is already being set up here. Open it instead of starting another.";

/** A Create's own words (`POST /api/births`), by HQ's reason or, where it names none, its code. */
const BIRTH_WORDS = new Map<string, string>([
  ["invalid", "This Create can't be used as it was sent. Reload this page and try again."],
  [
    "intent_length",
    "Too many people are chosen for one Create. Choose fewer here and add the rest once the project stands.",
  ],
  ["persona", "This persona can't be used. Pick another one."],
  ["token_required", SIGN_IN_RAN_OUT],
  ["zerops_person_required", SIGN_IN_RAN_OUT],
  ["not_birth_maker", "Only the person who started this Create can continue it."],
  ["birth_ended", "This Create has already ended. Start a new one."],
  ["birth_id_taken", ALREADY_SET_UP],
  ["birth_exists", ALREADY_SET_UP],
  ["chief_already_registered", CHIEF_ALREADY_REGISTERED],
  [
    "operation_in_flight",
    "Something else is still running on this project. Try again once it ends.",
  ],
  ["repo_unavailable", REPO_UNREAD],
  ["unavailable", "No answer. Try again."],
]);

/**
 * Why HQ made no birth (`POST /api/births`), where its words are this route's own. Every other
 * refusal is said as `hqRefusalWords` says it.
 */
export const birthRefusalWords = (refusal: {
  readonly code: string;
  readonly reason: string | undefined;
}): string | undefined =>
  // Zerops' own no says Zerops' reason: some of those are spelled as HQ's codes are.
  refusal.code === ZEROPS_REFUSED ? undefined : BIRTH_WORDS.get(refusal.reason ?? refusal.code);

/** How many of the people an application names are said by name before "and N more". */
const MERGERS_NAMED = 3;

/** Who merges wherever an application limits it, whoever else it names. */
const OWNER_AND_ADMINS = "the organization's Owner and Admins";

/**
 * What an application's limit on who merges holds: a merge, or — by the same people — a release or
 * a roll back.
 */
export type LimitedVerb = "merge" | "release" | "roll back";

/**
 * Who merges where an application limits it (`not_app_merger`), as the held press says it: the
 * people it names, as the member list calls them, and the organization's Owner and Admins. The
 * first three by name, the rest counted; somebody the list does not name is counted too. The same
 * people release, and a held release says so (`verb`).
 */
export function mergeLimitWords(
  people: ReadonlyArray<string>,
  nameOf: (userId: string) => string | undefined,
  verb: LimitedVerb = "merge",
): string {
  if (people.length === 0) return `Only ${OWNER_AND_ADMINS} ${verb} here.`;
  const named = people.flatMap((userId) => nameOf(userId) ?? []).slice(0, MERGERS_NAMED);
  const more = people.length - named.length;
  if (named.length === 0)
    return `Only ${String(more)} ${oneOrMany(more, "person", "people")} and ${OWNER_AND_ADMINS} ${verb} here.`;
  const rest = more === 0 ? "" : ` and ${String(more)} more,`;
  return `Only ${named.join(", ")}${rest} and ${OWNER_AND_ADMINS} ${verb} here.`;
}

/** Who changes who merges, as the setting says it to anyone else. */
export const MERGERS_WRITERS = "Owners and Admins change this.";

/** Another choice stands than the one the person began to edit, so theirs was not saved. */
const MERGERS_CHANGED =
  "Who can merge changed while you were choosing, so nothing was saved. This is the choice now.";

/**
 * HQ's refusal of who merges (`PUT /api/apps/:appId/mergers`) in words: a list it does not take,
 * a person who is no Owner or Admin, a named person Zerops no longer lists as an active member, an
 * application gone. `undefined`: HQ's own words stand.
 */
export function mergersRefusalWords(refusal: {
  readonly code: string;
  readonly reason: string | undefined;
}): string | undefined {
  const { code, reason } = refusal;
  if (code === "invalid")
    return `This list wasn't saved. Pick at most ${String(HQ_MERGERS_MAX)} people.`;
  if (reason === "changed_since_seen") return MERGERS_CHANGED;
  // Beside `conflict` it is a person named, never the one asking (`forbidden`).
  if (code === "conflict" && reason === "not_active_member")
    return "Someone you picked is no longer an active member of this organization. Uncheck them and try again.";
  if (reason === "not_structure_writer") return MERGERS_WRITERS;
  if (code === "app_not_found" || reason === "app_not_found") return "This project is gone.";
  return undefined;
}

/**
 * HQ's refusal of the statement (`PUT /api/apps/:appId/outside-production`) in words: an address
 * it does not take (`invalid`, `address`), a person who is no Owner or Admin (`forbidden`,
 * `not_structure_writer`), an application gone, or one that holds a production of its own
 * (`conflict`, `production_attached`). `undefined`: HQ's own words stand.
 */
export function outsideProductionRefusalWords(refusal: {
  readonly code: string;
  readonly reason: string | undefined;
}): string | undefined {
  const { code, reason } = refusal;
  if (code === "invalid" && reason === "address")
    return "This address wasn't saved. Give one that starts with https:// or http://.";
  switch (reason ?? code) {
    case "not_structure_writer":
      return MERGERS_WRITERS;
    case "app_not_found":
      return "This project is gone.";
    case "production_attached":
      return "This project already has a production in Mate. Remove it first to say production is deployed elsewhere.";
    default:
      return undefined;
  }
}

/**
 * What a control says beside a verb not offered (`hqOffer`): the refusal the person's Zerops roles
 * decide, or that it is not decided yet. Nothing for an offered one.
 */
export function hqOfferWords(state: Exclude<HqOfferState, { readonly kind: "allowed" }>): string;
export function hqOfferWords(state: HqOfferState): string | undefined;
export function hqOfferWords(state: HqOfferState): string | undefined {
  switch (state.kind) {
    case "allowed":
      return undefined;
    case "refused":
      return state.line ?? hqRefusalWords({ code: "forbidden", reason: state.reason });
    case "unknown":
      return "There is no answer yet.";
    case "unreadable":
      return `Couldn't read ${state.source}.`;
  }
}

/**
 * `hqOfferWords` for a verb the application's merge limit holds — a merge, a release, a
 * production's deploy asked again: who merges or releases there, by name (`mergeLimitWords`), in
 * place of the bare refusal.
 */
export function hqMergeOfferWords(
  state: HqOfferState,
  mergers: { readonly people: ReadonlyArray<string> } | null | undefined,
  nameOf: (userId: string) => string | undefined,
  verb: LimitedVerb = "merge",
): string | undefined {
  return state.kind === "refused" && state.reason === "not_app_merger"
    ? mergeLimitWords(mergers?.people ?? [], nameOf, verb)
    : hqOfferWords(state);
}
