export { ZeropsApiError } from "./errors.ts";
export {
  DEFAULT_ZEROPS_API_BASE,
  ZeropsApiClient,
  zeropsClientsFromUser,
  zeropsInvitationsFromUser,
} from "./api.ts";
export type {
  ZeropsOrganization,
  ZeropsOrganizationInvitation,
  ZeropsOrganizationMember,
  ZeropsUser,
} from "./api/account.ts";
export type { ZeropsProject } from "./api/project.ts";
export type { ZeropsService } from "./api/service.ts";

export { mateContainerOf } from "./containerAddress.ts";
export {
  buildProgress,
  previewBuildInProgress,
  previewPartPhases,
  waitingForPreviewStage,
  type BuildProgressStep,
} from "./buildProgress.ts";

export {
  resolveActiveZeropsOrganization,
  zeropsOrganizationRoleLabel,
  zeropsRoleWords,
} from "./accountScope.ts";

export {
  ZEROPS_SESSION_STORAGE_KEY,
  clearZeropsSession,
  loadZeropsSelection,
  loadZeropsSession,
  parseZeropsSession,
  saveZeropsSelection,
  saveZeropsSession,
  type ZeropsSession,
  type ZeropsStorageAdapter,
} from "./session.ts";

export type { ZeropsCorePackage } from "./newProject.ts";
export {
  changedMateFace,
  deriveCanonicalGroups,
  type CanonicalGroup,
  type CanonicalGroupsOptions,
  formatMateFace,
  heldGroupLabel,
  kindOfRole,
  readMateFace,
  readZeropsMembership,
  ZEROPS_BOT_NAME_MAX_LENGTH,
  appProjectName,
  nameUnderApp,
  projectNameInApp,
  renamedProjectName,
  type BirthPlacement,
  type ZeropsEnvironmentRole,
  type ZeropsGroupPendingMember,
  type ZeropsMembership,
  type ZeropsMateFace,
  type ZeropsPlacedBirth,
  type ZeropsProjectOrder,
} from "./groups.ts";
export {
  tierProjectVariables,
  recipeTierServices,
  recipeTierServiceTypes,
  recipeTierRunning,
  type RecipeRuntime,
  type RecipeTier,
} from "./recipeTier.ts";
export { recipeReach, type RecipeReach } from "./recipeReach.ts";
export { unionAgents } from "./agentSelection.ts";
export {
  isGenericPlatformError,
  projectCreationOutcome,
  type ZeropsProjectCreation,
} from "./projectCreation.ts";
export {
  derivePublicRouteOffers,
  derivePublicRoutes,
  isPlatformSubdomain,
  type ZeropsPublicRoute,
  type ZeropsRouteOffer,
} from "./publicRoutes.ts";
export {
  summarizeEnvironmentServices,
  type ZeropsEnvironmentServices,
} from "./environmentSummary.ts";
export type { BirthAgent, BirthIntent } from "./birthIntent.ts";
export { assignCandidateMateTints, mateShapeOf, newMateTint } from "./mateTints.ts";
export {
  resolvePrimaryConversation,
  type ZeropsConversationCandidate,
} from "@t3tools/shared/primaryConversation";
export { defaultAgentForRole, type EnvironmentRecipeChoice } from "./createEnvironment.ts";
export {
  activityPlaces,
  activityRanking,
  buildCanonicalGroupTree,
  inActivityOrder,
  type CanonicalGroupTreeView,
} from "./groupTree.ts";
export { rankZeropsCandidateForListing } from "./listingOrder.ts";
export {
  groupWithoutMate,
  hasMate,
  mateEnvironmentsEmptyReason,
  PROJECT_GOING_STATUSES,
  projectDeleteOffered,
  selectMateEnvironments,
} from "./mateEnvironments.ts";
export { generateBotName } from "./bots.ts";
export {
  checkoutLabel,
  checkoutPathFor,
  conversationCodeFolder,
  ZEROPS_WORKSPACE_ROOT,
  gitCheckoutHostnames,
  gitEmptyLine,
  gitActionAllowed,
  gitBlock,
  GIT_UNREADABLE_LINE,
  mateChangeIn,
  NO_REPOSITORY_LINE,
  leaseOfRepository,
  threadCheckoutHostnames,
  type CheckoutLease,
  type GitBlock,
  type GitChangedFile,
  type GitCheckoutState,
} from "./gitTab.ts";
export {
  bareChangeNumbers,
  changeOfNumber,
  changeRunMessage,
  changesByNumber,
  linkedChanges,
  namedChangeNumbers,
  type ChangesByNumber,
} from "./changeLinks.ts";
export { changeNoticeRows, previewBuildFailure, type ChangeNoticeRow } from "./changeNotices.ts";
export {
  PHASE_WORDS,
  WORK_STATE_WORDS,
  WORK_GROUP_WORDS,
  WORK_EMPTY_WORDS,
  WORK_PLACE_WORDS,
  WORK_COUNT_WORDS,
  WORK_CONVERSATION_WORDS,
  WORK_BATCH_WORDS,
  WORK_PRESS_WORDS,
  workStateWords,
  workActivityWords,
  workReleaseReason,
  workStandingActivity,
  workStepWords,
  workWords,
} from "./phaseWords.ts";
export { knownWorkState, type WorkState } from "./phaseWords.ts";
export { works } from "./work/works.ts";
export {
  changeAcceptedWords,
  changeCheckingWords,
  changeStatus,
  changeMerger,
  changeNextActor,
  changePastActor,
  changeStageDeployment,
  stageBuildStatus,
  previewBuildTitle,
  previewReplacementNote,
  type ChangePlacement,
  type ChangeStatus,
  type StandingReader,
} from "./changeStatus.ts";
export {
  changeHistory,
  changeLiveRelease,
  stageDidNotTakeWords,
  type ChangeHistoryInput,
  type ChangeHistoryStep,
  type ChangeLiveRelease,
} from "./changeHistory.ts";
export {
  zeropsAccountDisplay,
  zeropsInitials,
  type ZeropsAccountDisplay,
} from "./accountDisplay.ts";
export {
  MANAGED_WORDS,
  RUNTIME_WORDS,
  serviceTypeWords,
  typeWord,
  type VaultServiceKind,
} from "./serviceTypeWords.ts";
export {
  changeLineTone,
  changeNextWords,
  READER_MOVE_WORD,
  changeNoticeWords,
  changeStandingLine,
  changeStandingWords,
  canViewChange,
  flowStandingLine,
  mateStandingRows,
  mateStandingStrip,
  mateStartQuestion,
  mateStartingFrom,
  newerWorkTitle,
  previewNotYetWords,
  standingWords,
  startCandidateStanding,
  type ChangeStandingLine,
  type MateStandingLine,
  type MateStandingStrip,
  type MateStartQuestion,
  type MateStartingFrom,
} from "./mateNextStep.ts";
export {
  waitingHead,
  waitingTone,
  type WaitingHead,
  type WaitingPress,
  type WaitingThing,
  type WaitingTone,
} from "./waitingHead.ts";
export {
  draftChatWorking,
  mateWorkLine,
  mateWorkRows,
  mateWorkStandingRows,
  type MateWorkRows,
} from "./mateWork.ts";
export {
  SEND_TAKEN_LABEL,
  SENDING_TAKEN_WORDS,
  STRANDED_TAKE_WORDS,
  strandedTakes,
  takeLandsIn,
  takeMainOf,
  takenBriefOf,
  takenBriefTurn,
  type TakeConversationsRead,
  type TakenBrief,
  type TakenBriefConversation,
  type TakeLanding,
  type TakenConversations,
} from "./takenConversation.ts";
export {
  mateArriving,
  mateArrivingUntil,
  matePose,
  matePoseOf,
  type MateLife,
  type MatePoseFacts,
} from "./matePose.ts";
export {
  compareForRelease,
  flowReleaseOf,
  releaseRunBy,
  nameStopByRelease,
  releaseEntries,
  releaseInFlight,
  releaseInFlightReason,
  releaseLanding,
  RELEASE_CHECKING,
  releaseCandidate,
  RELEASE_NO_PRODUCTION,
  RELEASE_NOTHING_MERGED,
  RELEASE_NOTHING_NEW_ON_MAIN,
  type ReleaseComparison,
  type ReleaseEntry,
  type ReleaseGate,
  releaseRow,
  releaseStalled,
  type ReleaseStall,
  rolledBackTo,
  shortCommit,
  type FlowRelease,
  type FlowReleaseRow,
} from "./release.ts";

export {
  releaseVersionField,
  releaseVersionSuggestions,
  type ReleaseVersionSuggestion,
} from "./releaseVersion.ts";
export {
  appRecipeOf,
  deployWord,
  canonicalEnvironmentRowInputsOf,
  canonicalGroupStopsOf,
  type CanonicalGroupEnvironmentRowInput,
  type CanonicalGroupStops,
  releaseDeploys,
  type AppRecipe,
  type GroupEnvironmentRowInput,
  type GroupStopProject,
  type ReleaseCreation,
  type ReleaseCreationFailure,
  type ReleaseDeployFailure,
} from "./groupDeploys.ts";
export {
  groupHistory,
  historyAge,
  historyEarlier,
  historyLine,
  historyNote,
  releaseTagsByCommit,
  type HistoryEntry,
} from "./groupHistory.ts";
export {
  releaseCarriedToggleLabel,
  releaseDescription,
  rolledBackDescription,
} from "./releaseCarried.ts";
export {
  carriedReads,
  compareReadKey,
  gitProductionRuns,
  movedCommits,
  movedCount,
  releaseReads,
  rollbackReads,
  rollbackServices,
  productionRuns,
  type CompareRead,
  type CompareReads,
  type Moved,
  type MovedCommits,
  type ProductionRun,
} from "./releaseCompare.ts";
export {
  carriedByRecords,
  carriedMoved,
  outsideMoved,
  rollbackFromHistories,
} from "./releaseRecorded.ts";
export {
  groupFlow,
  placeAddresses,
  OUTSIDE_MATE,
  OUTSIDE_MATE_MEANS,
  PRODUCTION_DEPLOYING,
  PRODUCTION_OUTSIDE_MATE,
  STAGE_SETTING_UP,
  stageFirstDeploy,
  type GroupFlow,
  type GroupFlowComing,
  type GroupFlowInput,
  type GroupFlowMate,
  type GroupFlowAddress,
  type GroupFlowPreview,
  type GroupFlowProduction,
  type GroupFlowStop,
  type GroupFlowStopState,
  type GroupNextStepKind,
} from "./groupFlow.ts";
export {
  addressComing,
  comingLine,
  firstDeployLine,
  firstDeployTone,
  listedStopComing,
  stopServes,
  type FirstDeploy,
  type PlatformService,
  type ListedStop,
  type StopComing,
} from "./stopComing.ts";
export {
  changeOnStage,
  stageMarks,
  stageRead,
  stageStandings,
  type ChangeStageState,
} from "./stageMarks.ts";
export {
  BUILD_PHASE_WORDS,
  BUILD_SUMMARY_WORDS,
  buildStepWords,
  buildWords,
  type BuildState,
  type BuildStep,
  type BuildWait,
  type BuildWordsInput,
} from "./buildWords.ts";
export {
  cannotTellWhatRuns,
  changesCountWords,
  mateWaitsOnOwner,
  releaseWaitsOnViewer,
  serviceNames,
  viewerOwnsMate,
  type MateWhose,
} from "./projectAttention.ts";
export {
  changeAskLabel,
  changeHandedPrompt,
  conversationRows,
  type ConversationReader,
  type ConversationRow,
} from "./changeConversation.ts";
export {
  REVIEW_LABEL,
  RELEASE_ESTIMATE_MS,
  RELEASE_READING,
  RELEASE_READING_LATE,
  RELEASE_READING_WORKING,
  RELEASE_TAKES,
  REVIEW_RELEASE_LABEL,
  crewTaskReview,
  releaseReview,
  gitRemoteExpiry,
  reviewAge,
  rollbackReview,
  type ReleaseOutcome,
  type ReleaseReplaces,
  type ReviewPress,
  type ReviewPrimary,
  type ReviewVerdict,
} from "./reviewVerdict.ts";
export {
  holdReleaseFacts,
  releaseFacts,
  releaseFailure,
  releaseFailureOf,
  releaseFollows,
  releaseOutcomeOf,
  releaseStageMarks,
  releaseStep,
  releaseSteps,
  rollbackOnItsWay,
  type ReleaseFacts,
  type ReleaseFailure,
  type ReleaseFailureReads,
} from "./releaseFacts.ts";
export {
  addressAt,
  addressAtUrl,
  appAddresses,
  addressGroups,
  addressMatesInOrder,
  addressPlaces,
  appPlaceStops,
  appPlaceVersions,
  draftAddressLine,
  firstAddress,
  mateAddressSites,
  offered,
  readsAddressCopies,
  reviewAddresses,
  type AddressKind,
  type AddressPlace,
  type Answers,
  type AppAddress,
  type AppAddressesInput,
  type AppPlaceAddressRead,
  type AppPlaceVersion,
  type MateAddressFacts,
  type MateAddressSite,
  type VersionsFrom,
} from "./appAddresses.ts";
export { crewCopyAddress, crewCopyAddresses } from "./addressCopies.ts";
export { runVersionSite, versionRunLabel, type RunVersionLabel } from "./addressRunning.ts";
export { addressOpenTarget } from "./addressOpen.ts";
export { releaseCreationsFailed, releaseEndedEvents } from "./releaseEnded.ts";
export { formatRunClock } from "./runClock.ts";
export {
  changeCommitRows,
  changeReadoutOfCompare,
  changeReadoutOfRecord,
  type ChangeReadout,
  type ChangeReadoutCommit,
} from "./changeReadout.ts";
export { changeFileParts, parseChangeDiff, type ChangeDiffFile } from "./changeDiff.ts";
export { changeFileDiffState, type ChangeFileDiffState } from "./changeFileDiff.ts";
export {
  servedAddressAdvice,
  servedAddressNote,
  servedPlaces,
  servedUrls,
  type ServedPlace,
} from "./servedAddresses.ts";
export {
  changeKindTag,
  displayChangeTitle,
  flowChange,
  flowAppChanges,
  flowChanges,
  flowNavigationChange,
  flowVerbKey,
  flowVerbLabel,
  pullRequestsByMate,
  agentLastSpokeAt,
  agentNotesFor,
  agentTurnNotes,
  productionTurnNotes,
  releaseEndedWords,
  productionRelease,
  changeLandedEvents,
  type ChangeLandedEvent,
  type ProductionLive,
  type ReleaseEndedEvent,
  type ReleaseContentsSummary,
  releaseContentsSummary,
  type FlowPullRequest,
  type FlowVerb,
} from "./projectFlow.ts";
export {
  actOnBasePress,
  baseRepairWords,
  changeReviewActions,
  changeReviewReceipt,
  reviewChangeVersion,
  type ReviewAction,
} from "./changeAct.ts";
export {
  applicationLadder,
  ASK_TO_MERGE,
  changePressWords,
  changeUsesGithub,
  PREVIEW_BUILD_MAY_FINISH,
  type ApplicationLadder,
} from "./applicationLadder.ts";
export {
  mateDot,
  mateLineWords,
  currentWorkLine,
  standingBroke,
  type MateLineStanding,
} from "./mateLine.ts";
export {
  baseNote,
  baseNoteLines,
  baseNoteSummary,
  baseNoteWords,
  blockingHolds,
  changeReference,
} from "./baseNote.ts";
export {
  codeStanding,
  codeStandingOffers,
  codeStandingLine,
  codeStandingSentence,
  type CodeStanding,
  type CodeStandingOffers,
} from "./codeStanding.ts";
export {
  gitOverview,
  gitOverviewGroups,
  codeSize,
  gitChangesStatus,
  gitOverviewView,
  gitStandingNotice,
  type GitRepositoryFacts,
  type GitOverviewApp,
  type GitOverviewChange,
  type GitOverviewRepository,
} from "./gitOverview.ts";
export { resolveAddProjectVerb } from "./groupCreation.ts";
export {
  ENVIRONMENT_NOT_ADDED,
  type HeldEnvironment,
  environmentSlots,
  type EnvironmentSlotRow,
  type HalfMadeGroupEnvironment,
  productionRunsOf,
  type GroupEnvironment,
  type GroupEnvironmentTier,
  applicationEnvironments,
  listedEnvironmentsOf,
  putLiveHasChange,
  type ApplicationEnvironmentFacts,
} from "./groupEnvironments.ts";
export {
  deployedCommit,
  deployedVersion,
  canonicalEnvironmentRow,
  type CanonicalEnvironmentRow,
  type DeployedVersion,
  type EnvironmentRow,
  type EnvironmentServiceState,
  type GroupRowTone,
  productionProjectOf,
  zeropsProjectOf,
} from "./groupRows.ts";
export { sameCommit } from "./versionName.ts";

export {
  gitCiLine,
  gitRequiredChecks,
  gitDeliveryOf,
  type GitDelivery,
  type GitDeliveryEnvironment,
  type GitRepositoryDelivery,
} from "./gitDelivery.ts";

export {
  acceptedVersionOfRun,
  isVersionRun,
  versionRunsOf,
  runVersionOffer,
  runDialog,
  runHolderStop,
  runWarnings,
  RUN_PHASES,
  type AcceptedRunVersion,
  type RunDialog,
  type RunDialogEvent,
  type RunPhase,
  type RunVersionOffer,
  type RunWarning,
  type VersionRunTarget,
} from "./runVersion.ts";
