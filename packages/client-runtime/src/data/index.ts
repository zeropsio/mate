/**
 * The data layer's one door for the apps: the account's store, the organization's navigation, the
 * Zerops wire over today's transport, the session's own calls to the platform and to the issuers
 * of its kept sessions, and the projections components read.
 *
 * @module data
 */
export { observeAccount, type AccountObservation, type DesignRoomShown } from "./account.ts";
export {
  birthDeletionAcknowledgementId,
  birthDeletionOutcomes,
} from "./projections/birthDeletion.ts";
export { makeHqWire } from "./adapters/hqWire.ts";
export {
  hqAppMateWork,
  appMateDetailOwners,
  hqEnvironmentOffers,
  hqNavigation,
  hqNavigationAnswered,
  shownProjectName,
  type HqNavigationPeople,
  type HqNavigationRead,
} from "./projections/hqNavigation.ts";
export { peopleOfMembers } from "./projections/zeropsPeople.ts";
export {
  MENU_LOADING,
  menuMateKeys,
  menuMateVisibilities,
  menuPlacedProjectIds,
  menuTree,
  type MenuEnvironment,
  type MenuGroup,
  type MenuMate,
  type MenuMember,
  type MenuPlaced,
  type MenuTree,
  type MenuTreeState,
} from "./projections/menuTree.ts";
export {
  projectNameCheck,
  type ProjectNameCheck,
  type ProjectNameProblem,
} from "./projections/projectNameCheck.ts";
export { HQ_AWAY_BUDGET_MS, hqAwaySaidAt } from "./projections/hqLink.ts";
export { hqMateOverview, hqIndexWord, type HqIndexWord } from "./projections/hqMates.ts";
export {
  projectList,
  projectOffers,
  projectPageAhead,
  projectPeopleGrants,
  projectRelease,
  releaseFailures,
  mergedGate,
  releaseOffers,
  repositoryPress,
  type RepositoryPressRead,
  type ProjectListRead,
  type ProjectOffersRead,
  type ProjectReleaseRead,
} from "./projections/project/index.ts";
export {
  changeWaitsOnYou,
  appNeedsYou,
  crewWaits,
  needsYou,
  releaseWait,
  type NeedsYouApp,
  type NeedsYouItem,
  type NeedsYouRead,
  type NeedsYouPerson,
  type ReaderChangeKey,
  type ReleaseWait,
} from "./projections/viewer/index.ts";
export { heldAskOf } from "./projections/mate/heldAsk.ts";
export {
  mateAttention,
  matesAttention,
  navigationLive,
  type MateAttentionRead,
} from "./projections/mateAttention.ts";
export { currentMate, onlyOwnMate, type CurrentMateCandidate } from "./projections/currentMate.ts";
export {
  createMateActivityReaders,
  projectMateActivity,
  seenResultsOf,
  shownMateActionTargetsAtom,
  underWay,
  waitsForContinue,
  type MateActivityInput,
  type MateActivityView,
} from "./projections/mate/mateActivity.ts";
export {
  activityOfNow,
  agentActivitySnippet,
  answerAwaitedWords,
  listedMateFace,
  mateBirthFace,
  mateFaceFor,
  mateFaceOf,
  menuFaceOf,
  restingActivity,
  restingWhenFree,
  rowAgentActivity,
  threadAgentActivity,
  threadStatusPill,
  type AgentActivityReading,
  type AgentActivityThread,
  type ThreadStatusPill,
  type ZeropsAgentActivity,
} from "./projections/mate/agentActivity.ts";
export { changeDiscussion, type ChangeDiscussionRead } from "./projections/changeDiscussion.ts";
export { discussionDemand } from "./families/hqDiscussion.ts";
export { appDeliveriesDemand } from "./families/hqAppDeliveries.ts";
export { mateDetailDemand, mateDetailOwner } from "./families/hqMateDetail.ts";
export { projectServicesDemand } from "./families/service.ts";
export {
  appDeliveries,
  appEnvironments,
  environmentById,
  type AppEnvironmentsRead,
} from "./projections/appEnvironments.ts";
export { appOpenChanges, appsOpenChanges } from "./projections/appOpenChanges.ts";
export {
  hqAppDetail,
  hqAppDetails,
  type HqAppDetailRead,
  type HqAppFailure,
} from "./projections/hqAppDetail.ts";
export type { DetailDemand, ReadAfresh, ReadAfreshOptions } from "./demand.ts";
export {
  appWork,
  appWorkRows,
  appWorkActiveRows,
  appWorkIsReading,
  changeWorkKey,
  EMPTY_APP_WORK,
  taskReleaseStanding,
  taskStageStanding,
  workReleaseStanding,
  namedWork,
  workReference,
  type AppWorkRead,
  type AppWorkRow,
  type NamedWork,
  type NamedWorkRead,
  type WorkOf,
  type ReleaseStanding,
  type ReleaseStandingOf,
} from "./projections/appWork.ts";
export { demandOf, makeAccountStore, type AccountStore, type Projection } from "./store.ts";
export { waitForOperationApplied } from "./operations/applied.ts";
export { makeZeropsWire, repairZeropsSession } from "./adapters/zeropsWire.ts";
export {
  knownRoster,
  knownServices,
  mateListingsAtom,
  routePreviewAtom,
  type RoutePreview,
} from "./accountRuntime/listings.ts";
export {
  makeZeropsSessionCalls,
  probeZeropsPrincipal,
  unavailableVerdict,
} from "../zerops/data/zeropsSession.ts";
export { followAccessChanges } from "./accountRuntime/accessChanges.ts";
export { followTakenRights } from "./accountRuntime/takenRights.ts";
export { endIssuedSession } from "./adapters/issuedSessions.ts";
export { makeBuildLogTransport } from "./adapters/buildLog.ts";
export {
  makeVaultReveal,
  type VaultReveal,
  type VaultRevealed,
  type VaultRevealTarget,
} from "./adapters/vaultReveal.ts";
export {
  buildLogSessionKeyOf,
  makeAccountBuildLogs,
  type BuildLogLease,
  type BuildLogRegistry,
  type BuildLogSnapshot,
  type BuildLogStatus,
} from "./buildLogs.ts";
export { makeMateAdapter, mateContainerReads, type MateAdapter } from "./adapters/mate.ts";
export type { MateLinkValue } from "./families/mateLink.ts";
export { mateAwaySince, mateLink, mateLinks } from "./projections/mateLinks.ts";
export { historyScope, runningScope } from "./families/process.ts";
export { projectsScope, type ProjectValue } from "./families/project.ts";
export { serviceTypeOf, type ServiceTypeLimits } from "./families/serviceTypeLimits.ts";
export { PROJECT_ROUTINGS_LISTING } from "./families/publicRouting.ts";
export {
  applicationPlaces,
  type ApplicationPlacesRead,
} from "./projections/place/applicationPlaces.ts";
// The place lines' and places tag's rules over a flow the caller holds (the design harness draws its fixtures by them), and a chip in one sentence.
export { applicationPlaceFacts, chipWords, placeStands } from "./projections/place/placeLine.ts";
export { applicationSites, sitesBesideWork } from "./projections/project/projectSites.ts";
// An application's address list over the Mate facts its hook holds: the Browser, the pill, the
// panel and the Draft pane read it (`useAppAddresses`).
export {
  appPlaceStops,
  mateAddressSites,
  placeAddressLines,
  readsAddressCopies,
  type AddressVersion,
  type AppAddressesInput,
  type AppPlaceAddressRead,
  type MateAddressFacts,
  type MateAddressSite,
} from "./projections/place/appAddresses.ts";
/** The control an Addresses page write holds busy: one write at a time per control. */
export { addressControlOf, addressWriteMade } from "./operations/addressWrites.ts";
export { type BillingTone, type OrganizationBilling } from "./projections/billing.ts";
export { shareCents } from "./projections/shares.ts";
export { type CreditForecast, type FreeTier } from "./projections/creditForecast.ts";
export { type PipelineValue } from "./families/pipeline.ts";
export { buildCancelable, type PipelineRead } from "./projections/pipeline.ts";
export { dayIn, spendMonthStart, type SpendDay } from "./families/projectSpend.ts";
export {
  automatedMonthQuery,
  automatedSpendByMate,
  computeSpend,
  joinSpend,
  monthSpend,
  MONTHLY_BUDGET_STOP,
  placeTotals,
  spendPartsOf,
  spendProjectIdsOf,
  spendState,
  tokenSpendQuery,
  usageCostsHidden,
  type ComputeSpendRead,
  type MonthSpend,
  type PlaceTotals,
  type ProjectsComputeRead,
  type SpendParts,
  type SpendSeries,
  type SpendState,
  type TaskLimits,
} from "./projections/projectSpend.ts";
export type { ProjectServices } from "../zerops/projectServices.ts";
export type {
  VaultChange,
  VaultImpact,
  VaultNotLive,
  VaultReader,
  VaultRestarts,
  VaultScope,
  VaultScopeRef,
  VaultValue,
  VaultView,
  VaultWrite,
} from "./projections/vaultModel.ts";
export { vaultWrittenAt } from "./projections/vaultModel.ts";
export { isMateOwned, isVaultHidden } from "./projections/vault.ts";
export { hidesValue } from "./operations/vaultWrite.ts";
export {
  VAULT_READERS_UNKNOWN,
  vaultChangesSince,
  vaultIsNews,
  vaultImpact,
  vaultNote,
  vaultRemoval,
  vaultRestarts,
  type VaultRemoval,
} from "./projections/vaultChanges.ts";
export { agentContext, fitContextLine } from "./projections/agentContext.ts";
export type { ZeropsServiceDeployedVersion } from "../zerops/serviceVersion.ts";
export { usageOwnerOf } from "./families/usage.ts";
export { projectProcesses, projectsProcesses, type ProjectKey } from "./projections/processes.ts";
export { followedStartsOf, restartsUnderway } from "./projections/underway.ts";
export { isUnderway, type Underway } from "../zerops/underway.ts";
export type { ProjectProcesses } from "../zerops/projectProcesses.ts";
export type { HistoryRead } from "../zerops/activity/historyRead.ts";
export {
  listedProject,
  organizationProjects,
  rosterAnswered,
  type OrganizationProjects,
} from "./projections/projects.ts";
export type { UnavailableReason } from "../zerops/scopeFreshness.ts";
export { HQ_SLOW } from "../zerops/hqSlow.ts";
export { SLOW_AFTER_MS, STILL_WAITING } from "../zerops/personWait.ts";
export { projectCreations } from "./projections/creation.ts";
export { creationImports } from "./projections/creationImports.ts";
export {
  appBirthsOf,
  birthStopped,
  birthAddressOf,
  birthPresentation,
  helloDeadline,
  mateBirthReadOf,
  sharedBirths,
  type BirthAddress,
  type MateBirthRead,
  type ArrivalStep,
  type SharedBirth,
  type SharedBirthState,
} from "./projections/birthProgress.ts";
export {
  accessLostLine,
  operationFailureDetails,
  operationFailureWords,
  platformErrorLine,
  PRESSING,
  waitingWords,
  type WaitingPress,
  type WaitingWords,
} from "../zerops/hq/operationFailure.ts";
export { hqOperationOf, type HqOperationStanding } from "./projections/hqOperation.ts";
export {
  ownTrouble,
  pressNote,
  projectPressRefused,
  pressSaid,
  PRESS_UNCONFIRMED,
  PROJECT_REFUSED,
  setUpOffer,
  UNCONFIRMED,
  pressRight,
  pressWhy,
  projectPress,
  UNREAD_PRESS,
  type ProjectPress,
} from "../zerops/hq/projectPress.ts";
export { mateOperator, pressOn } from "./projections/projectPress.ts";
export {
  appBeingDeleted,
  deployKeyOperation,
  operationById,
  operationOpen,
  placeCreation,
  placeCreationOfProject,
  placeCreations,
  placeTitleOf,
  unplacedCreations,
  type PlaceOperationsOf,
} from "./projections/placeOperations.ts";
export {
  stageCoversRelease,
  stageMarks,
  stageRead,
  stageStanding,
  stageStandings,
  workHasRelease,
  workLiveSince,
  workStageMark,
  type ServiceChanges,
  type StageMark,
  type StageRuntime,
  type StageStandings,
} from "./projections/stageStanding.ts";
export {
  mateDeletionOf,
  mateDeletionOfProject,
  mateGoing,
  mateDeletionWaitingText,
  mateDeletionWaitLine,
  seenDeletion,
  type SeenDeletion,
  type MateDeletion,
} from "./projections/mateDeletion.ts";
export { projectMoveOf, type ProjectMove } from "./projections/projectMove.ts";
export { mateRestartOf, mateRestartsAtZerops } from "./projections/mateRestart.ts";
export { hqWritesAway } from "./projections/hqLink.ts";
export { mateProjectChangeOf, type MateProjectChange } from "./projections/mateProjectChange.ts";
export { mateHandOverOf, type MateHandOver } from "./projections/mateHandOver.ts";
export {
  PROPOSAL_EFFECT,
  proposalEffectMoved,
  proposalEffectOf,
  mateProposalsDecidedAt,
  proposalOperationOf,
  type ProposalOperation,
} from "./projections/proposalEffect.ts";
export {
  SERVICE_RESTARTS,
  restartsBefore,
  restartsOfRunning,
  serviceRestartsRead,
  serviceRestartsOf,
  serviceRestartsShown,
  SERVICE_RESTARTS_MAX_KEYS,
  SERVICE_RESTARTS_MAX_SERVICES,
  type RestartedService,
  type ServiceRestartsRead,
} from "./projections/serviceRestarts.ts";
export {
  creationStepId,
  creationSteps,
  creationsSteps,
  type CreationRead,
  type CreationStepRead,
} from "./projections/creationSteps.ts";
export {
  membersProjectRoles,
  organizationLocations,
  organizationMembers,
  serviceTypesLimits,
  type LocationsRead,
  type MembersRead,
  type SampledRead,
} from "./projections/sampled.ts";
export {
  projectsGrants,
  projectsGrantsSeen,
  type ProjectGrantsRead,
} from "./projections/projectGrants.ts";
export {
  makeOperations,
  type OperationExecutor,
  type Operations,
  type PressEvent,
  CHECK_AFTER_MS,
} from "./operations/coordinator.ts";
export type { OperationInput } from "./operations/receipts.ts";
export { makeHqExecutor, type HqWrites } from "./operations/executors/hq.ts";
export { makeZeropsExecutor } from "./operations/executors/zerops.ts";
export {
  releaseRequestOf,
  UNREVIEWED_CANDIDATE,
  type FlowWriteIntent,
  savedPress,
  changePressDrawn,
  isChangePress,
  isSeenRelease,
} from "./operations/flowWrites.ts";
export { flowAnswer } from "./projections/flowAnswer.ts";
export { containerFailed } from "../zerops/platformStatus.ts";
export { mateRestartIntent } from "./operations/mateRestart.ts";
export { OperationStopped, runToEnd, type RunToEnd } from "./operations/runToEnd.ts";
export {
  REVEAL_NOT_RECORDED,
  REVEAL_UNRECORDABLE,
  PROPOSAL_DECIDED_ELSEWHERE,
} from "./operations/hqChief.ts";
export { readProposalDecisions } from "./adapters/hqProposalDecisions.ts";
export { readVaultOffers } from "./adapters/hqVaultOffers.ts";
export { recordedEnvironment } from "./projections/recordedEnvironment.ts";
export { operationProgress } from "./projections/operation.ts";
export {
  actState,
  mateActState,
  stageUpdateAnswer,
  type ActEnd,
  type ActState,
} from "./projections/act.ts";
export type { OperationProgress } from "../zerops/operationProgress.ts";
export { operationResult, type OperationResult } from "./model.ts";
export { operationEnd, type OperationEnd } from "./projections/operationEnd.ts";
export { operationWait, type OperationWait } from "./projections/operationWait.ts";
export {
  accountReadsAtom,
  sharedBirthsAtom,
  NOT_READ_PROCESSES,
  listedProjectAtom,
  shownMateVisibilityAtom,
  shownMateVisibilitiesAtom,
  NOT_READ_PROJECTS,
  NOT_READ_SERVICES,
  projectGoneAtom,
  projectProcessesAtom,
  projectServicesAtom,
  projectContainersAtom,
  heldProjectServicesAtom,
  projectAddressesAtom,
  creditForecastAtom,
  creditReadGenerationAtom,
  freeTierAtom,
  organizationBillingAtom,
  projectsCreditAtom,
  pipelineReadAtom,
  pipelineConfigAtom,
  projectsContainersAtom,
  projectsServicesAtom,
  shownProjectsServicesAtom,
  NOT_READ_VAULT,
  vaultAtom,
  shownProjectsAtom,
  NOT_READ_HQ,
  hqMateOverviewAtom,
  hqMateRefusalAtom,
  hqMateAnsweredAtom,
  hqMateLinkAtom,
  hqMateLinkRefusalAtom,
  hqMateAddressAtom,
  hqMatePresenceAtom,
  mateWakesDevCopiesAtom,
  mateWakesPreviewsAtom,
  mateAttentionAtom,
  shownAttentionProjectsAtom,
  shownHqMatesAtom,
  shownHqNavigationAtom,
  shownHqMenuNavigationAtom,
  shownHqAppChangesAtom,
  shownHqPersonFactsAtom,
  shownHqStatusAtom,
  mateOfEnvironmentAtom,
  shownMateLinksAtom,
  type AccountReads,
} from "./reads.ts";

export { hqProjectPersonAtom, shownHqProjectPeopleAtom } from "./personReads.ts";
export {
  hqProjectPeople,
  type HqMateOwner,
  type HqProjectPeople,
} from "./projections/hqProjectPeople.ts";

export { environmentSetup, type FinishOffer } from "./projections/environmentSetup.ts";

export { hqPicture } from "./projections/hqPicture.ts";
export {
  pictureOwner,
  pictureId,
  pictureScope,
  pictureLink,
  type HqPictureKey,
} from "./families/hqPicture.ts";

export { zeropsSilent } from "./projections/zeropsSilent.ts";

export { changeReadOwner, changeReadId, changeReadRequest } from "./families/hqChangeRead.ts";

export {
  creditOffers,
  platformMembership,
  platformCapabilities,
  platformViewer,
  projectRoleOffers,
} from "./projections/platformCapabilities.ts";
export { readsOfState } from "./store.ts";
export { streamOf } from "./reducer.ts";
export { classifyHqCall } from "./adapters/hqWire.ts";

export { makeBrowserHqApi } from "./adapters/hqBrowser.ts";

export {
  accessOperations,
  accessOperationWithdrawal,
  activeAccessChangeTargets,
  NO_ACCESS_OPERATIONS,
  type AccessOperationRow,
} from "./projections/accessOperations.ts";
export {
  inventoryContents,
  NOT_READ_INVENTORY,
  inventoryPlacements,
  inventoryPlacementStatus,
  findInventoryProjectRef,
  inventoryProjectRefKey,
  type InventoryProjection,
  type InventoryContents,
} from "./projections/inventory.ts";

export {
  makeDatabaseReads,
  makeDatabaseWire,
  type DatabaseReads,
  type DatabaseReadIntent,
} from "./adapters/database.ts";
export {
  databasePanel,
  databaseSession,
  databaseServices,
  databaseCatalog,
  databaseMentionContext,
  type DatabasePanelRead,
} from "./projections/database.ts";
export { emptyDatabasePanel, databaseTreeTarget } from "./families/database.ts";
export {
  mateBrowserFrame,
  mateBrowserFrames,
  UNKNOWN_BROWSER_FRAME,
  type MateBrowserFrameRead,
} from "./projections/mateBrowserFrame.ts";
export { makeMateBrowserFrameWire, startMateBrowserFrames } from "./adapters/mateBrowserFrame.ts";
export { personComputers } from "./projections/personComputers.ts";
export { personComputersInWords } from "./families/personComputers.ts";
export { mateDesignAtom, mateDesignsAtom } from "./mateDesignReads.ts";
export { makeMateDesigns, type MateDesigns, type PictureBoxes } from "./adapters/mateDesignHost.ts";
export { type MateDesignKey } from "./families/mateDesign.ts";
export { type MateDesignRead } from "./projections/mateDesign.ts";
export { mateDesignWriting, type MateDesignWritingRead } from "./projections/mateDesignWriting.ts";
export { mateDesignMaking } from "./projections/mateDesignMaking.ts";
export {
  type MateDesignWritingValue,
  type PageBeingWritten,
} from "./families/mateDesignWriting.ts";
export {
  mateDesignHands,
  turnDesignFolders,
  type MateDesignHand,
  type MateDesignHandsKey,
  type TurnDesignFolders,
  type TurnDesignFoldersKey,
} from "./projections/mateDesignHands.ts";
export { designRoomFaces, type DesignRoomFaces } from "./projections/designRoomFaces.ts";
export { designAppWrites, type DesignAppWritesKey } from "./projections/designAppWrites.ts";
export { type MateDesignWriteAnswer } from "./operations/mateDesignWrite.ts";
export {
  makePersonComputersWire,
  startPersonComputers,
  makePersonComputerActCommand,
  makePersonComputerPictureCommand,
} from "./adapters/personComputers.ts";

export {
  inventoryTopology,
  EMPTY_PROJECT_TOPOLOGY_SNAPSHOT,
  type ProjectTopologySnapshot,
  type ProjectTopologyLiveness,
} from "./projections/inventoryTopology.ts";

export { makeMateUpdates, makeMateUpdateWire, type MateUpdateHost } from "./adapters/mateUpdate.ts";
export {
  askedUpdate,
  heldByWork,
  loaderSwitching,
  updateHeld,
  type AskedUpdate,
  type MateUpdateTargets,
  type UpdateHeld,
} from "./operations/mateUpdate.ts";
export { mateUpdate, type MateUpdateState } from "./projections/mateUpdate.ts";
export { composerControl, type ComposerControlLook } from "./projections/composerControl.ts";
export {
  mateImage,
  mateImagePreview,
  mateImageDimensions,
  mateImageSize,
} from "./projections/mateImage.ts";
export type { MateImageRead, MateImageSizeRead } from "./projections/mateImage.ts";
export {
  mateImageSource,
  mateImageSizeKey,
  parseMateImageSource,
  demandedImageSize,
} from "./families/mateImage.ts";
export type { MateImageKey, MateImageReference } from "./families/mateImage.ts";
export { makeMateImages, makeMateImageWire } from "./adapters/mateImages.ts";

export {
  autoUpdatePolicySettings,
  type AutoUpdatePolicySettings,
} from "./projections/hqAutoUpdatePolicy.ts";
export {
  orgPersonaTemplates,
  personaTemplateWrite,
  type OrgPersonaTemplates,
  type PersonaTemplateWrite,
} from "./projections/hqPersonaTemplates.ts";
export { gitBrowse, type GitBrowseView } from "./projections/gitBrowse.ts";
export { type GitBrowseKey } from "./families/hqGitBrowse.ts";

export { workspaceReading, type WorkspaceReading } from "./projections/mateWorkspace.ts";
export { makeWorkspaceReads, makeWorkspaceWire } from "./adapters/mateWorkspace.ts";
export { WORKSPACE_READS } from "./families/mateWorkspace.ts";
export type { WorkspaceRead, WorkspaceTarget, WorkspaceValue } from "./families/mateWorkspace.ts";

export type { StreamFault } from "./streamMachine.ts";

export { fileWriteWire } from "./operations/executors/mateWriteFile.ts";

export { makeFileWrites } from "./adapters/mateFiles.ts";

export { makeWorkspaceActions } from "./adapters/mateWorkspaceActions.ts";
export { makeWorkspaceMutationWire } from "./operations/executors/mateWorkspace.ts";
export type {
  WorkspaceMutation,
  MutationTarget,
  MutationValue,
} from "./operations/mateWorkspace.ts";

export {
  makeAccountSettingsReads,
  type AccountSettingsReads,
  type SettingsReadKind,
} from "./adapters/hqSettingsReadHosts.ts";
export {
  mateEntriesPage,
  mateEntriesChain,
  type MateEntriesPageRead,
} from "./projections/hqMateEntries.ts";
export { activityPage, type ActivityPageRead } from "./projections/hqActivity.ts";
export { rollbackPlan, type RollbackPlanRead } from "./projections/hqRollbackPlan.ts";
export type { RollbackPlanKey } from "./families/hqRollbackPlan.ts";
export { orgTierTags, type OrgTierTagsRead } from "./projections/hqTierTags.ts";
export { bellRead, type BellRead } from "./projections/hqBellDevices.ts";
export {
  orgMediaKeys,
  orgVoice,
  type OrgVoice,
  voiceUsageRead,
  type VoiceUsageRead,
  madeUsageRead,
  type MadeUsageRead,
} from "./projections/hqVoice.ts";
export {
  assistantRequestRead,
  orgAssistants,
  type AssistantRequestRead,
} from "./projections/hqAssistants.ts";
export type { AssistantRequestKey } from "./families/hqAssistantRequest.ts";
export { otherWaitsDemand } from "./families/hqOtherWaits.ts";
export {
  needsElsewhere,
  otherWaits,
  otherWaitsWhole,
  type OtherWait,
  type OtherWaits,
} from "./projections/hqOtherWaits.ts";
export {
  appLinks,
  type AppLinksRead,
  type LinkPressed,
  type LinkVerb,
} from "./projections/hqArtifacts.ts";
export { linkSubject, type AppLinksKey } from "./families/hqArtifacts.ts";
export { followSettings, type FollowRead } from "./projections/hqFollow.ts";
export type { FollowKey } from "./families/hqFollow.ts";
export { memberTakeOver, type MemberTakeOverRead } from "./projections/hqTakeOver.ts";
export { sameMergers, type MergersPeople } from "./operations/hqMergers.ts";
export {
  appOutsideProduction,
  sameOutsideProduction,
  type OutsideProduction,
} from "./operations/hqOutsideProduction.ts";
export {
  appIntake,
  orgAiKeys,
  type AppIntakeRead,
  type AutomationAction,
  type OrgAiKeysRead,
} from "./projections/hqAutomation.ts";
export {
  letTaskPressGo,
  returnTaskPress,
  showTaskWrites,
  taskWritesShown,
} from "./adapters/hqTaskSources.ts";
export {
  settingId,
  settingScope,
  type AppSetting,
  type OrgSetting,
  type RepoSetting,
} from "./families/hqTaskSources.ts";
export type { PressPort } from "./operations/coordinator.ts";
export type { TaskSourceWrite } from "./operations/hqTaskSources.ts";
export {
  appTaskPut,
  appTaskAnswer,
  appTaskWrites,
  taskSourceSetting,
  type TaskWriteAction,
  type TaskWriteAnswer,
  type SettingHeld,
  type SettingValue,
  type TaskSourceSettingRead,
  type TaskSourceSettingValue,
} from "./projections/hqTaskSources.ts";
export { gitCredentials } from "./projections/gitCredentials.ts";

export { makeVcsReads, makeVcsWire } from "./adapters/mateVcs.ts";
export { mateVcs, type VcsKey } from "./projections/mateVcs.ts";

export { firstBuildProjectIds } from "./projections/firstBuild.ts";
export {
  mateConversationEnvironment,
  mateComingPage,
  mateProjectUnavailable,
  mateNoticeDecision,
  mateArrival,
  recoveryNotice,
  type RecoveryNotice,
  type MateComing,
  type MateComingInput,
  type MateComingPage,
  mateComing,
  mateComingInputOf,
  comingOfBirth,
  mateComingDeadlines,
  arrivalHoldsThrough,
  arrivalAwaitsAnswer,
  mateArrivalShown,
  mateConnectKey,
  asSentence,
  COMING_UP_LINE,
  ALMOST_THERE_LINE,
  TAKING_LONGER_LINE,
  NOT_SET_UP_LINE,
} from "./projections/mateArrival.ts";

export { makeMateSetupDemand } from "./adapters/mateSetup.ts";
export { mateSetupOwner, mateSetupSettled } from "./families/mateSetup.ts";
export {
  setupProgress,
  NO_SETUP_PROGRESS,
  type SetupProgress,
} from "./projections/setupProgress.ts";

export { makeSendTurnReceipts } from "./operations/executors/mateSendTurn.ts";
export type { SentAsk } from "./operations/mateSendTurn.ts";

export { NO_ANSWER_IN_TIME, STREAM_POLICY } from "./streamMachine.ts";

export { browserTransportFetch } from "./adapters/browserFetch.ts";
export {
  browserHttpClientLayer,
  browserWebSocketLayer,
  browserPrimaryHttpLayer,
  makeBrowserMateDescriptors,
} from "./adapters/mateTransport.ts";
export { mateSocketsAhead } from "./adapters/mateSocketsAhead.ts";
export { mateSocketOpening } from "./adapters/mateTicketAhead.ts";

export { demandLocationLatency } from "./adapters/locationLatency.ts";
export { demandGithubVisibility } from "./adapters/githubVisibility.ts";
export {
  githubVisibility,
  githubVisibilityOf,
  type GithubVisibility,
} from "./projections/githubVisibility.ts";
export { regionRecommendation } from "./projections/regionRecommendation.ts";
export { locationChoices, type LocationChoice } from "./projections/locationChoices.ts";

export { discoveryStatus, type DiscoveryStatus } from "./projections/discoveryStatus.ts";

export {
  mateUpgradeRecovery,
  upgradeRecoveryFromEvidence,
  type MateUpgradeRecovery,
} from "./projections/mateUpgradeRecovery.ts";
export * from "./families/mateFeeds.ts";
export * from "./projections/mateFeeds.ts";
export * from "./adapters/mateFeeds.ts";
export type { MateFeedReading } from "./projections/mateFeeds.ts";
export * from "./mateFeedReads.ts";
export { pressFailureWords } from "./pressFailure.ts";
export * from "./operations/mateActions.ts";
export * from "./operations/executors/mateActions.ts";
export * from "./mateActionReads.ts";
export * from "./adapters/mateTerminal.ts";
export * from "./operations/executors/mateTerminal.ts";
export * from "./projections/mateActions.ts";
export { makeArchiveReads, makeArchiveWire } from "./adapters/mateArchive.ts";
export { mateArchive, type ArchiveReading } from "./projections/mateArchive.ts";

export { setupFailureLogQuery, setupFailureReason } from "./projections/setupFailure.ts";
export type { MateFeedFamily } from "./families/mateFeeds.ts";

export {
  createAccountConversationAtoms,
  mateConversationStoreAtom,
} from "./adapters/mateConversation.ts";

export { mateFeedServices } from "./adapters/mateFeeds.ts";

export { sharedMateSetupDemand, closeSharedMateSetupDemand } from "./adapters/mateSetup.ts";
export { mateSetupRetryCommand } from "./mateActionReads.ts";
export { mateRecovery, type MateRecovery } from "./projections/mateRecovery.ts";
export { mateHealthCopy, type MateHealthRead } from "./projections/mateHealth.ts";
export { mateHealthAtom } from "./reads.ts";

export { type HqMateIdentity } from "./projections/hqMateIdentity.ts";
export { shownHqMateIdentitiesAtom } from "./reads.ts";

export {
  groupChangesOf,
  HQ_CHANGES_UNANSWERED,
  NOT_COMPARED,
  PRODUCTION_UNREAD,
  type GroupChanges,
  type ReleaseLive,
  type ReleasePlan,
  type ZeropsReleaseOffer,
} from "./projections/projectFlowJoin.ts";

export {
  projectFlow,
  type CanonicalProjectFlow,
  projectApplications,
  projectSummary,
  stageCreationOf,
} from "./projections/projectFlow.ts";
export { releasesEnded, type ReleasesEndedKey } from "./projections/releasesEnded.ts";
export {
  applicationFlow,
  applicationsReads,
  failingApplications,
  UNREAD_APPLICATION_FLOW,
  type ApplicationFlow,
  type ApplicationFlowKey,
} from "./projections/applicationFlow.ts";

export * from "./families/mateEngine.ts";
export * from "./adapters/mateEngine.ts";
export {
  ENGINE_BRANCH_REFUSAL,
  engineGaveNoAnswer,
  engineRefusalCode,
  turnMessageKey,
} from "./engineCommands.ts";
export * from "./engineLive.ts";
export * from "./engineHost.ts";
export * from "./operations/mateEngine.ts";
export * from "./operations/executors/mateEngine.ts";
export {
  CHANGE_REFUSED_KIND,
  HISTORY_CUT_KIND,
  engineCardPaging,
  engineCardCounts,
  engineCardsShowError,
  engineRunCards,
  engineThread,
  overlayEngineRow,
  overlayEngineShell,
  MIRROR_ASK_ACTIVITY_KIND,
  type MirrorAskActivityPayload,
  GITHUB_SEND_ASK_ACTIVITY_KIND,
  type GithubSendAskActivityPayload,
  START_ASK_ACTIVITY_KIND,
  type StartAskActivityPayload,
  BOARD_ASK_ACTIVITY_KIND,
  type BoardAskActivityPayload,
  ORIGIN_ASK_ACTIVITY_KIND,
  type OriginAskActivityPayload,
  VAULT_ASK_ACTIVITY_KIND,
  type VaultAskActivityPayload,
  type EngineCardCounts,
  type EngineCardWait,
  type EngineCardPaging,
  type EngineLiveCall,
  type EngineRunCard,
  type MessageWaitsFor,
} from "./projections/mateEngine.ts";
export {
  engineWork,
  engineWorkOf,
  NO_ENGINE_WORK,
  type EngineWork,
  type EngineWorkRun,
  type EngineWorkStep,
  type EngineWorkStepKind,
} from "./projections/engineWork.ts";

export {
  projectMateLimit,
  NO_MATE_LIMIT,
  projectLimitError,
  projectLimitEntry,
  projectLimitHistory,
  projectLatestUsagePause,
  projectActivityLimit,
  isUsageLimitError,
  type HistoricalLimit,
  type MateLimit,
  type MateLimitSource,
} from "./projections/mateLimit.ts";
export { mateLimitAtom } from "./mateLimitReads.ts";
export { mateTakenTasksAtom, type TakenConversation } from "./mateTakenReads.ts";
export { agentUsageOwner } from "./families/agentUsage.ts";
export { agentUsage, type AgentUsageRead } from "./projections/agentUsage.ts";

export { projectRestarts } from "./projections/restartEvidence.ts";
export {
  readRestart,
  restartReadout,
  readRestartRecovery,
  NO_RESTARTS,
  type RestartReading,
  type RestartProcess,
} from "../zerops/restart.ts";

export {
  agentAdmission,
  resolveZeropsProviderAvailability,
  isZeropsInstanceRunnable,
  admissionRefusalWords,
  engineRunRefusal,
  type AgentRefusalSource,
} from "./projections/agentAdmission.ts";
export type { AgentAdmissionAttention } from "../zerops/agentAdmissionAttention.ts";

export { initialStream } from "./streamMachine.ts";
export { recoveryOutcome } from "./projections/restartEvidence.ts";
export { recoveryPreparationFailure, type RecoveryOutcome } from "../zerops/restart.ts";
export { makeOutcomePresentation, presentOutcomes } from "./notices/outcomes.ts";

export { type HqGitCandidateIntent } from "./operations/hqGitTargets.ts";

export { isListedMateProject, isListedMateEnvironment } from "./projections/hqMateDirectory.ts";
export {
  shownHqMateDirectoryAtom,
  shownHqListNavigationAtom,
  shownHqListedMatesAtom,
  shownMateListProjectsAtom,
} from "./reads.ts";
export { zeropsAccessToken } from "./adapters/hqAccessToken.ts";
export { mateTicketIssuer } from "./adapters/hqMateTicket.ts";
export type { HqOpened } from "./adapters/hq.ts";
export { supportEntry, supportEntryOf, type SupportEntry } from "./adapters/hqSupport.ts";
export {
  webFailureKindOf,
  webFailureReporter,
  type BrowserError,
  type WebFailureKind,
} from "./adapters/hqWebFailure.ts";

export {
  hqKeptGitQuestions,
  KEPT_GIT_UNCONFIRMED,
  type KeptGitQuestionView,
} from "./projections/hqKeptGit.ts";
export {
  outsideProductionPress,
  type OutsidePress,
  type OutsideProductionPress,
} from "./projections/outsideProductionPress.ts";

export {
  changePressRecord,
  hqChangeMetadata,
  UNREAD_REVIEW,
  type HqChangeMetadata,
} from "./projections/hqChangeMetadata.ts";
export { changeMetadataScope } from "./families/hqChangeMetadata.ts";

export { hqChangeCommits, type HqChangeCommits } from "./projections/hqChangeCommits.ts";
export { changeCommitsScope } from "./families/hqChangeCommits.ts";

export { releaseReviewOwner, releaseReviewRequest } from "./families/hqReleaseReview.ts";
export { hqReleaseReview, type HqReleaseReview } from "./projections/hqReleaseReview.ts";

export {
  hqRepoGovernance,
  type RepoGovernanceRead,
  type RepoGovernanceProjection,
} from "./projections/hqRepoGovernance.ts";
export { newProjectAccess, type NewProjectAccessRead } from "./projections/hqNewProjectAccess.ts";
export { orgReadAccessRequests, type ReadAccessRead } from "./projections/readAccess.ts";
export {
  settingsAccess,
  type SettingsAccessKey,
  type SettingsAccessRead,
} from "./projections/settingsAccess.ts";
export { observeCredential, type ObserveCredentialRead } from "./projections/observeCredential.ts";
export {
  authorizesObserveByItself,
  automaticObserveRequestId,
  observeMissing,
} from "./projections/observeAuthorization.ts";
export {
  organizationOffer,
  organizationOfferStates,
  organizationRight,
  projectOperator,
  type OrganizationOffersRead,
} from "./projections/permissionFacts.ts";

export {
  boardOffers,
  boardTaskOffer,
  type BoardOffers,
  type BoardTaskOffer,
} from "./projections/boardOffers.ts";

export { mateContainerVerbs } from "./projections/mate/mateComputer.ts";
export { mateSignIn } from "./projections/mate/mateSignIn.ts";
export { mateStandingOf } from "./projections/mate/mateStanding.ts";
export { hqDetailTarget } from "./projections/hqDetailTarget.ts";
export { browserRead, browsersView, openBrowsers } from "./projections/hqBrowsers.ts";
export type { BrowserPress } from "./adapters/hqBrowsers.ts";

export type { SavedChangePress, SavedPress } from "./operations/kind.ts";
export {
  asProjectPress,
  isProjectPress,
  isSavedProjectPress,
  keptProjectPress,
  projectPressId,
  projectRecordOf,
  type ProjectPressIntent,
  type SavedProjectPress,
} from "./operations/projectPress.ts";
export { committedReached, hqDeliveryKey } from "./operations/committed.ts";
