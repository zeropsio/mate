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
  readonly read?: string;
  readonly copy?: OwnedCopy;
}

/** Words only the row's owners write: a client source repeating them derives the answer again. */
export interface OwnedCopy {
  /** Phrases matched against the source text of each string, template and JSX text. */
  readonly phrases: ReadonlyArray<RegExp>;
  /** Presenters that render the owner's sentence: a `sentence` they write as a literal is a copy. */
  readonly presenters?: RegExp;
}

const RUNTIME = "packages/client-runtime/src/zerops";
const PROJECTIONS = "packages/client-runtime/src/data/projections";
const SHARED = "packages/shared/src";
const WEB = "apps/web/src";

/**
 * An object a surface asks for finished answers (`docs/internals/zerops/data-layer.md`, "Where a
 * fact lives"): its one directory, whose `index.ts` is the door, the only module a surface may
 * import from the account store.
 */
export interface ObjectRow {
  readonly object: string;
  readonly directory: string;
  /**
   * What only the directory reads from the store: a family read by `read.fact(family, id)` or
   * `read.index(family, key)`, or `family/record` for one record kind of a family keyed
   * `<owner id>/<record>`.
   */
  readonly families: ReadonlyArray<string>;
}

/** The objects, in the catalogue's order. A row's directory exists once its first door export lands. */
export const OBJECTS: ReadonlyArray<ObjectRow> = [
  {
    object: "project",
    directory: `${PROJECTIONS}/project`,
    families: ["hqAppDetail/repos", "hqAppDetail/recipe:"],
  },
  {
    object: "Mate",
    directory: `${PROJECTIONS}/mate`,
    families: ["hqMate", "hqMateReport", "mateLink", "mateAttention", "mateUpdateAvailability"],
  },
  { object: "place", directory: `${PROJECTIONS}/place`, families: ["placeSpend"] },
  { object: "work", directory: `${PROJECTIONS}/work`, families: [] },
  { object: "reader", directory: `${PROJECTIONS}/viewer`, families: [] },
];

/**
 * The exports a surface may use besides the doors, by name, each in the module that defines it:
 * the read, the session and the verbs that run an operation or navigate and return no reading.
 * Every other export of these modules is a raw name. The list does not grow.
 */
export interface FreeName {
  readonly kind: "read" | "session" | "verb";
  readonly module: string;
  readonly names: ReadonlyArray<string>;
}

export const FREE_NAMES: ReadonlyArray<FreeName> = [
  { kind: "read", module: `${WEB}/zerops/accountData.ts`, names: ["useProjection"] },
  { kind: "session", module: `${WEB}/zerops/sessionContext.ts`, names: ["useZeropsSession"] },
  {
    kind: "session",
    module: "apps/mobile/src/features/zerops/ZeropsSessionProvider.tsx",
    names: ["useZeropsSession"],
  },
  { kind: "session", module: `${WEB}/zerops/accountData.ts`, names: ["useAccountOrgId"] },
  {
    kind: "session",
    module: `${WEB}/zerops/accountEnvironments.ts`,
    names: ["useTryMateAgain"],
  },
  {
    kind: "verb",
    module: `${WEB}/zerops/accountEnvironments.ts`,
    names: ["useConnectMate", "useMateCommand"],
  },
  { kind: "verb", module: `${WEB}/threadRoutes.ts`, names: ["useOpenMate"] },
  { kind: "verb", module: `${WEB}/zerops/useOpenMate.ts`, names: ["useOpenMate"] },
];

export const OWNER_MAP: ReadonlyArray<OwnerRow> = [
  {
    concept: "work state words",
    owner: [`${RUNTIME}/work/workStep.ts`, `${RUNTIME}/phaseWords.ts`],
    answer: ["workStep", "WORK_CELLS", "workBuildFailed", "withWorkBuilds"],
    derive: [],
    inputs: {
      reader: `${RUNTIME}/work/workStep.ts`,
      fields: [
        "HqChange.state",
        "HqChange.adding",
        "HqChange.mergeAsk",
        "HqChange.mergeRoute",
        "HqChange.checksGivenUp",
        // Which of a work's builds failed: its step and its card's mark say whether it failed.
        "HqWorkRow.failed",
        // HQ's standing of a change, on its record or its Work row: its step and its card's mark
        // say where it stands.
        "HqChange.standing",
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
  },
  {
    concept: "application flow",
    owner: [`${PROJECTIONS}/applicationFlow.ts`, `${WEB}/zerops/applicationFlow.ts`],
    answer: [
      "applicationFlow",
      "ApplicationFlow",
      "UNREAD_APPLICATION_FLOW",
      "applicationFlowAtom",
      "shownApplicationFlowsAtom",
    ],
    derive: [],
    read: "`applicationFlowAtom` or `shownApplicationFlowsAtom` from `zerops/applicationFlow.ts`",
  },
  {
    concept: "place line",
    owner: [`${PROJECTIONS}/place/placeLine.ts`, `${WEB}/zerops/applicationFlow.ts`],
    answer: [
      "chipWords",
      "PlaceLineRead",
      "PlaceLineFacts",
      "ProductionChip",
      "ChipLabel",
      "ChipState",
      "StopServing",
      "ReleasesAnswer",
      "applicationPlaceFacts",
      "UNREAD_PLACE_LINE",
      "placeLineAtom",
      "shownPlaceLinesAtom",
    ],
    derive: [],
    read: "`placeLineAtom` or `shownPlaceLinesAtom` from `zerops/applicationFlow.ts`",
  },
  {
    concept: "place rows",
    owner: [`${PROJECTIONS}/place/placeRows.ts`, `${WEB}/zerops/applicationFlow.ts`],
    answer: [
      "PlaceRowsRead",
      "PlaceRowRead",
      "PlaceRowAction",
      "PlaceRowAddress",
      "PlaceRowChange",
      "PlaceStateWord",
      "StateTone",
      "placeRowsAtom",
    ],
    derive: [],
    read: "`placeRowsAtom` from `zerops/applicationFlow.ts`",
  },
  {
    concept: "mate cards",
    owner: [`${PROJECTIONS}/mate/mateCard.ts`, `${PROJECTIONS}/work/index.ts`],
    answer: [
      "MateCardRead",
      "MateCardsRead",
      "MateCardState",
      "MateFix",
      "mateCards",
      "mateCardState",
      "mateWhose",
      "colleaguesMate",
    ],
    derive: [],
    read: "`mateCards` from the work door, joined with a Mate's `canWork` through `mateCardState`",
  },
  {
    concept: "dev work",
    owner: [
      `${PROJECTIONS}/work/devWork.ts`,
      `${PROJECTIONS}/work/index.ts`,
      `${WEB}/components/zerops/system/useProjectDevWork.ts`,
    ],
    answer: [
      "useProjectDevWork",
      "DevWorkRead",
      "DevDraft",
      "DevPreview",
      "DevHost",
      "DevWorkMate",
      "DevWorkFacts",
      "DevState",
      "DEV_WORK_WORDS",
      "devWork",
      "devWorkOf",
    ],
    derive: [],
    read: "`devWork` from the work door, joined with the application's addresses through `devWorkOf`",
  },
  {
    concept: "project tab marks",
    owner: [`${PROJECTIONS}/project/projectTabMarks.ts`, `${WEB}/zerops/applicationFlow.ts`],
    answer: ["ProjectTabMarks", "TabMark", "projectTabMarksAtom"],
    derive: [],
    read: "`projectTabMarksAtom` from `zerops/applicationFlow.ts`",
  },
  {
    concept: "project step",
    owner: [`${PROJECTIONS}/project/projectStep.ts`, `${WEB}/zerops/applicationFlow.ts`],
    answer: [
      "ProjectStep",
      "ProjectStepRead",
      "ProjectStepTarget",
      "ProjectStepProblem",
      "projectStepAtom",
      "projectStepFixed",
    ],
    derive: [],
    read: "`projectStepAtom` from `zerops/applicationFlow.ts`, joined with the reader's fixing Mate through `projectStepFixed`",
  },
  {
    concept: "repository lines",
    owner: [
      `${PROJECTIONS}/project/repositoryLines.ts`,
      `${PROJECTIONS}/project/index.ts`,
      `${WEB}/components/settingsNext/code/code.logic.ts`,
    ],
    answer: [
      "codeRowLine",
      "RepositoryLinesRead",
      "RepositoryLine",
      "RepositoryLineParts",
      "RepositoryFix",
      "RepositoryTone",
      "repositoryLines",
      "repositoryLineOf",
      "repositoriesTogether",
    ],
    derive: [],
    read: "`repositoryLines` from the project door; Code's row joins it with storage and changes through `codeRowLine`",
  },
  {
    concept: "preview wake",
    owner: [`${WEB}/components/zerops/mateBrowser/usePreviewWake.ts`],
    answer: ["usePreviewWake"],
    derive: [],
    read: "`usePreviewWake` beside the Browser: it wakes an asleep preview once it is shown, read through `previewWakeView`",
  },
  {
    concept: "project access",
    owner: [
      `${PROJECTIONS}/project/projectAccess.ts`,
      `${WEB}/components/settingsNext/access/useProjectAccess.ts`,
    ],
    answer: [
      "ProjectAccessRead",
      "ProjectAccessFacts",
      "ProjectAccessPresses",
      "projectAccessOf",
      "useProjectAccessReads",
      "useOverviewProjectAccess",
    ],
    derive: [],
    read: "`projectAccessOf` over the reads `useProjectAccessReads` holds; the Overview through `useOverviewProjectAccess`",
  },
  {
    concept: "project sites",
    owner: [`${PROJECTIONS}/project/projectSites.ts`, `${WEB}/zerops/applicationFlow.ts`],
    answer: [
      "ProjectSitesRead",
      "SitesAnswer",
      "SitesChange",
      "SitesLine",
      "SitesTag",
      "SitesTone",
      "SitesWork",
      "applicationSites",
      "shownProjectSitesAtom",
      "sitesBesideWork",
    ],
    derive: [],
    read: "`shownProjectSitesAtom` from `zerops/applicationFlow.ts`",
  },
  {
    concept: "release failure",
    owner: [
      `${PROJECTIONS}/projectFlow.ts`,
      `${PROJECTIONS}/releasesEnded.ts`,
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
    answer: ["rolloutStepsOf", "releaseMeter", "RELEASE_STEPS_AHEAD", "RolloutStep"],
    derive: [],
    restricted: ["releaseSteps"],
    read: "HQ's `ReleaseRollout.steps` through `rolloutStepsOf` or `releaseMeter` from `@t3tools/client-runtime/zerops/work/releaseSteps`",
  },
  {
    concept: "browser-stored state",
    owner: [`${WEB}/lib/storedState.ts`],
    answer: ["storedStore", "storedValue"],
    derive: [],
    restricted: ["createJSONStorage", "getLocalStorageItem", "useLocalStorage"],
  },
  {
    concept: "Mate",
    owner: [
      `${PROJECTIONS}/mate/index.ts`,
      `${PROJECTIONS}/mate/mateUp.ts`,
      `${PROJECTIONS}/mate/mateMoment.ts`,
      `${PROJECTIONS}/mate/mateName.ts`,
      `${PROJECTIONS}/mate/mateSignInAsk.ts`,
      `${PROJECTIONS}/mate/projectMates.ts`,
    ],
    answer: [
      "mateAwake",
      "zeropsContainerOf",
      "mateMomentOf",
      "placedMateName",
      "mateRow",
      "orgMateRows",
      "matePage",
      "mateSignInAsks",
      "asksViewerToSignIn",
      "projectMates",
      "projectMatesInOrder",
      "orgMateOrder",
      "projectMatesOf",
      "mateSigners",
      "readerReach",
      "readerReaches",
    ],
    derive: [],
    wireTypes: [],
    read: "`mateRow`, `orgMateRows`, `matePage`, `mateSignInAsks`, `projectMates`, `projectMatesInOrder`, `orgMateOrder`, `mateSigners` or `readerReach` from `@t3tools/client-runtime/data/projections/mate`",
  },
  {
    concept: "Mate face and line",
    owner: [
      `${WEB}/components/zerops/mateFaceLine.ts`,
      `${WEB}/components/zerops/mateFaceLine.logic.ts`,
    ],
    answer: [
      "useMateFaceLine",
      "useMateFaceViews",
      "mateFaceView",
      "mateLineOf",
      "MateFaceAsk",
      "MateFaceView",
      "MateFaceInputs",
      "MateFaceCandidate",
    ],
    derive: [],
    read: "`useMateFaceLine` or `useMateFaceViews` from `components/zerops/mateFaceLine.ts`",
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
    concept: "Mate settings address",
    owner: [`${WEB}/components/settingsNext/mates/useMateSettingsLocation.ts`],
    answer: ["useMateSettingsLocation"],
    derive: [],
    read: "`useMateSettingsLocation` from `components/settingsNext/mates/useMateSettingsLocation.ts`",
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
      `${PROJECTIONS}/place/applicationPlaces.ts`,
      `${RUNTIME}/publicRoutes.ts`,
      `${PROJECTIONS}/place/appAddresses.ts`,
      `${RUNTIME}/work/placeLine.ts`,
    ],
    answer: ["applicationPlaces", "appAddresses", "placeStandingLine", "environmentTitle"],
    derive: [],
    restricted: ["derivePublicRoutes"],
    inputs: {
      reader: `${PROJECTIONS}/place/applicationPlaces.ts`,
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
      "HqDiscordChannelView",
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
      "HqSourceHealth",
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
      "workLiveSince",
      "workStageMark",
    ],
    derive: [],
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
    answer: ["appWork", "workTitleOf", "changeWorkTitle"],
    derive: [],
    inputs: { reader: `${PROJECTIONS}/appWork.ts`, families: ["hqAppWork"] },
    read: "the Work title from HQ in appWork",
  },
  {
    concept: "Board row state",
    owner: [`${RUNTIME}/work/rowState.ts`],
    answer: [
      "changeRowState",
      "taskRowState",
      "rowStateView",
      "RowState",
      "RowStateView",
      "TaskRowFacts",
    ],
    derive: [],
    read: "`changeRowState`, `taskRowState` and `rowStateView` from `zerops/work/rowState.ts` (docs/architecture/project-board.md)",
  },
  {
    concept: "Board rows",
    owner: [
      `${PROJECTIONS}/work/boardRows.ts`,
      `${PROJECTIONS}/work/boardChanges.ts`,
      `${PROJECTIONS}/work/boardTeam.ts`,
      `${PROJECTIONS}/work/boardNeeds.ts`,
      `${PROJECTIONS}/work/boardBlockers.ts`,
      `${PROJECTIONS}/work/boardHeadings.ts`,
      `${PROJECTIONS}/work/boardProjections.ts`,
      `${PROJECTIONS}/work/index.ts`,
      `${RUNTIME}/work/boardLane.ts`,
      `${RUNTIME}/work/boardOrigin.ts`,
      `${WEB}/zerops/useBoardRows.ts`,
      `${WEB}/zerops/useAcceptAll.ts`,
    ],
    answer: [
      "boardRows",
      "boardRowsOf",
      "boardChanges",
      "boardChangesOf",
      "changeRowHolder",
      "boardTeam",
      "boardTeamOf",
      "useBoardTeam",
      "boardWhose",
      "boardWhoseOf",
      "useBoardWhose",
      "boardNeeds",
      "boardNeedsOf",
      "useBoardNeeds",
      "boardBlockers",
      "boardBlockersOf",
      "useBoardBlockers",
      "boardHeadings",
      "boardHeadingsOf",
      "useBoardHeadings",
      "HeadingPress",
      "HeadingAccept",
      "useAcceptAll",
      "AcceptAllState",
      "BoardFacts",
      "useBoardRows",
      "boardRowsById",
      "BoardOrigin",
      "laneOf",
      "isEndedLane",
      "countRecent",
      "RECENT_SHOWN",
      "LIVE_SHOWN_MS",
      "BoardChanges",
      "BoardChangesRead",
      "BoardTeamRead",
      "TeamEntry",
      "BoardWhose",
      "BoardNeedsRead",
      "NeedOnBoard",
      "BoardHeadingsRead",
      "HeadingLineView",
      "BoardBlockersRead",
    ],
    derive: [],
    read: "`useBoardRows` from `zerops/useBoardRows.ts`: the work door's `boardRows`; change rows: its `boardChanges` (docs/architecture/project-board.md)",
  },
  {
    concept: "composer task",
    owner: [`${WEB}/zerops/composerTask.ts`, `${WEB}/zerops/useComposerTask.ts`],
    answer: [
      "ComposerMode",
      "ComposerTaskChoice",
      "ComposerTaskTaker",
      "ANY_MATE_NORMAL",
      "ComposerModeEntry",
      "composerModeEntries",
      "composerModeChip",
      "manualTaskPut",
      "BoardPutHere",
      "boardPutsHere",
      "ComposerBoardTask",
      "useComposerBoardTask",
      "ManualTaskDraft",
      "useComposerTaskPut",
      "useBoardPutsHere",
    ],
    derive: [],
    read: "`useComposerBoardTask`, `useComposerTaskPut` and `useBoardPutsHere` from `zerops/useComposerTask.ts`; the mode chip's words from `zerops/composerTask.ts`",
  },
  {
    concept: "Merged gate",
    owner: [
      `${RUNTIME}/work/mergedGate.ts`,
      `${PROJECTIONS}/project/mergedGate.ts`,
      `${PROJECTIONS}/project/index.ts`,
    ],
    answer: [
      "mergedGate",
      "gateOfMerged",
      "mergedGateOf",
      "mergedGateView",
      "MergedGateState",
      "MergedGateView",
      "MergedGatePress",
      "MergedGateRelease",
      "GateStepView",
      "gateStepsView",
    ],
    derive: [],
    read: "`useMergedGate` from `zerops/projectDoor.ts` and `mergedGateView` from `zerops/work/mergedGate.ts` (docs/architecture/project-board.md)",
  },
  {
    concept: "change token",
    owner: [`${RUNTIME}/work/changeToken.ts`, `${WEB}/zerops/useChangeTokenFace.ts`],
    answer: ["changeTokenFace", "ChangeTokenFace", "useChangeTokenFace"],
    derive: [],
    read: "`useChangeTokenFace` from `zerops/useChangeTokenFace.ts`",
  },
  {
    concept: "change and release press consequences",
    owner: [`${RUNTIME}/applicationLadder.ts`],
    answer: ["changePressWords", "applicationLadder"],
    derive: [],
    copy: {
      phrases: [
        /Checks it; it waits under|Checks it, then adds it to main by itself|sees it waiting under/u,
        /Adds this change to main|Builds nothing|Stage then builds it by itself/u,
        /Checks this version(?:\.| again on today)|Merge does not need it/u,
        /Stops the check\.|A build already started may still finish/u,
        /brings in main and gives you a new version to accept|Closes it\. Its code is kept/u,
        /You accept each draft|Finished drafts go on the Preview/u,
        /Tags main as \$\{tag\}\. Production redeploys|Mate pushes .*What happens next is up to/u,
      ],
      presenters: /\/(?:PressWithSentence|ZeropsChangeReview(?:\.logic)?)\.tsx?$/u,
    },
    read: "`changePressWords` or `applicationLadder` from `@t3tools/client-runtime/zerops/applicationLadder`",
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
      `${PROJECTIONS}/place/placeVersion.ts`,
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
    inputs: { reader: `${PROJECTIONS}/stopWork.ts`, families: ["version", "active"] },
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
