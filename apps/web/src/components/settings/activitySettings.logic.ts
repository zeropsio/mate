/**
 * Activity in a person's words, by day: the same thing done to many Mates at one time is one entry
 * that holds them.
 */
import type { ActivityPageRead, MembersRead } from "@t3tools/client-runtime/data";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { HqActivityActor, HqActivityEntry } from "@t3tools/shared/hqActivity";
import { FOLLOW_VALUE_WORDS } from "@t3tools/shared/hqFollow";
import { listWords } from "@t3tools/shared/listWords";
import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";

import { stageRuleChoiceWords } from "~/zerops/stage.logic";

import { APPROVAL_CHOICES } from "./taskApproval";
import { PRESET_WORDS } from "./teamMember.logic";
import { ROLE_CODE_WORDS } from "./teamSettings.logic";

export interface ActivityNames {
  readonly peopleStatus?: MembersRead["status"];
  /** A person's name by their Zerops user id. */
  readonly person: (userId: string) => string | undefined;
  /** The name HQ gives a Mate, by its project id. */
  readonly mate: (projectId: string) => string | undefined;
  /** A person's picture by their Zerops user id; `null` where they have none. */
  readonly picture: (userId: string) => string | null | undefined;
  /** The face HQ gives a Mate, by its project id. */
  readonly mateLook: (
    projectId: string,
  ) => { readonly tint: MateTintId; readonly shape: MateShapeId } | undefined;
  /** A project's Zerops name by its id. */
  readonly project: (projectId: string) => string | undefined;
  /** An application's name by its id in HQ. */
  readonly application: (appId: string) => string | undefined;
  /** Membership in HQ's current, complete placement answer, when it has one. */
  readonly listedByHq: ((projectId: string) => boolean) | null;
}

/**
 * What Activity's address says: `?show=everything` is what Mates, GitHub, HQ and operators did too,
 * anything else what people did. The key is always answered: the router lays this over the raw
 * query, so a value left out here would reach the page as it was typed.
 */
export function activitySearch(raw: Record<string, unknown>): {
  readonly show?: "everything" | undefined;
} {
  return { show: raw.show === "everything" ? raw.show : undefined };
}

export interface ActivityPage {
  readonly before: string | null;
  readonly read: ActivityPageRead;
}

type ActivityReference =
  | { readonly kind: "named"; readonly name: string }
  | { readonly kind: "removed" }
  | { readonly kind: "unknown"; readonly target: "Mate" | "project" };

/** Who did it, as its face: a person, a Mate, or one of the hands that are no one's. */
export type ActivityFace =
  | { readonly kind: "person"; readonly name: string; readonly picture: string | null }
  | {
      readonly kind: "mate";
      readonly look: { readonly tint: MateTintId; readonly shape: MateShapeId } | null;
    }
  | { readonly kind: "github" | "automatic" | "somebody" | "operator" | "token" };

export interface ActivityLine {
  readonly key: string;
  readonly at: string;
  readonly face: ActivityFace;
  readonly who: string;
  readonly what: string;
  /** What it was done to. */
  readonly subject: ActivityReference | null;
  /** How it ended, when not as asked: `null` for an act that took effect. */
  readonly outcome: string | null;
}

const READS: Readonly<Record<string, string>> = {
  "chief.projects": "the organization's projects",
  "chief.services": "the services",
  "chief.members": "the organization's members",
};

/** What an operator's Mate command did, by the kind HQ records as its label (never the command). */
const COMMAND_KINDS: Readonly<Record<string, (mate: string) => string>> = {
  restart: (mate) => `restarted ${mate}`,
  update: (mate) => `updated ${mate}`,
  diagnostics: (mate) => `ran diagnostics on ${mate}`,
};

/** What an operator said a diagnostic session was for, by the words HQ records as its label. */
const SESSION_READS: Readonly<Record<string, string>> = {
  conversations: "conversations",
  directory: "folders",
  files: "files",
  journal: "the service log",
  state: "the Mate's state",
};

/** How long something went on. */
function lengthSaid(at: string, endedAt: string): string {
  const minutes = Math.round((Date.parse(endedAt) - Date.parse(at)) / 60_000);
  if (!(minutes >= 1)) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  if (minutes >= 2 * 24 * 60) return `${Math.round(minutes / (24 * 60))} days`;
  const rest = minutes % 60;
  return rest === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${rest} min`;
}

export function sessionReads(label: string | null) {
  const reads = (label ?? "")
    .split(",")
    .flatMap((word) => (SESSION_READS[word] === undefined ? [] : [SESSION_READS[word]]));
  return reads.length === 0 ? null : `to read ${listWords(reads)}`;
}

/** A diagnostic session's length and what the operator said it was for (HQ does not check it), as its line's note. */
function sessionNote(entry: {
  readonly at: string;
  readonly endedAt?: string | null;
  readonly subjectLabel: string | null;
  readonly why?: string | null;
}): string | null {
  const length =
    entry.endedAt === undefined || entry.endedAt === null
      ? null
      : lengthSaid(entry.at, entry.endedAt);
  const toRead = sessionReads(entry.subjectLabel);
  const session = [length, toRead].filter((part) => part !== null).join(", ");
  return [session, entry.why].filter(Boolean).join(": ") || null;
}

/** Which way somebody came into a Mate's computer. */
export const WAYS: Readonly<Record<string, string>> = {
  ssh: "over SSH",
  zerops: "from Zerops",
  code: "in VS Code",
};

/** How long it went on: while its end is not told, at least until it was last seen. */
function lastedSaid({ at, endedAt, seenAt }: HqActivityEntry): string | null {
  if (endedAt !== null) return `for ${lengthSaid(at, endedAt)}`;
  return seenAt && Date.parse(seenAt) - Date.parse(at) >= 30_000
    ? `for at least ${lengthSaid(at, seenAt)}`
    : null;
}

export const sentence = (words: string): string =>
  `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** A visit's way and length; what no name stands for is said. */
function visitSaid(entry: HqActivityEntry): string | null {
  const way = entry.way ? (WAYS[entry.way] ?? "by a way we can't name") : null;
  const visit = [way, lastedSaid(entry)].filter(Boolean).join(" ");
  return [visit && `${sentence(visit)}.`, whoSaid(entry)].filter(Boolean).join(" ") || null;
}

const whoSaid = ({ unknownWho }: HqActivityEntry): string | null =>
  unknownWho ? "We don't know who." : null;

/** How many times a service tried to get in, and that it did not. */
function triesSaid({ at, seenAt, times }: HqActivityEntry): string {
  const tries =
    (times ?? 1) < 2 ? null : `${times} times${seenAt ? ` in ${lengthSaid(at, seenAt)}` : ""}.`;
  return [tries, "It did not get in."].filter(Boolean).join(" ");
}

export const OUTCOMES: Readonly<Record<HqActivityEntry["outcome"], string | null>> = {
  ok: null,
  refused: "Refused",
  failed: "Failed",
  unknown: "No result: it may have run",
  cancelled: "Cancelled",
  needs_review: "Waits for a review",
};

/** What a people's act says until it ends: it runs, or its end never reached HQ. */
const NO_RESULT_YET = "No result yet";

/** What people do with Mates, projects, repositories and each other, in words. */
interface PeopleAct {
  readonly what: string;
  /** What the act's own words leave out: the names of a rename, the project of an access. */
  readonly line?: string | null | undefined;
}

/** What a person approved in a Mate's proposal, by the kind HQ records as its label. */
const APPROVED: Readonly<Record<string, string>> = {
  "service.start": "starting a service",
  "service.stop": "stopping a service",
  "service.restart": "restarting a service",
  "domain.add": "a new domain",
  "env.set": "a new variable",
  "mcp.add": "an MCP server",
  "access.set": "a change of access",
  "mate.message": "a message to a Mate",
  "chief.message": "a message to the Chief",
};

/** The role or the level an access gives, by what HQ records of it. */
const GIVEN: Readonly<Record<string, string>> = {
  ...ROLE_CODE_WORDS,
  developer: PRESET_WORDS.developer.label,
  guest: PRESET_WORDS.guest.label,
  work: "Can work on it",
  look: ROLE_CODE_WORDS.READ_ONLY,
  withdraw: ROLE_CODE_WORDS.NO_ACCESS,
};

function addressPlace(entry: HqActivityEntry, names: ActivityNames): string {
  return entry.subjectId === null
    ? "a project"
    : activityReferenceLabel(projectReference(names, entry.subjectId, "project"));
}

const PEOPLE_ACTS: Readonly<
  Record<string, (entry: HqActivityEntry, names: ActivityNames) => PeopleAct>
> = {
  mate_created: (entry, names) => ({ what: `added ${mateSaid(entry, names)}` }),
  mate_renamed: (entry) => ({ what: "renamed a Mate", line: changeSaid(entry) }),
  mate_stopped: (entry, names) => ({ what: `stopped ${mateSaid(entry, names)}` }),
  mate_started: (entry, names) => ({ what: `started ${mateSaid(entry, names)}` }),
  mate_restarted: (entry, names) => ({ what: `restarted ${mateSaid(entry, names)}` }),
  mate_container_deleted: (entry, names) => ({
    what: `deleted ${mateSaid(entry, names)}'s computer`,
  }),
  mate_handed_over: (entry, names) => {
    const to = aboutSaid(entry, names);
    return { what: `handed ${mateSaid(entry, names)} over${to === null ? "" : ` to ${to}`}` };
  },
  mate_claimed: (entry, names) => ({ what: `became ${mateSaid(entry, names)}'s owner` }),
  mate_deleted: (entry, names) => ({ what: `deleted ${mateSaid(entry, names)}` }),
  application_created: (entry) => ({ what: `created ${projectSaid(entry)}` }),
  application_renamed: (entry) => ({ what: "renamed a project", line: changeSaid(entry) }),
  application_parts_deleted: (entry) => ({ what: `deleted parts of ${projectSaid(entry)}` }),
  application_deleted: (entry) => ({ what: `deleted ${projectSaid(entry)}` }),
  project_moved: (entry, names) => ({
    what: `moved ${
      (entry.subjectId === null ? undefined : names.mate(entry.subjectId)) ??
      entry.subjectLabel ??
      "a project"
    }`,
    line: movedSaid(entry),
  }),
  environment_created: (entry) => ({ what: `added ${placeSaid(entry)}` }),
  environment_removed: (entry) => ({ what: `removed ${placeSaid(entry)}` }),
  put_live: (entry) => ({ what: `put ${entry.subjectLabel ?? "a project"} live` }),
  deploy_key_set: (entry) => ({ what: `set the deploy key of ${placeSaid(entry)}` }),
  services_restarted: (entry, names) => ({
    what: `restarted the services of ${
      (entry.subjectId === null ? undefined : names.mate(entry.subjectId)) ?? placeSaid(entry)
    }`,
  }),
  repository_connected: (entry) => ({
    what: "connected a repository",
    line: [entry.repo, entry.subjectLabel].filter(Boolean).join(": "),
  }),
  repository_followed: (entry) => ({
    what: "followed a repository",
    line: [entry.repo, entry.subjectLabel].filter(Boolean).join(": "),
  }),
  person_invited: (entry, names) => ({
    what: `invited ${aboutSaid(entry, names) ?? "a person"}`,
    line: givenSaid(entry),
  }),
  person_removed: (entry, names) => ({
    what: `removed ${aboutSaid(entry, names) ?? "a person"}`,
    line: entry.subjectLabel,
  }),
  access_changed: (entry, names) => {
    const whose = aboutSaid(entry, names);
    return {
      what: whose === null ? "changed a person's access" : `changed ${whose}'s access`,
      line: givenSaid(entry),
    };
  },
  address_opened: (entry, names) => ({
    what: `opened ${entry.subjectLabel ?? "a service"}'s Zerops address in ${addressPlace(entry, names)}`,
  }),
  address_closed: (entry, names) => ({
    what: `closed ${entry.subjectLabel ?? "a service"}'s Zerops address in ${addressPlace(entry, names)}`,
  }),
  domain_added: (entry, names) => ({
    what: `added ${entry.now ?? "a domain"} in ${addressPlace(entry, names)}`,
  }),
  domain_removed: (entry, names) => ({
    what: `removed ${entry.was ?? "a domain"} from ${addressPlace(entry, names)}`,
  }),
  proposal_approved: (entry, names) => ({
    what:
      entry.subjectLabel === "domain.add" && entry.now
        ? `approved adding ${entry.now} in ${addressPlace(entry, names)}`
        : `approved ${(entry.subjectLabel !== null && APPROVED[entry.subjectLabel]) || "a proposal"}`,
  }),
  released: (entry, names) => ({
    what: entry.now
      ? `rolled back to ${entry.now}${entry.subjectLabel === null ? "" : ` as ${entry.subjectLabel}`}`
      : `released ${entry.subjectLabel ?? "a version"}`,
    line: applicationSaid(entry, names),
  }),
  deploy_repeated: (entry, names) => ({
    what: `ran the deploy of ${entry.now ?? entry.repo ?? "a service"} again in ${placeSaid(entry)}`,
    line: applicationSaid(entry, names),
  }),
  service_added: (entry, names) => ({
    what: `added ${entry.now ?? "a service"} to ${placeSaid(entry)}`,
    line: applicationSaid(entry, names),
  }),
  stage_updated: (entry, names) => ({
    what: `updated ${placeSaid(entry)}`,
    line: applicationSaid(entry, names),
  }),
  merge_limited: (entry) => ({ what: `chose who may merge in ${projectSaid(entry)}` }),
  merge_limit_lifted: (entry) => ({
    what: `removed the limit on who may merge in ${projectSaid(entry)}`,
  }),
  ai_key_set: (entry) => ({ what: "saved an AI provider's key", line: providerSaid(entry) }),
  ai_key_removed: (entry) => ({ what: "removed an AI provider's key", line: providerSaid(entry) }),
  voice_key_set: () => ({ what: "set the organization's voice key" }),
  voice_key_removed: () => ({ what: "removed the organization's voice key" }),
  assistant_connected: (entry) => ({ what: "connected an app", line: entry.subjectLabel }),
  assistant_removed: (entry) => ({ what: "removed a connected app", line: entry.subjectLabel }),
  assistants_allowed: () => ({ what: "let members connect apps" }),
  assistants_off: () => ({ what: "turned off connected apps" }),
  github_connected: (entry) => ({ what: "connected a GitHub App", line: entry.subjectLabel }),
  github_suspended: (entry) => ({ what: "suspended a GitHub App", line: entry.subjectLabel }),
  github_resumed: (entry) => ({ what: "resumed a GitHub App", line: entry.subjectLabel }),
  github_removed: (entry) => ({ what: "removed a GitHub App", line: entry.subjectLabel }),
  slack_connected: (entry) => ({ what: "connected Slack", line: entry.subjectLabel }),
  slack_disconnected: (entry) => ({ what: "disconnected Slack", line: entry.subjectLabel }),
  slack_channel_set: (entry, names) => ({
    what: "chose a Slack channel",
    line: channelSaid(entry, names),
  }),
  slack_channel_removed: (entry, names) => ({
    what: "removed a Slack channel",
    line: channelSaid(entry, names),
  }),
  discord_connected: () => ({ what: "connected Discord" }),
  discord_disconnected: () => ({ what: "disconnected Discord" }),
  discord_channel_set: (entry, names) => ({
    what: "chose a Discord channel",
    line: channelSaid(entry, names),
  }),
  discord_channel_removed: (entry, names) => ({
    what: "removed a Discord channel",
    line: channelSaid(entry, names),
  }),
  task_minutes_set: (entry) => ({
    what: "changed how long one task may run",
    line: fromTo(entry, (minutes) => `${minutes} min`, "No limit"),
  }),
  task_cost_set: (entry) => ({
    what: "changed what one task may cost",
    line: fromTo(entry, (dollars) => `$${dollars}`, "No limit"),
  }),
  monthly_budget_set: (entry) => ({
    what: "changed the automated Mates' monthly budget",
    line: fromTo(entry, (dollars) => `$${dollars}`, "No budget"),
  }),
  automated_model_set: (entry) => ({
    what: "changed the automated Mates' model",
    line: fromTo(entry, (model) => model.slice(model.lastIndexOf("/") + 1), "The default"),
  }),
  issue_intake_set: (entry, names) => ({
    what: "chose which GitHub issues become tasks",
    line: sourceSaid(entry, names, entry.subjectLabel),
  }),
  issue_intake_removed: (entry, names) => ({
    what: "stopped GitHub issues from becoming tasks",
    line: sourceSaid(entry, names, entry.subjectLabel),
  }),
  schedule_added: (entry, names) => ({
    what: "added a schedule",
    line: sourceSaid(entry, names, entry.subjectLabel),
  }),
  schedule_adopted: (entry, names) => ({
    what: "took over a schedule",
    line: sourceSaid(entry, names, entry.subjectLabel),
  }),
  schedule_removed: (entry, names) => ({
    what: "removed a schedule",
    line: sourceSaid(entry, names, entry.subjectLabel),
  }),
  webhook_added: (entry, names) => ({
    what: "added a webhook",
    line: sourceSaid(entry, names, entry.subjectLabel),
  }),
  webhook_removed: (entry, names) => ({
    what: "removed a webhook",
    line: sourceSaid(entry, names, entry.subjectLabel),
  }),
  mate_asks_set: (entry, names) => ({
    what: `chose who can ask ${mateSaid(entry, names)}`,
    line: entry.now ? ASKS[entry.now] : null,
  }),
  chief_set: (entry, names) => ({ what: `made ${mateSaid(entry, names)} their Chief` }),
  after_accept_set: (entry, names) => ({
    what: `changed After Accept for ${levelSaid(entry, names)}`,
    line: fromTo(entry, followSaid, "Not set here"),
  }),
  after_merge_set: (entry, names) => ({
    what: `changed After Merge for ${levelSaid(entry, names)}`,
    line: fromTo(entry, followSaid, "Not set here"),
  }),
  stage_rule_set: (entry) => ({
    what: `changed when ${placeSaid(entry)} updates`,
    line: fromTo(entry, stageRuleSaid, "As the project"),
  }),
  stage_source_set: (entry) => ({
    what: `changed the branch ${placeSaid(entry)} builds from`,
    line: fromTo(entry, (branch) => branch, "main"),
  }),
  branch_deletion_on: (entry) => ({
    what: `let Drop also delete the GitHub branch in ${projectSaid(entry)}`,
  }),
  branch_deletion_off: (entry) => ({
    what: `made Drop keep the GitHub branch in ${projectSaid(entry)}`,
  }),
  outside_production_set: (entry) => ({
    what: `said ${projectSaid(entry)} runs in production outside Zerops`,
    line: entry.was || entry.now ? fromTo(entry, (address) => address, "No address") : null,
  }),
  outside_production_removed: (entry) => ({
    what: `took back that ${projectSaid(entry)} runs in production outside Zerops`,
    line: entry.was,
  }),
  repository_unfollowed: (entry) => ({
    what: "stopped following a repository",
    line: [entry.repo, entry.subjectLabel].filter(Boolean).join(": "),
  }),
  repository_deleted: (entry, names) => ({
    what: "deleted a repository",
    line: sourceSaid(entry, names, entry.repo),
  }),
  access_token_deleted: (entry, names) => {
    const whose = aboutSaid(entry, names);
    return {
      what: whose === null ? "deleted an access token" : `deleted ${whose}'s access token`,
      line: entry.subjectLabel,
    };
  },
  vault_changed: (entry, names) => ({
    what: "changed values in the Vault",
    line:
      entry.subjectId === null
        ? null
        : activityReferenceLabel(projectReference(names, entry.subjectId, "project")),
  }),
  automatic_updates_on: () => ({ what: "turned automatic updates on" }),
  automatic_updates_off: () => ({ what: "turned automatic updates off" }),
  mate_entered: (entry, names) => ({
    what: `came into ${mateSaid(entry, names)}'s computer`,
    line: visitSaid(entry),
  }),
  mate_knocked: (entry, names) => ({
    what: `tried to get into ${mateSaid(entry, names)}'s computer`,
    line: triesSaid(entry),
  }),
  mate_unwatched: (entry, names) => ({
    what:
      entry.now === "changes"
        ? `Changes made to ${mateSaid(entry, names)} at Zerops weren't seen`
        : `Nobody watched who came into ${mateSaid(entry, names)}'s computer`,
    line: sentence(lastedSaid(entry) ?? ""),
  }),
  mate_variables_changed: (entry, names) => ({
    what:
      entry.now === "project"
        ? `changed the variables of ${mateSaid(entry, names)}'s project at Zerops`
        : `changed ${mateSaid(entry, names)}'s variables at Zerops`,
    line: whoSaid(entry),
  }),
  mate_deployed: (entry, names) => ({
    what: `deployed to ${mateSaid(entry, names)}'s computer at Zerops`,
    line: whoSaid(entry),
  }),
  operator_entry: (entry, names) => ({
    what: `came into ${mateSaid(entry, names)}'s computer`,
    line: sessionNote(entry),
  }),
};

/** The project an act was done in; `null` where HQ names none, or it is gone. */
const applicationSaid = ({ appId }: HqActivityEntry, names: ActivityNames): string | null =>
  (appId === null ? undefined : names.application(appId)) ?? null;

/** What an access was given to, and as what. */
const givenSaid = ({ subjectLabel, now }: HqActivityEntry): string | null =>
  [subjectLabel, now ? GIVEN[now] : undefined].filter(Boolean).join(": ") || null;

const providerSaid = ({ subjectLabel }: HqActivityEntry): string | null =>
  OPENCODE_KEY_PROVIDERS.find(({ id }) => id === subjectLabel)?.name ?? subjectLabel;

/** A project's chat channel, and whose tasks from it wait for approval where that changed. */
const channelSaid = (entry: HqActivityEntry, names: ActivityNames): string | null =>
  sourceSaid(
    entry,
    names,
    entry.subjectLabel === null ? null : `#${entry.subjectLabel.replace(/^#/, "")}`,
  );

/** What a project's tasks come from, in its project, and which of them wait for approval where that changed. */
function sourceSaid(
  entry: HqActivityEntry,
  names: ActivityNames,
  source: string | null,
): string | null {
  const where = [applicationSaid(entry, names), source].filter(Boolean).join(": ");
  const approval = APPROVAL_CHOICES.find(({ value }) => value === entry.now)?.label;
  return [where, approval].filter(Boolean).join(" · ") || null;
}

/** What a rename or a switch changed, from and to; the thing's own name where HQ keeps no such pair. */
const changeSaid = ({ was, now, subjectLabel }: HqActivityEntry): string | null =>
  was && now ? `${was} → ${now}` : subjectLabel;

/** What a setting was and what it is, each in its own words, `none` where it held no value. */
function fromTo(
  { was, now }: HqActivityEntry,
  words: (value: string) => string,
  none: string,
): string {
  return `${was ? words(was) : none} → ${now ? words(now) : none}`;
}

/** Who can ask a Mate, by what HQ records of it. */
const ASKS: Readonly<Record<string, string>> = {
  people: "People with access",
  owner: "Only its owner's Mates",
};

const followSaid = (value: string): string =>
  (FOLLOW_VALUE_WORDS as Readonly<Record<string, string>>)[value] ?? value;

const stageRuleSaid = (value: string): string =>
  value === "every-push" || value === "manual"
    ? stageRuleChoiceWords(value, "", "").title
    : followSaid(value);

/** The level a follow setting was changed at: a Mate, a project or the organization. */
function levelSaid(entry: HqActivityEntry, names: ActivityNames): string {
  if (entry.subjectId !== null) return mateSaid(entry, names);
  return entry.appId === null ? "the organization" : projectSaid(entry);
}

/** The projects a move went between; `null` where HQ names neither. */
function movedSaid({ was, now }: HqActivityEntry): string | null {
  if (was && now) return `${was} → ${now}`;
  return now ? `into ${now}` : was ? `out of ${was}` : null;
}

/** The Mate an act was done to: its name now, or its name then where it is gone. */
function mateSaid(entry: HqActivityEntry, names: ActivityNames): string {
  const now = entry.subjectId === null ? undefined : names.mate(entry.subjectId);
  return now ?? entry.subjectLabel ?? "a Mate";
}

function personSaid(names: ActivityNames, id: string, fallback: string): string {
  return names.person(id) ?? (names.peopleStatus === "loading" ? "…" : fallback);
}

/** The person an act was done to; `null` where HQ names nobody. */
function aboutSaid(entry: HqActivityEntry, names: ActivityNames): string | null {
  const id = entry.aboutUserId ?? null;
  return id === null ? null : personSaid(names, id, "a person");
}

const projectSaid = ({ subjectLabel }: HqActivityEntry): string =>
  subjectLabel === null ? "a project" : `the project ${subjectLabel}`;

const placeSaid = ({ subjectLabel }: HqActivityEntry): string => subjectLabel ?? "an environment";

function projectReference(
  names: ActivityNames,
  projectId: string,
  target: "Mate" | "project",
): ActivityReference {
  const name =
    names.mate(projectId) ?? (target === "project" ? names.project(projectId) : undefined);
  if (name !== undefined) return { kind: "named", name };
  if (names.listedByHq?.(projectId) === false) return { kind: "removed" };
  return { kind: "unknown", target };
}

export function activityReferenceLabel(reference: ActivityReference): string {
  switch (reference.kind) {
    case "named":
      return reference.name;
    case "removed":
      return "a removed project";
    case "unknown":
      return `a ${reference.target}`;
  }
}

/** Who did it: what nobody can be named for says that somebody, or which service, it was. */
function doerSaid(entry: HqActivityEntry, names: ActivityNames): string {
  if (entry.action === "mate_knocked")
    return entry.fromService
      ? `The service ${entry.fromService}`
      : `Something in ${mateSaid(entry, names)}'s project`;
  return entry.unknownWho ? "Somebody" : activityWho(entry.actor, names);
}

export function activityWho(actor: HqActivityActor, names: ActivityNames): string {
  switch (actor.kind) {
    case "person":
      return personSaid(names, actor.userId, "A person");
    case "mate": {
      const mate = activityReferenceLabel(projectReference(names, actor.mateProjectId, "Mate"));
      return actor.forUserId === null
        ? mate
        : `${mate} for ${personSaid(names, actor.forUserId, "a person")}`;
    }
    case "github":
      return "GitHub";
    case "core":
      return "Automatic";
    case "operator":
      return "A Zerops operator";
    case "token":
      return "An access token";
  }
}

/** What happened by itself: nobody did it, so it is said of what it happened to. */
const HAPPENED: Readonly<Record<string, (change: string) => string>> = {
  opened: (change) => `${change} was opened`,
  merged: (change) => `${change} was merged`,
  closed: (change) => `${change} was closed`,
  git_password_revoked: () => "A Git password was revoked",
  project_key_revoked: () => "A project's key stopped working",
};

export const bareAction = (action: string) => action.replaceAll("_", " ");

function activityWhat(entry: HqActivityEntry, names: ActivityNames): string {
  const happened = entry.actor.kind === "core" ? HAPPENED[entry.action] : undefined;
  if (happened !== undefined)
    return happened(entry.number === null ? "A change" : `Change #${entry.number}`);
  const change = entry.number === null ? "a change" : `change #${entry.number}`;
  switch (entry.action) {
    case "opened":
      return `opened ${change}`;
    case "merged":
      return `merged ${change}`;
    case "closed":
      return `closed ${change}`;
    case "handed":
      return `handed ${change} to a Mate`;
    case "git_password_issued":
      return "made a Git password";
    case "git_password_revoked":
      return "revoked a Git password";
    case "project_key_revoked":
      return "revoked a project's key";
    case "value_revealed":
      return "showed a hidden value";
    case "escalated_read": {
      const read = (entry.subjectLabel !== null && READS[entry.subjectLabel]) || "the organization";
      return `read ${read} with a person's rights`;
    }
    case "mate_command_run": {
      const mate =
        entry.subjectId === null
          ? "a Mate"
          : activityReferenceLabel(projectReference(names, entry.subjectId, "Mate"));
      const kind = entry.subjectLabel === null ? undefined : COMMAND_KINDS[entry.subjectLabel];
      return kind === undefined ? `ran a command on ${mate}` : kind(mate);
    }
    case "diagnostic_session": {
      const mate =
        entry.subjectId === null
          ? "a Mate"
          : activityReferenceLabel(projectReference(names, entry.subjectId, "Mate"));
      return `held a diagnostic session on ${mate}`;
    }
    // HQ follows GitHub's default branch: its switch moves what Mate calls main, told once here
    // (`zeropsio/mate-hq:spec/git.md`), with both branches.
    case "main_branch_switched":
      return "switched the default branch Mate's main follows";
    case "main_rewound":
      return "moved the default branch back to an earlier commit";
    default:
      return bareAction(entry.action);
  }
}

function activitySubject(entry: HqActivityEntry, names: ActivityNames): ActivityLine["subject"] {
  switch (entry.action) {
    case "opened":
    case "merged":
    case "closed":
    case "handed": {
      const where = entry.repo ?? "";
      const title = entry.subjectLabel ?? "";
      const text = [where, title].filter((part) => part.length > 0).join(": ");
      return text.length > 0 ? { kind: "named", name: text } : null;
    }
    case "mate_command_run":
      return entry.why ? { kind: "named", name: entry.why } : null;
    case "main_rewound":
    case "main_branch_switched": {
      const text = [entry.repo, changeSaid(entry)].filter(Boolean).join(": ");
      return text.length > 0 ? { kind: "named", name: text } : null;
    }
    case "diagnostic_session": {
      const note = sessionNote(entry);
      return note === null ? null : { kind: "named", name: note };
    }
    case "escalated_read":
    case "project_key_revoked":
    case "value_revealed":
      return entry.subjectId === null ? null : projectReference(names, entry.subjectId, "project");
    default:
      return entry.subjectLabel === null ? null : { kind: "named", name: entry.subjectLabel };
  }
}

export function activityFace(actor: HqActivityActor, names: ActivityNames): ActivityFace {
  switch (actor.kind) {
    case "person":
      return {
        kind: "person",
        name: activityWho(actor, names),
        picture: names.picture(actor.userId) ?? null,
      };
    case "mate":
      return { kind: "mate", look: names.mateLook(actor.mateProjectId) ?? null };
    case "github":
      return { kind: "github" };
    case "core":
      return { kind: "automatic" };
    case "operator":
      return { kind: "operator" };
    case "token":
      return { kind: "token" };
  }
}

function activityLine(entry: HqActivityEntry, names: ActivityNames): ActivityLine {
  const act = PEOPLE_ACTS[entry.action]?.(entry, names);
  return {
    key: entry.id,
    at: entry.at,
    face:
      entry.unknownWho || entry.action === "mate_knocked"
        ? { kind: "somebody" }
        : activityFace(entry.actor, names),
    who: doerSaid(entry, names),
    what: act?.what ?? activityWhat(entry, names),
    subject:
      act === undefined
        ? activitySubject(entry, names)
        : act.line
          ? { kind: "named", name: act.line }
          : null,
    outcome:
      act !== undefined && entry.outcome === "unknown" ? NO_RESULT_YET : OUTCOMES[entry.outcome],
  };
}

/** Acts someone does to a Mate: many at one time are that one's one entry. */
const DONE_TO_MATES = new Set(["mate_command_run", "diagnostic_session"]);
/** How close together the acts of one entry are: one minute from the newest. */
const ONE_TIME_MS = 60_000;

/** What makes acts one entry when many come together: the act, how it ended, its kind of command,
 * what it was for and its doer; `null` for an act that stands alone. */
function manyKey(entry: HqActivityEntry): string | null {
  if (!DONE_TO_MATES.has(entry.action)) return null;
  return [
    entry.action,
    entry.outcome,
    entry.subjectLabel ?? "",
    entry.why ?? "",
    JSON.stringify(entry.actor),
  ].join("|");
}

/** What one doer did to many Mates at once: "restarted 9 Mates". */
function manyWhat(entry: HqActivityEntry, mates: string): string {
  if (entry.action === "diagnostic_session") return `held diagnostic sessions on ${mates}`;
  const kind = entry.subjectLabel === null ? undefined : COMMAND_KINDS[entry.subjectLabel];
  return kind === undefined ? `ran a command on ${mates}` : kind(mates);
}

/** One doer's act on many Mates at one time: one entry that opens to each. */
export interface ActivityMany {
  readonly kind: "many";
  readonly key: string;
  readonly at: string;
  readonly face: ActivityFace;
  readonly who: string;
  readonly what: string;
  readonly outcome: string | null;
  readonly lines: ReadonlyArray<ActivityLine>;
}

export type ActivityItem = { readonly kind: "one"; readonly line: ActivityLine } | ActivityMany;

/** One day's entries, newest first; `at` is its newest entry's moment, which names the day. */
export interface ActivityDay {
  readonly key: string;
  readonly at: string;
  readonly items: ReadonlyArray<ActivityItem>;
}

/** What stands after the entries: the way to older ones, or the state of the page being read. */
export type ActivityTail =
  | { readonly kind: "end" }
  | { readonly kind: "older"; readonly next: string }
  | { readonly kind: "reading"; readonly first: boolean }
  | { readonly kind: "withheld" }
  | {
      readonly kind: "failed";
      readonly words: string;
      readonly before: string | null;
      readonly first: boolean;
    };

export interface ActivityDays {
  readonly days: ReadonlyArray<ActivityDay>;
  /** A page's last read failed: what is shown is what HQ said before. */
  readonly stale: boolean;
  readonly tail: ActivityTail;
}

/** The pages read so far as one feed by day, one doer's act on many Mates at one time as one entry. */
export function activityFeed(
  pages: ReadonlyArray<ActivityPage>,
  names: ActivityNames,
): ActivityDays {
  // One page refused is the role gone: what the earlier pages said is no longer theirs to read.
  if (pages.some(({ read }) => read.state === "withheld"))
    return { days: [], stale: false, tail: { kind: "withheld" } };
  // The pages read before the first one that is not: what the feed shows.
  const index = pages.findIndex(({ read }) => read.state !== "known");
  const shown = (index === -1 ? pages : pages.slice(0, index)).flatMap(({ read }) =>
    read.state === "known" ? [read] : [],
  );
  const entries = shown.flatMap(({ page }) => page.entries);
  const items: ActivityItem[] = [];
  for (let at = 0; at < entries.length;) {
    const first = entries[at]!;
    const key = manyKey(first);
    let end = at + 1;
    if (key !== null)
      while (
        end < entries.length &&
        manyKey(entries[end]!) === key &&
        Date.parse(first.at) - Date.parse(entries[end]!.at) <= ONE_TIME_MS &&
        new Date(first.at).toDateString() === new Date(entries[end]!.at).toDateString()
      )
        end += 1;
    const run = entries.slice(at, end);
    const mates = new Set(run.map(({ subjectId, id }) => subjectId ?? id)).size;
    const lines = run.map((entry) => activityLine(entry, names));
    if (mates < 2) items.push(...lines.map((line) => ({ kind: "one" as const, line })));
    else {
      const head = lines[0]!;
      items.push({
        kind: "many",
        key: head.key,
        at: head.at,
        face: head.face,
        who: head.who,
        what: manyWhat(first, `${String(mates)} Mates`),
        outcome: head.outcome,
        lines,
      });
    }
    at = end;
  }

  const days = activityDays(items, (item) => (item.kind === "one" ? item.line.at : item.at));

  const open = index === -1 ? undefined : pages[index];
  const next = shown.at(-1)?.page.next ?? null;
  const tail: ActivityTail =
    open === undefined
      ? next === null
        ? { kind: "end" }
        : { kind: "older", next }
      : open.read.state === "failed"
        ? { kind: "failed", words: open.read.words, before: open.before, first: index === 0 }
        : { kind: "reading", first: index === 0 };
  return {
    days,
    stale: shown.some(({ stale }) => stale),
    tail,
  };
}

export function activityDays<T>(items: readonly T[], atOf: (item: T) => string) {
  const days: Array<{ key: string; at: string; items: T[] }> = [];
  for (const item of items) {
    const at = atOf(item);
    const key = new Date(at).toDateString();
    const day = days.at(-1);
    if (day?.key === key) day.items.push(item);
    else days.push({ key, at, items: [item] });
  }

  return days;
}
