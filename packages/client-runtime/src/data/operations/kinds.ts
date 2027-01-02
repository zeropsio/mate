import { HQ_GIT_TARGET_KINDS } from "./hqGitTargets.ts";
import { issueGitCredential, revokeGitCredential } from "./hqGitCredentials.ts";
import { HQ_AUTOMATION_KINDS } from "./hqAutomation.ts";
import { takeChatLink } from "./hqChatLink.ts";
import { connectAssistant, removeAssistant, setAssistantsAllowed } from "./hqAssistants.ts";
import { claimMate } from "./hqClaimMate.ts";
import { takeOverToken } from "./hqTakeOver.ts";
import { HQ_TASK_SOURCE_KINDS } from "./hqTaskSources.ts";
import { WORKSPACE_MUTATION_KINDS } from "./mateWorkspace.ts";
import { mateWriteFile } from "./mateWriteFile.ts";
import { mateDesignWrite } from "./mateDesignWrite.ts";
import { mateAction } from "./mateActions.ts";
import { mateUpdate } from "./mateUpdate.ts";
import { mateSendTurn } from "./mateSendTurn.ts";
import { MATE_ENGINE_KINDS } from "./mateEngine.ts";
/**
 * The operation kinds this account submits. A new kind is one module beside these and one line
 * here.
 *
 * @module data/operations/kinds
 */
import type { OperationIntent } from "../model.ts";
import { cancelBuild } from "./cancelBuild.ts";
import { HQ_CHIEF_KINDS } from "./hqChief.ts";
import { HQ_VAULT_RESTARTS_KINDS } from "./hqVaultRestarts.ts";
import { authorizeObserve } from "./hqObserveAuthorization.ts";
import { askReadAccess, closeReadAccess } from "./hqReadAccess.ts";
import { askRelease, declineReleaseAsks, takeBackReleaseAsk } from "./hqReleaseRequest.ts";
import { deleteAccessChange, startAccessChanges } from "./hqAccess.ts";
import { HQ_WRITE_KINDS } from "./hqWrites.ts";
import { PERSONA_TEMPLATE_KINDS } from "./hqPersonaTemplates.ts";
import { answerKeptGit } from "./hqAppWrites.ts";
import {
  connectGitRemoteViaApp,
  createGitRemoteViaApp,
  deleteRepository,
  checkGithubRepository,
  followGithubRepository,
  stopFollowingGithubRepository,
} from "./hqGithubRemote.ts";
import { sendChangeToGithub } from "./hqGithubSend.ts";
import { setRepoCap } from "./hqRepoStorage.ts";
import { setMergers } from "./hqMergers.ts";
import { HQ_MODE_WRITE_KINDS } from "./hqModes.ts";
import { setTierTags } from "./hqTierTags.ts";
import { writeArtifact } from "./hqArtifacts.ts";
import { setFollow } from "./hqFollow.ts";
import { setOutsideProduction } from "./hqOutsideProduction.ts";
import { FLOW_WRITE_KINDS } from "./flowWrites.ts";
import type { RegisteredOperationKind } from "./kind.ts";
import { mateRestart } from "./mateRestart.ts";
import { serviceRestart } from "./serviceRestart.ts";
import { startProject } from "./startProject.ts";
import { deleteService } from "./deleteService.ts";
import { vaultWrite } from "./vaultWrite.ts";
import { ADDRESS_WRITE_KINDS } from "./addressWrites.ts";

/** The registry, checked once at startup: each kind once. Its kinds keep their names' types. */
function defineOperationKinds<const Kinds extends ReadonlyArray<RegisteredOperationKind>>(
  kinds: Kinds,
): Kinds {
  const seen = new Set<string>();
  for (const { kind } of kinds) {
    if (seen.has(kind)) throw new Error(`The data layer registers operation kind ${kind} twice.`);
    seen.add(kind);
  }
  return kinds;
}

export const OPERATION_KINDS = defineOperationKinds([
  ...HQ_GIT_TARGET_KINDS,
  issueGitCredential,
  revokeGitCredential,
  ...HQ_AUTOMATION_KINDS,
  takeOverToken,
  takeChatLink,
  connectAssistant,
  removeAssistant,
  setAssistantsAllowed,
  claimMate,
  ...HQ_TASK_SOURCE_KINDS,
  ...WORKSPACE_MUTATION_KINDS,
  mateWriteFile,
  mateDesignWrite,
  mateSendTurn,
  ...MATE_ENGINE_KINDS,
  mateAction,
  mateRestart,
  mateUpdate,
  cancelBuild,
  deleteService,
  startProject,
  ...HQ_WRITE_KINDS,
  ...PERSONA_TEMPLATE_KINDS,
  ...HQ_CHIEF_KINDS,
  ...HQ_VAULT_RESTARTS_KINDS,
  authorizeObserve,
  askReadAccess,
  closeReadAccess,
  askRelease,
  takeBackReleaseAsk,
  declineReleaseAsks,
  startAccessChanges,
  deleteAccessChange,
  answerKeptGit,
  connectGitRemoteViaApp,
  createGitRemoteViaApp,
  followGithubRepository,
  checkGithubRepository,
  stopFollowingGithubRepository,
  deleteRepository,
  sendChangeToGithub,
  setRepoCap,
  setMergers,
  ...HQ_MODE_WRITE_KINDS,
  setTierTags,
  writeArtifact,
  setFollow,
  setOutsideProduction,
  vaultWrite,
  serviceRestart,
  ...FLOW_WRITE_KINDS,
  ...ADDRESS_WRITE_KINDS,
]);

/** The kind an intent belongs to, in a registry: the account's, or a test's own. */
export function operationKind(
  kinds: ReadonlyArray<RegisteredOperationKind>,
  intent: OperationIntent,
): RegisteredOperationKind {
  const kind = kinds.find((candidate) => candidate.kind === intent.kind);
  if (kind === undefined) throw new Error(`No operation kind ${intent.kind} is registered.`);
  return kind;
}

/** Whether an intent's lost answer is asked for by sending the same request again. */
export function replays(kind: RegisteredOperationKind, intent: OperationIntent): boolean {
  const { replayByRequestId } = kind;
  return typeof replayByRequestId === "function"
    ? (replayByRequestId as (intent: OperationIntent) => boolean)(intent)
    : replayByRequestId === true;
}
