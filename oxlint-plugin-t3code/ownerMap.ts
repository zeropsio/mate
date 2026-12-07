/**
 * The raw data a fact is derived from. A module that reads it derives the fact, whatever its own
 * names are, so only the reader may read it.
 */
export interface OwnerInputs {
  /** The one module that reads these inputs: one of the row's owners. */
  readonly reader: string;
  /** Data families read by `fact(family, id)` and family indexes read by `index(name, key)`. */
  readonly families?: ReadonlyArray<string>;
  /** Fields as `<record>.<field>`: a static read of `<field>` reads the input. */
  readonly fields?: ReadonlyArray<string>;
}

export interface OwnerRow {
  readonly concept: string;
  readonly owner: readonly [string, ...string[]];
  /** Named exports or member names qualified by their exported interface. */
  readonly answer: ReadonlyArray<string>;
  readonly derive: ReadonlyArray<string>;
  /** Legacy, private or external derivations the lint rule keeps out of consumers. */
  readonly restricted?: ReadonlyArray<string>;
  readonly inputs?: OwnerInputs;
  readonly wireTypes?: ReadonlyArray<string>;
  readonly words?: ReadonlyArray<string>;
  readonly read?: string;
}

const RUNTIME = "packages/client-runtime/src/zerops";
const PROJECTIONS = "packages/client-runtime/src/data/projections";
const SHARED = "packages/shared/src";
const WEB = "apps/web/src";

export const OWNER_MAP: ReadonlyArray<OwnerRow> = [
  {
    concept: "work state words",
    owner: [`${RUNTIME}/work/workStep.ts`, `${RUNTIME}/phaseWords.ts`],
    answer: ["workStep", "WORK_CELLS"],
    derive: [],
    restricted: ["standingRow", "phraseKey", "changeStatus", "standingWords", "TASK_STATUS_WORDS"],
    inputs: {
      reader: `${RUNTIME}/work/workStep.ts`,
      fields: [
        "HqChange.state",
        "HqChange.adding",
        "HqChange.mergeAsk",
        "HqChange.mergeRoute",
        "HqChange.checksGivenUp",
      ],
    },
    wireTypes: [
      "ChangeLink",
      "ChangeMetadataResponse",
      "HqAppTask",
      "HqChange",
      "HqChangeComment",
      "HqMateWork",
      "HqNavigationChange",
      "HqNavigationMateTask",
      "HqPullRequest",
      "HqTaskProgress",
      "HqWorkAsk",
    ],
    words: [
      "In progress",
      "In review",
      "Merged",
      "Live",
      "Draft",
      "Preview",
      "Stage",
      "Production",
    ],
  },
  {
    concept: "release failure",
    owner: [
      `${PROJECTIONS}/projectFlow.ts`,
      `${RUNTIME}/releaseFacts.ts`,
      `${RUNTIME}/releaseCarried.ts`,
      `${RUNTIME}/work/placeLine.ts`,
      `${RUNTIME}/release.ts`,
    ],
    answer: [
      "projectFlow",
      "productionStanding",
      "releaseFacts",
      "releaseFailureIsOver",
      "releaseFailureLine",
      "releaseStep",
      "releaseWord",
      "rollBackTags",
      "rollBackTarget",
    ],
    derive: ["releaseFailureOf", "releaseFailure"],
    restricted: ["releaseFailureWords"],
    inputs: {
      reader: `${RUNTIME}/releaseFacts.ts`,
      fields: ["ProjectFlowRow.rollBack", "ReleaseRollout.leftOut"],
    },
    wireTypes: [
      "CompareCommit",
      "CompareResponse",
      "ProductionShape",
      "Release",
      "ReleaseHistory",
      "ReleaseServicePlan",
      "ReleaseVaultGap",
    ],
    read: "projectFlow's releaseFailure, productionStanding, releaseFacts, releaseFailureIsOver, releaseFailureLine, releaseStep, or releaseWord",
  },
  {
    concept: "release steps",
    owner: [`${RUNTIME}/work/releaseSteps.ts`],
    answer: ["releaseStepFacts", "releaseMeterOf", "releaseJobsOf"],
    derive: [],
    restricted: ["releaseSteps"],
    read: "`releaseStepFacts` or `releaseMeterOf` from `@t3tools/client-runtime/zerops/work/releaseSteps`",
  },
  {
    concept: "role answers",
    owner: [
      `${RUNTIME}/teamRoles.ts`,
      `${SHARED}/zeropsPermissions.ts`,
      `${SHARED}/zeropsRoles.ts`,
      `${SHARED}/mateReach.ts`,
    ],
    answer: ["viewerOffers", "teamActions", "mateReach"],
    derive: ["roleAtLeast"],
    inputs: { reader: `${RUNTIME}/teamRoles.ts`, fields: ["ClientUser.roleCode"] },
    wireTypes: ["HqMoveRefusals", "HqMoveTo"],
  },
  {
    concept: "browser-stored state",
    owner: [`${WEB}/lib/storedState.ts`],
    answer: ["storedStore", "storedValue"],
    derive: [],
    restricted: ["createJSONStorage", "getLocalStorageItem", "useLocalStorage"],
  },
  {
    concept: "agent and Mate sign-in standing",
    owner: [
      `${RUNTIME}/agentLogin.ts`,
      `${RUNTIME}/mateSignIn.ts`,
      `${PROJECTIONS}/mateSignIn.ts`,
      `${SHARED}/mateSignInAnswer.ts`,
      "apps/server/src/zerops/hqOverview/mateOverviewFeed.ts",
    ],
    answer: [
      "agentSignInStanding",
      "mateSignInStanding",
      "mateSignIn",
      "zeropsAgentUnavailableReason",
      "zeropsLoginUnavailableReason",
    ],
    derive: ["signInIdentity"],
    inputs: { reader: `${PROJECTIONS}/mateSignIn.ts`, fields: ["OverviewLogins.signedInNow"] },
    wireTypes: ["OverviewLogins"],
  },
  {
    concept: "Mate server compatibility",
    owner: [
      `${RUNTIME}/serverCompatibility.ts`,
      "apps/server/src/environment/ServerEnvironment.ts",
    ],
    answer: ["mateServerCompatibility", "MINIMUM_MATE_SERVER_VERSION"],
    derive: [],
    restricted: ["makeServerEnvironmentCapabilities"],
  },
  {
    concept: "Mate activity and face",
    owner: [`${PROJECTIONS}/mateActivity.ts`, `${PROJECTIONS}/agentActivity.ts`],
    answer: [
      "projectMateActivity",
      "createMateActivityReaders",
      "activityMomentOf",
      "activityOfNow",
      "agentActivitySnippet",
      "mateAwake",
      "mateFaceOf",
      "menuFaceOf",
      "rowAgentActivity",
      "threadAgentActivity",
    ],
    derive: [],
    wireTypes: ["MateLiveView"],
    read: "`projectMateActivity`, `threadAgentActivity`, `rowAgentActivity`, or `mateFaceOf` from `@t3tools/client-runtime/data`",
  },
  {
    concept: "Mate status and its words",
    owner: [`${PROJECTIONS}/mateStatus.ts`],
    answer: [
      "mateStatusOf",
      "mateStatusWords",
      "mateStateChip",
      "mateComingChip",
      "mateConnection",
      "mateStateMark",
      "mateFailureWords",
      "mateStoppedLine",
      "mateOutOfCredit",
      "usageLimitWords",
      "limitName",
      "mateRestartWords",
      "MATE_STOP_WORDS",
    ],
    derive: [],
    restricted: [
      "MateStatusAsk",
      "answerCause",
      "mateNotice",
      "mateChangeChip",
      "windowWords",
      "OPERATION_LABELS",
      "WORK_FAILURE_WORDS",
    ],
    words: [
      "Work stopped",
      "Needs sign-in",
      "Waiting for an answer",
      "Needs an answer",
      "Needs a value",
      "Setup stopped",
      "Being made",
      "Move stopped",
      "Delete failed",
      "Restart failed",
      "Hand over failed",
      "Updating settings…",
    ],
    read: "`mateStatusOf`, `mateStatusWords` or `mateStateChip` from `@t3tools/client-runtime/data/mateStatus`",
  },
  {
    concept: "crew run standing",
    owner: [`${RUNTIME}/crew/crewRunStanding.ts`],
    answer: ["crewRunStanding"],
    derive: [],
    inputs: { reader: `${RUNTIME}/crew/crewRunStanding.ts`, fields: ["CrewDigest.needsYou"] },
    wireTypes: ["CrewDigest"],
  },
  {
    concept: "open Mate route",
    owner: [`${WEB}/threadRoutes.ts`, `${WEB}/routes/-environmentTargets.ts`],
    answer: ["useOpenMate", "useOpenMateFromRouter", "resolveThreadRouteRef"],
    derive: ["selectOpenMatePathname", "matchOpenMateRoute", "resolveOpenMateConversation"],
    restricted: ["openMenuMate", "useRouteMateProject"],
    wireTypes: ["HqChatLink"],
    read: "`useOpenMate` from `threadRoutes.ts`",
  },
  {
    concept: "addresses and place names",
    owner: [
      `${PROJECTIONS}/applicationPlaces.ts`,
      `${RUNTIME}/publicRoutes.ts`,
      `${RUNTIME}/appAddresses.ts`,
      `${RUNTIME}/work/placeLine.ts`,
    ],
    answer: [
      "applicationPlaces",
      "projectAddresses",
      "appAddresses",
      "placeLine",
      "environmentTitle",
      "placeLineAddress",
      "putLiveAddress",
    ],
    derive: [],
    restricted: ["placeTitle", "derivePublicRoutes", "publicAccess", "placeAddresses"],
    inputs: {
      reader: `${PROJECTIONS}/applicationPlaces.ts`,
      families: ["publicRouting", "routingProject", "publicPortRouting", "portRoutingProject"],
      fields: ["service.subdomainAccess"],
    },
    wireTypes: [
      "HqEnvironmentTarget",
      "HqHiddenEnvironment",
      "HqNavigationEnvironment",
      "HqOutsideEnvironment",
      "RecipeTierResponse",
    ],
  },
  {
    concept: "spend",
    owner: [`${PROJECTIONS}/projectSpend.ts`],
    answer: [
      "computeSpend",
      "spendState",
      "joinSpend",
      "spendSplit",
      "spendPartsOf",
      "automatedSpendByMate",
      "monthSpend",
      "usageCostsHidden",
    ],
    derive: [],
    restricted: [
      "spendLine",
      "spendMeter",
      "automatedBudget",
      "spendProjectIds",
      "tokenSpendByDay",
    ],
    inputs: {
      reader: `${PROJECTIONS}/projectSpend.ts`,
      fields: [
        "UsageReportGroup.costUsdNanos",
        "HqTaskLimitsView.spentThisMonthUsd",
        "HqTaskLimitsView.monthlyBudgetUsd",
      ],
    },
    read: "`spendState`, `automatedSpendByMate` or `monthSpend` from `@t3tools/client-runtime/data`",
  },
  {
    concept: "HQ Settings read hosts",
    owner: [
      "packages/client-runtime/src/data/adapters/hqSettingsReads.ts",
      "packages/client-runtime/src/data/adapters/hqSettingsReadHosts.ts",
      `${WEB}/zerops/accountSettingsReads.ts`,
    ],
    answer: [
      "makeSettingsReads",
      "makeAccountSettingsReads",
      "SettingsReadScope.settingsReadHost",
      "useSettingsReadHost",
    ],
    derive: ["makeSettingsReadHosts"],
    restricted: ["hostFor"],
    wireTypes: [
      "HqActivityActor",
      "HqActivityEntry",
      "HqAiKeyView",
      "HqAutomaticSteps",
      "HqChannelView",
      "HqDiscordView",
      "HqDraftMode",
      "HqGitAdoption",
      "HqGithubApp",
      "HqGithubManifestView",
      "HqGithubReadInstallation",
      "HqGithubView",
      "HqIntakeView",
      "HqNavigationIntake",
      "HqNewWorkStart",
      "HqRemoteProbe",
      "HqRepoGovernance",
      "HqScheduleRule",
      "HqScheduleView",
      "HqSlackChannels",
      "HqSlackView",
      "HqTakeOverItem",
      "HqTakeOverStarted",
      "HqTaskLimitsView",
      "HqTokenCiAccess",
      "HqWebhookView",
      "RepoListEntry",
    ],
    read: "`useSettingsReadHost` from `accountSettingsReads.ts` or the account's `settingsReadHost`",
  },
  {
    concept: "Stage standing",
    owner: [`${PROJECTIONS}/stageStanding.ts`],
    answer: [
      "stageStanding",
      "workStageStanding",
      "stageCoversRelease",
      "stageStandings",
      "stageRead",
      "stageMarks",
    ],
    derive: [],
    restricted: ["applicationStage", "mergedStageStanding", "stageStandingAt", "releaseStageMarks"],
    inputs: { reader: `${PROJECTIONS}/stageStanding.ts`, fields: ["HqChange.stands"] },
    wireTypes: ["HqDeployAnswer", "HqPreview", "HqPushNavigationJob", "StopBuildPin"],
  },
  {
    concept: "tab shown",
    owner: [
      `${WEB}/zerops/browserSignals.ts`,
      `${WEB}/zerops/tabVisibility.ts`,
      `${RUNTIME}/knowledge/signals.ts`,
    ],
    answer: [
      "browserPlatformSignals",
      "isTabShown",
      "subscribeTabShown",
      "useTabShown",
      "whenShown",
    ],
    derive: ["makePlatformSignals", "makeTabVisibility"],
    words: ["visibilitychange"],
  },
  {
    concept: "time words",
    owner: [`${SHARED}/timeWords.ts`],
    answer: ["agoWords", "compactAgoParts", "elapsedWords"],
    derive: [],
    restricted: [
      "formatDuration",
      "formatElapsedDurationLabel",
      "formatRelativeTime",
      "formatRelativeTimeLabel",
    ],
  },
  {
    concept: "work title",
    owner: [`${PROJECTIONS}/appWork.ts`, `${RUNTIME}/work/workTitle.ts`],
    answer: ["appWork", "workTitleOf"],
    derive: [],
    restricted: ["changeTitle", "displayChangeTitle"],
    read: "the Work title from HQ in appWork",
  },
  {
    concept: "readiness",
    owner: [`${PROJECTIONS}/mateArrival.ts`, `${PROJECTIONS}/firstBuild.ts`],
    answer: ["mateArrival", "mateNoticeDecision"],
    derive: [
      "mateComing",
      "mateComingPage",
      "arrivalHoldsThrough",
      "arrivalAwaitsAnswer",
      "mateArrivalShown",
      "firstBuildState",
      "recoveryNotice",
    ],
    restricted: ["arrivalLinkHolds", "firstBuildTargets", "firstBuildsOf"],
    wireTypes: ["HqOperationFailure", "HqProblem"],
  },
  {
    concept: "thread status",
    owner: [
      `${RUNTIME}/statusWords.ts`,
      `${RUNTIME}/statusPresentation.ts`,
      `${SHARED}/threadStatus.ts`,
    ],
    answer: ["resolveThreadStatus", "statusLabel", "awarenessPhaseStatusLabel"],
    derive: [],
    inputs: {
      reader: `${SHARED}/threadStatus.ts`,
      fields: [
        "OrchestrationSession.interruption",
        "ThreadStatusFields.hasPendingApprovals",
        "ThreadStatusFields.hasPendingUserInput",
        "ThreadStatusFields.backgroundLiveness",
        "ThreadStatusFields.hasActionableProposedPlan",
      ],
    },
    wireTypes: ["ThreadDigest"],
  },
  {
    concept: "version labels",
    owner: [
      `${RUNTIME}/placeVersion.ts`,
      `${RUNTIME}/versionName.ts`,
      `${PROJECTIONS}/stopWork.ts`,
    ],
    answer: [
      "placeVersion",
      "placeVersionLines",
      "placeVersionParts",
      "versionNameLabel",
      "parseVersionName",
    ],
    derive: [],
    restricted: [
      "activeStopVersion",
      "stageAddressVersion",
      "stageVersionChange",
      "appPlaceVersions",
      "versionText",
    ],
    inputs: { reader: `${PROJECTIONS}/stopWork.ts`, families: ["version", "active"] },
  },
  {
    concept: "Mate status",
    owner: [`${RUNTIME}/mateState.ts`],
    answer: ["mateState"],
    derive: [],
    inputs: {
      reader: `${RUNTIME}/mateState.ts`,
      fields: ["MateFacts.deletionGoing", "MateFacts.placementKnown"],
    },
  },
  {
    concept: "waiting for you",
    owner: [`${WEB}/zerops/waiting.logic.ts`],
    answer: ["needsYouList", "waitingCountWords"],
    derive: [],
    inputs: {
      reader: `${WEB}/zerops/waiting.logic.ts`,
      fields: ["WaitingMate.signInNeed", "WaitingMate.reviewCounts"],
    },
  },
];

export const WIRE_TYPES = OWNER_MAP.flatMap((row) => row.wireTypes ?? []);
