import {
  hqObserveCredentialFamily,
  hqObserveCredentialRequestFamily,
} from "./hqObserveCredential.ts";
import { hqReleaseReviewFamily } from "./hqReleaseReview.ts";
import { agentUsageFamily } from "./agentUsage.ts";
import { hqAutoUpdatePolicyFamily } from "./hqAutoUpdatePolicy.ts";
import { hqBellFamily } from "./hqBell.ts";
import { hqVoiceFamily } from "./hqVoice.ts";
import { hqMediaKeysFamily } from "./hqMediaKeys.ts";
import { hqMadeUsageFamily } from "./hqMadeUsage.ts";
import { hqAssistantsFamily } from "./hqAssistants.ts";
import { hqAssistantRequestFamily } from "./hqAssistantRequest.ts";
import { hqVoiceUsageFamily } from "./hqVoiceUsage.ts";
import { hqPersonaTemplatesFamily } from "./hqPersonaTemplates.ts";
import { mateShellFamily } from "./mateConversation.ts";
import { mateGitRemoteFamily } from "./mateGitRemote.ts";
import { mateFrameCheckFamily } from "./mateFrameCheck.ts";
import { matePageFramingFamily } from "./matePageFraming.ts";
import { matePageReadFamily } from "./matePageRead.ts";
import { mateMatePeersFamily } from "./mateMatePeers.ts";
import { mateWorkflowScriptFamily } from "./mateWorkflowScript.ts";
import { mateTraceDiagnosticsFamily } from "./mateTraceDiagnostics.ts";
import { mateProcessDiagnosticsFamily } from "./mateProcessDiagnostics.ts";
import { mateProcessResourceHistoryFamily } from "./mateProcessResourceHistory.ts";
import { mateResourceTelemetryHistoryFamily } from "./mateResourceTelemetryHistory.ts";
import { mateArchiveFamily } from "./mateArchive.ts";
import { mateVcsFamily } from "./mateVcs.ts";
import { hqGitCredentialsFamily, hqGitCredentialRequestFamily } from "./hqGitCredentials.ts";
import { hqAiKeyRequestFamily, hqAiKeysFamily, hqIntakeRevealFamily } from "./hqAutomation.ts";
import { hqNewBrowsersFamily } from "./hqNewBrowsers.ts";
import { hqOpenBrowsersFamily } from "./hqOpenBrowsers.ts";
import { hqBrowsersFamily } from "./hqBrowsers.ts";
import { hqBellDevicesFamily } from "./hqBellDevices.ts";
import { hqMutedOrganizationsFamily } from "./hqMutedOrganizations.ts";
import { hqOtherWaitsFamily } from "./hqOtherWaits.ts";
import { hqTierTagsFamily, hqTierTagsRequestFamily } from "./hqTierTags.ts";
import { hqAppArtifactsFamily, hqArtifactRequestsFamily } from "./hqArtifacts.ts";
import { hqFollowFamily, hqFollowRequestFamily } from "./hqFollow.ts";
import { hqMateEntriesFamily } from "./hqMateEntries.ts";
import { hqActivityFamily } from "./hqActivity.ts";
import { hqRollbackPlanFamily } from "./hqRollbackPlan.ts";
import { hqTakeOverFamily, hqTakeOverRequestFamily } from "./hqTakeOver.ts";
import { hqNewProjectAccessFamily } from "./hqNewProjectAccess.ts";
import { hqRepoGovernanceFamily } from "./hqRepoGovernance.ts";
import { hqReadAccessRequestsFamily } from "./hqReadAccess.ts";
import { hqAccessOffersFamily, hqGitStageAccessFamily } from "./hqSettingsAccess.ts";
import {
  hqAppDiscordFamily,
  hqAppSchedulesFamily,
  hqAppTasksFamily,
  hqAppNamedTasksFamily,
  hqAppSlackFamily,
  hqAppWebhooksFamily,
  hqDiscordFamily,
  hqSlackFamily,
  hqSlackManifestFamily,
  hqSlackChannelsFamily,
  hqTaskLimitsFamily,
  hqGithubFamily,
  hqGithubReachFamily,
  hqTaskSourceRequestFamily,
  hqWebhookRevealFamily,
} from "./hqTaskSources.ts";
import { mateAssetUrlFamily } from "./mateAssetUrl.ts";
import { mateReviewFamily } from "./mateReview.ts";
import { mateReviewFileFamily } from "./mateReviewFile.ts";
import { mateWorkspaceFileFamily } from "./mateWorkspaceFile.ts";
import { mateWorkspaceEntriesFamily } from "./mateWorkspaceEntries.ts";
import { mateWorkspacePathsFamily } from "./mateWorkspacePaths.ts";
import { mateWorkspaceContentsFamily } from "./mateWorkspaceContents.ts";
import { mateMcpServersFamily } from "./mateMcpServers.ts";
import { mateVcsRefsFamily } from "./mateVcsRefs.ts";
import { hqGitBrowseFamily } from "./hqGitBrowse.ts";
import { mateActionRequestFamily } from "./mateActionRequest.ts";
import { MATE_FEED_FAMILIES } from "./mateFeeds.ts";
import { mateUpdateAvailabilityFamily, mateUpdateRequestFamily } from "./mateUpdate.ts";
import { mateSetupFamily } from "./mateSetup.ts";
import { locationLatencyFamily } from "./locationLatency.ts";
import { githubVisibilityFamily } from "./githubVisibility.ts";
import { hqAccessOperationFamily } from "./hqAccessOperation.ts";
import { hqBirthDeletionFamily } from "./hqBirthDeletion.ts";
import { mateImageFamily } from "./mateImage.ts";
import { MATE_ENGINE_FAMILIES } from "./mateEngine.ts";
/**
 * The fact families this account holds. A new family is one module beside these and one line
 * here; the reducer, the store and the Zerops adapter loop over this list.
 *
 * @module data/families
 */
import { databaseFamily, databaseSessionFamily } from "./database.ts";
import { mateBrowserFrameFamily } from "./mateBrowserFrame.ts";
import { personComputersFamily } from "./personComputers.ts";
import { mateDesignFamily } from "./mateDesign.ts";
import { mateDesignWritingFamily } from "./mateDesignWriting.ts";
import { mateDesignMakingFamily } from "./mateDesignMaking.ts";
import { hqChangeMetadataFamily } from "./hqChangeMetadata.ts";
import { hqChangeCommitsFamily } from "./hqChangeCommits.ts";
import { hqLiveWorkFamily } from "./hqLiveWork.ts";
import type { Family, MemberState, ScopeKey } from "../model.ts";
import {
  hqAppFamily,
  hqBirthFamily,
  hqOrganizationFamily,
  hqStructureFamily,
  hqAppChangesFamily,
  hqAppReleasesFamily,
  hqAppWaitsFamily,
  hqOrgWaitsFamily,
  hqAppDeploysFamily,
  hqAppBoardFamily,
  hqAppDesignsFamily,
  hqStatusFamily,
  mateInventoryFamily,
  matePartsFamily,
  placementFamily,
} from "./hqNavigation.ts";
import { hqKeptGitFamily } from "./hqKeptGit.ts";
import { hqDiscussionFamily } from "./hqDiscussion.ts";
import { hqAppDetailFamily } from "./hqAppDetail.ts";
import { hqAppWorkFamily } from "./hqAppWork.ts";
import { hqAppDeliveriesFamily } from "./hqAppDeliveries.ts";
import { hqMateDetailFamily } from "./hqMateDetail.ts";
import { hqRepositoriesFamily } from "./hqRepositories.ts";
import { hqMateComputersFamily } from "./hqMateComputers.ts";
import { hqProtocolFamily } from "./hqProtocol.ts";
import { hqPictureFamily } from "./hqPicture.ts";
import { hqMateFamily } from "./hqMate.ts";
import { hqMateReportFamily } from "./hqMateReport.ts";
import { mateAttentionFamily } from "./mateAttention.ts";
import { organizationBalanceFamily } from "./organizationBalance.ts";
import { clientStatusFamily } from "./clientStatus.ts";
import { organizationMonthSpendFamily } from "./organizationMonthSpend.ts";
import { organizationAddonSpendFamily } from "./organizationAddonSpend.ts";
import { projectStatusFamily } from "./projectStatus.ts";
import { pipelineFamily } from "./pipeline.ts";
import { pipelineConfigFamily } from "./pipelineConfig.ts";
import { projectSpendFamily } from "./projectSpend.ts";
import { organizationCreditFamily } from "./organizationCredit.ts";
import { organizationLocationsFamily } from "./organizationLocations.ts";
import { organizationUserFamily } from "./organizationUser.ts";
import { clientUserFamily } from "./clientUser.ts";
import { organizationMembersFamily } from "./organizationMembers.ts";
import { memberProjectRolesFamily } from "./memberProjectRoles.ts";
import { mateLinkFamily } from "./mateLink.ts";
import { processFamily } from "./process.ts";
import { projectFamily } from "./project.ts";
import { versionFamily } from "./version.ts";
import { projectAddonsFamily } from "./projectAddons.ts";
import { publicPortRoutingFamily } from "./publicPortRouting.ts";
import { publicRoutingFamily } from "./publicRouting.ts";
import { serviceTypeLimitsFamily } from "./serviceTypeLimits.ts";
import { mateVariablesFamily } from "./mateVariables.ts";
import { projectVariablesFamily } from "./projectVariables.ts";
import { serviceVariableFamily } from "./serviceVariables.ts";
import { serviceFamily } from "./service.ts";
import { usageFamily } from "./usage.ts";
import { usageHistoryFamily } from "./usageHistory.ts";
import type { AnyFamilySpec, DetailListing } from "./spec.ts";

/** The registry, checked once at startup: a family, a scope name and an index name each once. */
function defineFamilies(families: ReadonlyArray<AnyFamilySpec>): ReadonlyArray<AnyFamilySpec> {
  const seen = new Set<string>();
  const once = (what: string) => {
    if (seen.has(what)) throw new Error(`The data layer registers ${what} twice.`);
    seen.add(what);
  };
  for (const spec of families) {
    if (spec.sampled !== undefined && (spec.zerops !== undefined || spec.scope.demand !== "detail"))
      throw new Error(`The sampled family ${spec.family} is read on demand, never registered.`);
    once(`family ${spec.family}`);
    once(`scope ${spec.scope.suffix}`);
    for (const listing of spec.details ?? []) once(`scope ${listing.suffix}`);
    for (const listing of spec.mateDetails ?? []) once(`scope ${listing.suffix}`);
    for (const index of spec.indexes ?? []) once(`index ${index.name}`);
  }
  return families;
}

/** The person's browsers: the whole list, the new ones and those open now. */
const BROWSER_FAMILIES = [hqBrowsersFamily, hqNewBrowsersFamily, hqOpenBrowsersFamily] as const;

/** What a Mate makes on HQ's media keys, and the keys themselves (mate-hq `spec/media.md`). */
const MEDIA_FAMILIES = [mateDesignMakingFamily, hqMediaKeysFamily, hqMadeUsageFamily] as const;

export const FAMILIES = defineFamilies([
  agentUsageFamily,
  mateShellFamily,
  ...MATE_ENGINE_FAMILIES,
  mateGitRemoteFamily,
  mateFrameCheckFamily,
  matePageFramingFamily,
  matePageReadFamily,
  mateMatePeersFamily,
  mateWorkflowScriptFamily,
  mateTraceDiagnosticsFamily,
  mateProcessDiagnosticsFamily,
  mateProcessResourceHistoryFamily,
  mateResourceTelemetryHistoryFamily,

  mateArchiveFamily,
  mateVcsFamily,
  hqObserveCredentialFamily,
  hqObserveCredentialRequestFamily,
  hqGitCredentialsFamily,
  hqGitCredentialRequestFamily,
  hqAiKeysFamily,
  hqAiKeyRequestFamily,
  hqTierTagsFamily,
  hqTierTagsRequestFamily,
  hqBellDevicesFamily,
  ...BROWSER_FAMILIES,
  hqVoiceUsageFamily,
  hqAssistantRequestFamily,
  hqMutedOrganizationsFamily,
  hqOtherWaitsFamily,
  hqAppArtifactsFamily,
  hqArtifactRequestsFamily,
  hqFollowFamily,
  hqFollowRequestFamily,
  hqActivityFamily,
  hqMateEntriesFamily,
  hqRollbackPlanFamily,
  hqTakeOverFamily,
  hqTakeOverRequestFamily,
  hqIntakeRevealFamily,
  hqReadAccessRequestsFamily,
  hqAccessOffersFamily,
  hqGitStageAccessFamily,
  hqNewProjectAccessFamily,
  hqRepoGovernanceFamily,
  hqSlackFamily,
  hqSlackManifestFamily,
  hqSlackChannelsFamily,
  hqDiscordFamily,
  hqTaskLimitsFamily,
  hqGithubFamily,
  hqGithubReachFamily,
  hqAppSlackFamily,
  hqAppDiscordFamily,
  hqAppWebhooksFamily,
  hqAppSchedulesFamily,
  hqAppTasksFamily,
  hqAppNamedTasksFamily,
  hqTaskSourceRequestFamily,
  hqWebhookRevealFamily,
  mateAssetUrlFamily,
  mateReviewFamily,
  mateReviewFileFamily,
  mateWorkspaceFileFamily,
  mateWorkspaceEntriesFamily,
  mateWorkspacePathsFamily,
  mateWorkspaceContentsFamily,
  mateMcpServersFamily,
  mateVcsRefsFamily,

  hqGitBrowseFamily,
  hqAutoUpdatePolicyFamily,
  hqPersonaTemplatesFamily,
  hqBellFamily,
  hqVoiceFamily,
  hqAssistantsFamily,
  mateSetupFamily,
  ...Object.values(MATE_FEED_FAMILIES),
  mateActionRequestFamily,
  hqAccessOperationFamily,
  hqBirthDeletionFamily,
  projectFamily,
  processFamily,
  versionFamily,
  hqOrganizationFamily,
  hqStatusFamily,
  hqAppFamily,
  hqStructureFamily,
  hqAppChangesFamily,
  hqAppReleasesFamily,
  hqAppWaitsFamily,
  hqOrgWaitsFamily,
  hqAppDeploysFamily,
  hqAppBoardFamily,
  hqAppDesignsFamily,
  placementFamily,
  mateInventoryFamily,
  matePartsFamily,
  hqBirthFamily,
  hqKeptGitFamily,
  hqMateFamily,
  hqMateReportFamily,
  serviceFamily,
  mateAttentionFamily,
  hqDiscussionFamily,
  usageFamily,
  usageHistoryFamily,
  organizationMembersFamily,
  memberProjectRolesFamily,
  organizationUserFamily,
  clientUserFamily,
  organizationLocationsFamily,
  organizationCreditFamily,
  organizationBalanceFamily,
  clientStatusFamily,
  organizationMonthSpendFamily,
  organizationAddonSpendFamily,
  projectStatusFamily,
  pipelineFamily,
  pipelineConfigFamily,
  projectSpendFamily,
  locationLatencyFamily,
  githubVisibilityFamily,
  serviceTypeLimitsFamily,
  publicRoutingFamily,
  publicPortRoutingFamily,
  projectAddonsFamily,
  hqAppDetailFamily,
  hqAppWorkFamily,
  hqAppDeliveriesFamily,
  hqMateDetailFamily,
  hqRepositoriesFamily,
  hqMateComputersFamily,
  mateVariablesFamily,
  mateLinkFamily,
  mateImageFamily,
  hqProtocolFamily,
  hqPictureFamily,
  hqChangeCommitsFamily,
  hqLiveWorkFamily,
  hqChangeMetadataFamily,
  hqReleaseReviewFamily,
  projectVariablesFamily,
  serviceVariableFamily,
  databaseFamily,
  databaseSessionFamily,
  mateBrowserFrameFamily,
  personComputersFamily,
  mateDesignFamily,
  mateDesignWritingFamily,
  mateUpdateAvailabilityFamily,
  mateUpdateRequestFamily,
  ...MEDIA_FAMILIES,
]);

const byFamily = new Map<string, AnyFamilySpec>(FAMILIES.map((spec) => [spec.family, spec]));
/** What a scope lists: its family, what leaving it means, and the detail listing it is, if one. */
interface ScopeListing {
  readonly spec: AnyFamilySpec;
  readonly leaving: MemberState;
  readonly detail: DetailListing | null;
}

const bySuffix = new Map<string, ScopeListing>(
  FAMILIES.flatMap((spec) => [
    [spec.scope.suffix, { spec, leaving: spec.scope.leaving, detail: null }] as const,
    ...(spec.details ?? []).map(
      (detail) => [detail.suffix, { spec, leaving: detail.leaving, detail }] as const,
    ),
    // Its adapter reads it into the link's own scopes: no Zerops read describes it.
    ...(spec.mateDetails ?? []).map(
      (listing) => [listing.suffix, { spec, leaving: listing.leaving, detail: null }] as const,
    ),
  ]),
);

export function familySpec(family: Family): AnyFamilySpec {
  const spec = byFamily.get(family);
  if (spec === undefined) throw new Error(`No family ${family} is registered.`);
  return spec;
}

/** What a scope lists. */
export function scopeListing(scope: ScopeKey): ScopeListing {
  const listing = bySuffix.get(scope.split(":")[2] ?? "");
  if (listing === undefined) throw new Error(`No family lists the scope ${scope}.`);
  return listing;
}

/**
 * Whether a scope's last release forgets what it observed: a detail family's own scope, unless
 * its family keeps it, or a sampled family's freshness answers a new demand from it.
 */
export function forgottenOnRelease(scope: ScopeKey): boolean {
  const listing = bySuffix.get(scope.split(":")[2] ?? "");
  if (listing?.detail !== null || listing.spec.scope.demand !== "detail") return false;
  const { spec } = listing;
  if (spec.scope.released === "forgotten") return true;
  return (
    spec.scope.released !== "kept" && (spec.sampled === undefined || spec.sampled.freshMs === 0)
  );
}

/**
 * How a stream is observed: a sampled family's scope is read, never pushed to — on a cadence, or
 * once where time never ages it; the rest realtime.
 */
export function streamMode(key: string): "realtime" | "sampled" | "once" {
  if (key.startsWith("mate:image/")) return "once";
  if (
    key.startsWith("mate:browser-") ||
    key.startsWith("mate:mac-") ||
    key.startsWith("mate:database-session-") ||
    key.startsWith("mate:engine-")
  )
    return "realtime";
  const declaredMode = bySuffix.get(key.split(":")[2] ?? "")?.spec.scope.mode;
  if (declaredMode !== undefined) return declaredMode;
  if (key.startsWith("mate:")) return "sampled";
  const sampled = bySuffix.get(key.split(":")[2] ?? "")?.spec.sampled;
  if (sampled === undefined) return "realtime";
  return sampled.freshMs === null ? "once" : "sampled";
}

/** Whether a scope is asked of Zerops by id, a plain read of one thing, never its search. */
export function readById(scope: ScopeKey): boolean {
  const { spec, detail } = scopeListing(scope);
  const listed =
    detail?.setOf === undefined ? detail : scopeListing(`zerops::${detail.setOf}:`).detail;
  return listed?.zerops.path !== undefined || spec.zeropsReads !== undefined;
}

/** The family whose members a scope lists. */
export const scopeSpec = (scope: ScopeKey): AnyFamilySpec => scopeListing(scope).spec;

/**
 * The family's own scope under the link a scope belongs to: where a member's `listed` is read,
 * whichever listing delivered its value. A detail listing's members are listed in their family's
 * own navigation scope.
 */
export function ownScopeOf(scope: ScopeKey): ScopeKey {
  const { spec, detail } = scopeListing(scope);
  if (detail === null) return scope;
  const [source, linkOwner] = scope.split(":");
  return `${source}:${linkOwner}:${spec.scope.suffix}` as ScopeKey;
}

/**
 * The scope whose whole read takes over what a read ahead (`DetailListing.ahead`) previewed: the
 * listing it names for the same owner (`DetailListing.aheadOf`), else its family's own scope;
 * `null` for a scope read otherwise.
 */
export function aheadTakerOf(scope: ScopeKey): ScopeKey | null {
  const { detail } = scopeListing(scope);
  if (detail?.ahead !== true) return null;
  if (detail.aheadOf === undefined) return ownScopeOf(scope);
  const [source, linkOwner, , ...owner] = scope.split(":");
  return `${source}:${linkOwner}:${detail.aheadOf}:${owner.join(":")}` as ScopeKey;
}

/**
 * Whether a set's listing (`DetailListing.setOf`) lists all another scope does: one owner's
 * listing of the same kind, or a smaller set, whose every owner the set names.
 */
export function listsAllOf(set: ScopeKey, scope: ScopeKey): boolean {
  const { detail } = scopeListing(set);
  if (detail?.setOf === undefined || set === scope) return false;
  const [source, linkOwner, , ...owners] = set.split(":");
  const [scopeSource, scopeLinkOwner, suffix, ...scopeOwners] = scope.split(":");
  if (scopeSource !== source || scopeLinkOwner !== linkOwner) return false;
  if (suffix !== detail.setOf && suffix !== detail.suffix) return false;
  const named = new Set(owners.join(":").split(","));
  return scopeOwners
    .join(":")
    .split(",")
    .every((owner) => named.has(owner));
}

/** The listings whose whole read takes over a read ahead: those named, the families' own, and sets of them. */
const AHEAD_TAKERS = new Set(
  [...bySuffix.values()].flatMap(({ spec, detail }) =>
    detail?.ahead === true ? [detail.aheadOf ?? spec.scope.suffix] : [],
  ),
);
for (const [suffix, { detail }] of bySuffix)
  if (detail?.setOf !== undefined && AHEAD_TAKERS.has(detail.setOf)) AHEAD_TAKERS.add(suffix);

/** Whether a scope's whole read may take over a read ahead (`aheadTakerOf`). */
export const takesOverAhead = (scope: ScopeKey): boolean =>
  AHEAD_TAKERS.has(scope.split(":")[2] ?? "");
