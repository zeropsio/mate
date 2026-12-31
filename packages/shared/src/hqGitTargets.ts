/** Person-facing Git intents and safe, attributable HQ receipts. Candidate tokens are not intents. */
import * as Schema from "effect/Schema";
import { HqEnvironmentId } from "@t3tools/contracts";
import { openLiterals, type UnknownWord } from "./openLiterals.ts";
import {
  AddGitEnvironmentRequest,
  PreviewGitEnvironmentRequest,
  HqGitAdoption,
  HqRemoteProbe,
  RepoName,
  HqRemoteUrl,
  type HqRepoRemote,
} from "./hqChanges.ts";
import { HqGitBranch } from "./hqEnvironment.ts";
import { HqDeliveryAnswer } from "./hqDeploys.ts";
import { HqGitReleasePreflight } from "./hqRelease.ts";

/**
 * Refusal reasons are shared with the copy owner so adding one requires a next step. The reason is
 * open (mate-hq spec/conventions.md): one this client does not know reads as unknown and is said in
 * general words, never failing the refusal that carries it.
 */
export const HqRemoteRefusalReason = openLiterals([
  "remote_taken",
  "no_key",
  "no_remote",
  "not_repo",
  "not_structure_writer",
  "held",
  "credential_invalid",
  "disconnect_required",
  "followed_elsewhere",
  "address_review",
  "repository_changed",
  "changed",
  "in_use",
  "bad_address",
  "bad_repo",
  "bad_branch",
  "key_unavailable",
  "app_not_installed",
  "app_unavailable",
  "needs_owner_seal",
  "object_too_large",
  "app_ambiguous",
  "name_taken",
  "bad_name",
  "creation_not_granted",
  "creation_refused",
  "personal_app",
  "archived",
  "repository_without_id",
  "unrelated_history",
  "ref_missing",
  "origin_unreadable",
  "superseded",
  "not_app_developer",
  "origin_needs_admin",
]);
export type HqRemoteRefusalReason = typeof HqRemoteRefusalReason.Type;
type KnownRemoteRefusalReason = Exclude<HqRemoteRefusalReason, UnknownWord>;
export const HqGitEnvironmentRefusalReason = Schema.Literals([
  "forbidden",
  "app_not_found",
  "environment_not_found",
  "production_taken",
  "branch_taken",
  "environment_name_taken",
  "environment_name_missing",
  "environment_name_long",
  "environment_name_invalid",
  "review_stale",
  "no_repositories",
  "history_loss_confirmation_required",
]);
export type HqGitEnvironmentRefusalReason = typeof HqGitEnvironmentRefusalReason.Type;
/** Open as the remote's (mate-hq spec/conventions.md); HQ's message says the remedy. */
export const HqGitProbeRefusalReason = openLiterals([
  "token_invalid",
  "rate_limited",
  "sso",
  "archived",
  "push_not_granted",
  "not_visible",
  "could_not_verify",
  "classic_scope",
  "pull_requests_only",
  "unreachable",
]);
export type HqGitProbeRefusalReason = typeof HqGitProbeRefusalReason.Type;
export const HqGitRequestRefusalReason = Schema.Literal("request_changed");
export type HqGitRequestRefusalReason = typeof HqGitRequestRefusalReason.Type;
export const HqRemoteRefusal = Schema.Struct({
  code: Schema.Literal("remote_refused"),
  reason: HqRemoteRefusalReason,
  repository: Schema.optionalKey(Schema.String),
  applicationName: Schema.optionalKey(Schema.String),
  url: Schema.optionalKey(Schema.String),
  environments: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type HqRemoteRefusal = typeof HqRemoteRefusal.Type;

/** A remote refusal whose reason this client has no words for. */
export const REMOTE_REFUSED_UNWORDED =
  "Mate could not change this repository connection. Review its settings and try again.";

const REMOTE_WORDS: Record<KnownRemoteRefusalReason, string> = {
  remote_taken:
    "This repository is already connected to another project. Disconnect it under Repositories on that project's page, or use another repository.",
  no_key:
    "This token can't be saved yet. Ask whoever runs Mate for your organization to set its encryption key, then try again.",
  no_remote: "This repository has no connection. Connect it before continuing.",
  not_repo:
    "This repository is no longer in the application. Choose a repository from its current list.",
  not_structure_writer:
    "Your role cannot change repository connections. Ask an organization owner or admin to do this.",
  held: "This organization is on hold, so none of its saved tokens can be used. Whoever runs Mate for it lifts the hold.",
  credential_invalid:
    "The saved token was refused. Replace it with a token that can write to this repository.",
  disconnect_required:
    "Another repository is connected here. Remove its Git environments and disconnect it before connecting this one.",
  followed_elsewhere:
    "This repository's code came from another GitHub repository. Stop reading from that one on its page in Mate, then pick this one.",
  address_review:
    "The repository address changed. Review and confirm its new address before continuing.",
  repository_changed:
    "This address now points to a different repository. Check the address or disconnect the old repository before connecting another.",
  changed:
    "The connection changed while Mate checked it. Review the current connection and try again.",
  in_use: "Git environments still use this connection. Remove them before disconnecting it.",
  bad_address:
    "This repository address is not supported. Enter its HTTPS address without credentials or query parameters.",
  bad_repo: "This repository name is not valid. Choose a code repository with a valid name.",
  bad_branch: "This branch name is not valid. Enter a valid Git branch name.",
  key_unavailable: "The saved token can't be opened. Replace it with a new token.",
  app_not_installed:
    "No GitHub app in this organization is installed on this repository. Add the repository to an app's account on GitHub, then try again.",
  app_unavailable:
    "GitHub didn't let the GitHub app act on this repository just now. Check the app's installation on GitHub, then try again.",
  needs_owner_seal:
    "This GitHub app needs an Owner or Admin to remake it before Mate uses it. They do it in Settings › Automation.",
  object_too_large:
    "A file in this repository's history is larger than 100 MiB. Mate takes files up to 100 MiB, as GitHub does.",
  app_ambiguous:
    "More than one of the organization's GitHub apps reaches this repository. Pick the account to connect through, then try again.",
  name_taken: "That account already has a repository with this name. Pick another name.",
  bad_name: "GitHub doesn't accept that name. Use letters, digits, dots, dashes and underscores.",
  creation_not_granted:
    "That account hasn't let Mate create repositories yet. Create it on GitHub instead.",
  creation_refused: "GitHub refused to create the repository. Try again, or create it on GitHub.",
  personal_app:
    "Only the person who set this GitHub app up can add it on GitHub: it belongs to their own GitHub account. Ask them to add it, or have an Owner or Admin set up an app on your organization's GitHub account in Settings › Automation.",
  archived:
    "This repository is archived on GitHub, so Mate can't push there. Unarchive it on GitHub, then connect it.",
  repository_without_id:
    "GitHub named this repository without its id, so Mate can't tell which repository it is. Try again in a moment.",
  unrelated_history:
    "This repository in Mate already holds code that shares no history with the one asked for, so Mate left it as it is. Ask your Mate to bring the asked code in as a Draft.",
  ref_missing:
    "The repository has no branch or tag by the name asked for. Ask your Mate to ask again with the right name.",
  origin_unreadable:
    "Mate couldn't read this repository. If it is private, your organization's GitHub app can't reach it yet: choose Keep the code on GitHub to give it access. Otherwise try again in a moment.",
  superseded: "Someone changed where this repository comes from since, so Mate kept their change.",
  not_app_developer:
    "You need more than Read access to one of this project's Zerops projects to bring code into it.",
  // Everybody who reads the question reads this, the Owner who answers it too.
  origin_needs_admin:
    "This repository is private, or not there, and Mate can't tell that the person who chose this may read it. It waits for an Owner or Admin, who finds it in Needs you and answers here.",
};

/** The same explanation reaches HTTP clients and internal Git consumers. */
export function remoteRefusalWords(
  refusal: Pick<HqRemoteRefusal, "reason" | "repository" | "applicationName" | "environments">,
): string {
  if (refusal.reason === "remote_taken" && refusal.applicationName) {
    return `${refusal.repository ?? "This repository"} is already connected to ${refusal.applicationName}. Disconnect it under Repositories on ${refusal.applicationName}'s page, or use another repository.`;
  }
  if (refusal.reason === "in_use" && refusal.environments?.length) {
    return `Git environments ${refusal.environments.join(", ")} still use this connection. Remove them before disconnecting it.`;
  }
  return typeof refusal.reason === "string"
    ? REMOTE_WORDS[refusal.reason]
    : REMOTE_REFUSED_UNWORDED;
}

const app = { orgId: Schema.String, appId: Schema.String };
const repo = { ...app, repo: RepoName };
const branch = { branch: Schema.optionalKey(HqGitBranch) };
/**
 * The connection its page showed, by its address and when HQ kept it, `null` for none: another one,
 * or a later one at the same address, is left as it stands.
 */
const seen = {
  seen: Schema.NullOr(HqRemoteUrl),
  seenKeptAt: Schema.optionalKey(Schema.NullOr(Schema.String)),
};
/** The connection a page showed, as a press on it says it. */
export type ShownRemote = Pick<HqRepoRemote, "url" | "keptAt">;
export const seenRemote = (shown: ShownRemote | null | undefined) => ({
  seen: shown?.url ?? null,
  seenKeptAt: shown?.keptAt ?? null,
});
export const HqGitTargetIntent = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("probe-git-remote"), ...repo, ...branch, url: HqRemoteUrl }),
  Schema.Struct({
    kind: Schema.Literal("connect-git-remote"),
    ...repo,
    ...branch,
    ...seen,
    url: HqRemoteUrl,
  }),
  Schema.Struct({ kind: Schema.Literal("replace-git-remote-token"), ...repo, ...branch, ...seen }),
  Schema.Struct({ kind: Schema.Literal("disconnect-git-remote"), ...repo, ...seen }),
  Schema.Struct({
    kind: Schema.Literal("update-git-remote-address"),
    ...repo,
    ...branch,
    ...seen,
    url: HqRemoteUrl,
  }),
  Schema.Struct({
    kind: Schema.Literal("preview-git-environment"),
    ...app,
    request: PreviewGitEnvironmentRequest,
  }),
  Schema.Struct({
    kind: Schema.Literal("add-git-environment"),
    ...app,
    request: AddGitEnvironmentRequest,
  }),
  Schema.Struct({
    kind: Schema.Literal("remove-git-environment"),
    ...app,
    environmentId: HqEnvironmentId,
    loseUnresolvedHistory: Schema.optionalKey(Schema.Literal(true)),
  }),
  Schema.Struct({
    kind: Schema.Literal("preflight-git-release"),
    ...app,
    /**
     * The release's tag: HQ answers each repository the application keeps on GitHub with that tag's
     * push and the workflows it may start there (`HqGitReleasePreflight.tag`).
     */
    tag: Schema.optionalKey(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(128))),
  }),
  Schema.Struct({ kind: Schema.Literal("run-git-again"), ...repo, environmentId: HqEnvironmentId }),
]);
export type HqGitTargetIntent = typeof HqGitTargetIntent.Type;
export const HqGitOperationResult = Schema.Union([
  HqRemoteProbe,
  Schema.Struct({ probe: HqRemoteProbe, delivery: Schema.optionalKey(HqDeliveryAnswer) }),
  Schema.Array(HqGitAdoption),
  Schema.Array(HqGitReleasePreflight),
  HqDeliveryAnswer,
]);
export type HqGitOperationResult = typeof HqGitOperationResult.Type;
export const HqGitOperationReceipt = Schema.Struct({
  requestId: Schema.String,
  operationId: Schema.String,
  executor: Schema.Literal("hq"),
  affected: Schema.Array(
    Schema.Struct({ family: Schema.Literal("hqAppDetail"), id: Schema.String }),
  ),
  handles: Schema.Array(Schema.String),
  acceptance: Schema.Struct({
    kind: Schema.Literal("accepted"),
    result: Schema.optionalKey(HqGitOperationResult),
  }),
  outcome: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("pending") }),
    Schema.Struct({ kind: Schema.Literal("succeeded"), evidence: Schema.String }),
  ]),
});
export type HqGitOperationReceipt = typeof HqGitOperationReceipt.Type;
