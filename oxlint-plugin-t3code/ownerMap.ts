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

export const inputKey = (input: string) =>
  input.endsWith(".state") ? input : input.slice(input.lastIndexOf(".") + 1);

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
    families: ["hqAppDetail/repos", "hqAppDetail/recipe:", "hqRepositories", "hqAppDesigns"],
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
  { kind: "verb", module: `${WEB}/zerops/useMateClaim.ts`, names: ["useMateClaim"] },
  { kind: "verb", module: `${WEB}/zerops/accessChangePress.ts`, names: ["accessChangePress"] },
  {
    kind: "verb",
    module: `${WEB}/zerops/openMarks.ts`,
    names: ["markOrganization", "openedFrame"],
  },
];

/**
 * Surfaces that read the account store only through doors and their owners' answers: a raw name
 * used in a file or under a directory listed here is refused whatever the base holds, with no
 * count. The list grows as each surface moves; `components/zerops/review` stands in it whole.
 */
export const DOOR_ONLY: ReadonlyArray<string> = [`${WEB}/components/zerops/review`];

export const OWNER_MAP: ReadonlyArray<OwnerRow> = [
  {
    // A project's Mates as its pages draw them: the overview's own row for a listed one, its birth's
    // for one being made, so the project page and its Automation page say each Mate one way.
    concept: "a project's Mates' rows",
    owner: [`${WEB}/components/zerops/project/ProjectMateRows.tsx`],
    answer: ["projectMateRow", "AutomatedMatesCard"],
    derive: [],
  },
  {
    // Who works a project's tasks by themselves, what feeds them, the month they spend, and the one
    // thing that stops them: the menu, the overview, the Board and the project's pages say one answer.
    concept: "a project's Automation",
    owner: [
      `${WEB}/components/zerops/automation/useProjectAutomation.ts`,
      `${WEB}/components/zerops/automation/useAutomationGlance.ts`,
      `${WEB}/components/zerops/automation/automationStanding.ts`,
      `${WEB}/components/zerops/automation/automationRow.logic.ts`,
    ],
    answer: [
      "useProjectAutomation",
      "useAutomationGlance",
      "useProjectSources",
      "ProjectAutomationRead",
      "ProjectSourcesRead",
      "usePool",
      "PoolMate",
      "useAutomatedProjects",
      "AutomatedProject",
      "useOrgRunAdmin",
      "useSourceFormReads",
      "ProjectSourcesRead",
      "ProjectAutomationRead",
      "automationStanding",
      "automationRowReading",
      "AutomationRowMate",
      "listedAutomationMate",
      "comingAutomationMate",
      "cardAutomationOf",
      "CardAutomation",
    ],
    derive: [],
  },
  {
    // HQ sends a Production's newest ten releases; the older ones are read a page at a press, and a
    // page that failed is read again from the same answer.
    concept: "a Production's releases past its newest ten",
    owner: [`${WEB}/zerops/useOlderReleases.ts`],
    answer: ["useOlderReleases", "useOlderReleasesList", "PlaceRunsOlder"],
    derive: [],
  },
  {
    // A project another organization has now stays in this one's records until someone removes it:
    // what is still here, whose Mate moved, and who may remove a moved place is told once.
    concept: "a project another organization has now",
    owner: [`${RUNTIME}/movedAway.ts`, `${WEB}/zerops/movedAway.ts`],
    answer: [
      "mateMovedAwaySince",
      "movedAwayProjects",
      "groupsHere",
      "mateMovedAwayWords",
      "useGroupsHere",
      "useMovedPlaceRemovable",
    ],
    derive: [],
  },
  {
    // What the month's automated spend came to against its budget, in money words, or only that the
    // budget is spent where HQ keeps the prices from its reader.
    concept: "the month's automated spend against its budget",
    owner: [`${PROJECTIONS}/projectSpend.ts`],
    answer: ["monthSpend", "MONTHLY_BUDGET_STOP", "TaskLimits"],
    derive: [],
  },
  {
    // A model gone from the report shown now closes its dialog, so no older price stays open.
    concept: "the model whose usage is open",
    owner: [`${WEB}/components/usage/useOpenModel.ts`],
    answer: ["useOpenModel"],
    derive: [],
  },
  {
    // HQ keeps nothing of a start it refused, so the next press goes under a new id.
    concept: "whether a start's request id is free again",
    owner: [`${WEB}/zerops/pressAttempt.ts`],
    answer: ["refusedStart", "forgetRemoval", "removalKey"],
    derive: [],
  },
  {
    concept: "what a person is told of a write Zerops did not take",
    owner: [`${WEB}/zerops/zeropsWrite.ts`],
    answer: ["writeTrouble"],
    derive: [],
  },
  {
    // A title or a brief is never cut to HQ's limits: each form that takes one says how far past it is.
    concept: "whether a Board task's words fit",
    owner: [`${WEB}/components/zerops/board/boardAsk.logic.ts`],
    answer: ["taskPastLimitWords"],
    derive: [],
  },
  {
    // What a page asks before the app's code runs: Zerops HQ's client, the person and HQ's
    // connection. The boot entry begins it and the sign-in takes it over; neither reads it itself.
    concept: "the page's opening",
    owner: [`${WEB}/zerops/openingAhead.ts`, `${WEB}/zerops/addressOrganization.ts`],
    answer: [
      "beginOpening",
      "pageZeropsHqClient",
      "pageZeropsFetch",
      "zeropsApiBase",
      "addressOrganization",
    ],
    derive: [],
  },
  {
    // A stored secret's value never reaches the page, so what a row still says of it, and what a
    // save may send, is decided once: a surface that read the variables itself would send a hidden
    // secret as an empty one.
    concept: "a coding agent's variables in its settings",
    owner: [
      `${WEB}/components/settings/providerEnvironment.logic.ts`,
      `${WEB}/components/settings/openCodeKeys.logic.ts`,
      `${WEB}/components/settings/providerEnvironmentEditor.logic.ts`,
      `${WEB}/components/settings/providerEnvironmentEditors.ts`,
      `${WEB}/hooks/useSettings.ts`,
    ],
    answer: [
      "storedRows",
      "rowsAfterSettings",
      "rowsDiffer",
      "rowsAfterSave",
      "withStoredSecret",
      "sameVariables",
      "environmentBesideKeys",
      "StoredEnvironment",
      "EnvironmentDoor",
      "EnvironmentEditor",
      "makeEnvironmentEditor",
      "useEnvironmentEditor",
      "dropEnvironmentEditor",
      "useHeldSettings",
      "AgentVariables",
      "useAgentVariables",
    ],
    derive: [],
  },
  {
    // Which places are down though nobody has them near: read for the whole organization at once,
    // so the menu's headline knows when it may say that everything runs.
    concept: "whether it is known which places are down",
    owner: [`${WEB}/zerops/applicationFlow.ts`],
    answer: ["shownPlacesServeKnownAtom"],
    derive: [],
  },
  {
    // What a setup stood up from main (Karel 2026-12-21): a repository brought in whose code runs as
    // it is is built inside zcp's setup call, which says what each stage shows; a turn's result reads
    // it from this one answer.
    concept: "what a setup stood up",
    owner: [`${RUNTIME}/bootstrapStood.ts`],
    answer: ["stagesStoodIn", "stoodDeploy"],
    derive: [],
  },
  {
    // Whether later setups and imports made every service a failed one was to make: only then does
    // the conversation stop saying it failed.
    concept: "a failed setup made good",
    owner: [`${RUNTIME}/model/madeServices.ts`],
    answer: ["madeLater", "servicesNamed"],
    derive: [],
  },
  {
    // A conversation shown before its Mate has answered: named by what HQ has read of it.
    concept: "a conversation ahead of its Mate",
    owner: [`${WEB}/zerops/aheadConversation.ts`],
    answer: ["useShownThreadShell", "aheadShell", "FocusAhead", "useAwaitsFirstWords"],
    derive: [],
  },
  {
    // Archived chats live on their Mate's computer alone: these files choose which Mates are asked,
    // read them a few at a time and word why another Mate's chats are missing.
    concept: "the archives of a person's Mates",
    owner: [
      `${WEB}/zerops/mateArchives.ts`,
      `${WEB}/lib/archivedThreadsState.ts`,
      `${WEB}/lib/archiveVisit.ts`,
    ],
    answer: [
      "useMateArchives",
      "MateArchives",
      "ArchiveMate",
      "ArchivedChat",
      "AwayArchive",
      "UnreadArchive",
      "archivedChatKey",
      "refreshArchivedThreadsForEnvironment",
      "useArchivedThreadSnapshots",
    ],
    derive: [],
  },
  {
    // Voice (Karel 12-27): which key a call goes on, the person's language, the ask to the admins,
    // and the call itself. The composer, the Voice pages and Usage render these answers and never
    // read HQ's stream themselves.
    concept: "a Mate's voice",
    owner: [
      `${WEB}/zerops/voice/useVoice.ts`,
      `${WEB}/zerops/voice/useVoicePages.ts`,
      `${WEB}/zerops/voice/voiceStanding.ts`,
      `${WEB}/zerops/voice/voiceUsage.logic.ts`,
      `${WEB}/zerops/voice/voice.logic.ts`,
      `${WEB}/zerops/voice/call/callSession.ts`,
      `${WEB}/zerops/voice/call/call.logic.ts`,
      `${WEB}/components/chat/call/ComposerCall.tsx`,
      `${WEB}/components/chat/call/callShow.ts`,
      `${WEB}/components/chat/call/callPanel.ts`,
      `${WEB}/components/chat/call/callPicture.ts`,
      `${WEB}/components/chat/call/callComputers.ts`,
      `${WEB}/components/chat/call/CallLooks.tsx`,
      `${WEB}/zerops/voice/call/callChanges.ts`,
      `${WEB}/zerops/voice/call/played/usePlayedCall.ts`,
      // The media keys that pay for calls, pictures and videos, as Settings › Voice and pictures sets them.
      `${WEB}/zerops/voice/useMediaKeys.ts`,
      `${WEB}/zerops/voice/mediaKeys.logic.ts`,
    ],
    answer: [
      "useVoiceStanding",
      "useMediaKeys",
      "useHqMediaKeys",
      "useMadeUsage",
      "MediaKeysRead",
      "MediaKey",
      "KeyUse",
      "useVoicePresses",
      "useMayCall",
      "useMateHeard",
      "useMateSound",
      "useYourVoice",
      "useVoiceOrganization",
      "useOrganizationVoice",
      "useVoiceUsage",
      "planShow",
      "useCallPanel",
      "changeInWork",
      "CallLooks",
      "CallPanelContext",
      "aroundWords",
      "changesTold",
      "VoiceStanding",
      "VoiceTrouble",
      "VoiceAsk",
      "voicePayer",
      "voiceTrouble",
      "voiceTroubleWords",
      "voiceAskWords",
      "voiceKeyWords",
      "voiceMonth",
      "voiceCallsOf",
      "VoiceCalls",
      "VoiceMonth",
      "splitCalls",
      "sumCalls",
      "whoPaid",
      "keyRefusedWords",
      "keyTroubleWords",
      "voiceMend",
      "checkEnds",
      "voiceSpentWords",
      "SpokenLanguage",
      "SPOKEN_LANGUAGES",
      "spokenLanguageGuess",
      "VOICE_SOUNDS",
      "useCallStore",
      "startCall",
      "voiceCallLine",
      "callPose",
      "ComposerCall",
      "usePlayedCall",
    ],
    derive: [],
  },
  {
    // Connected apps (mate-hq spec/assistants.md): the person's own apps and the organization's
    // switch from navigation, an app's request on its approval page, and the presses on them.
    // The approval page, Settings, the window and ⌘K render these answers.
    concept: "a person's connected apps",
    owner: [`${WEB}/zerops/assistants.ts`],
    answer: [
      "useHqAssistants",
      "useAssistantRequest",
      "useAssistantRemove",
      "useAssistantsSwitch",
      "useAssistantConnect",
      "mcpAddress",
      "ConnectedApp",
      "ConnectedApps",
      "ConnectRequest",
      "AssistantConnectAnswer",
    ],
    derive: [],
  },
  {
    // A conversation's rows, in the order they are read: each kind of row has its own file in
    // timelineRows, and deriveMessagesTimelineRows puts them together. A row's drawing takes the row.
    concept: "a conversation's rows",
    owner: [
      `${WEB}/components/chat/MessagesTimeline.logic.ts`,
      `${WEB}/components/chat/timelineRows/asks.logic.ts`,
      `${WEB}/components/chat/timelineRows/attached.logic.ts`,
      `${WEB}/components/chat/timelineRows/backgroundRows.logic.ts`,
      `${WEB}/components/chat/timelineRows/cache.ts`,
      `${WEB}/components/chat/timelineRows/chapters.logic.ts`,
      `${WEB}/components/chat/timelineRows/crewRows.logic.ts`,
      `${WEB}/components/chat/timelineRows/errands.logic.ts`,
      `${WEB}/components/chat/timelineRows/folds.logic.ts`,
      `${WEB}/components/chat/timelineRows/gaps.logic.ts`,
      `${WEB}/components/chat/timelineRows/input.ts`,
      `${WEB}/components/chat/timelineRows/loose.logic.ts`,
      `${WEB}/components/chat/timelineRows/openers.logic.ts`,
      `${WEB}/components/chat/timelineRows/pauses.logic.ts`,
      `${WEB}/components/chat/timelineRows/personRows.logic.ts`,
      `${WEB}/components/chat/timelineRows/placed.logic.ts`,
      `${WEB}/components/chat/timelineRows/reading.logic.ts`,
      `${WEB}/components/chat/timelineRows/record.logic.ts`,
      `${WEB}/components/chat/timelineRows/refusals.logic.ts`,
      `${WEB}/components/chat/timelineRows/row.ts`,
      `${WEB}/components/chat/timelineRows/seams.logic.ts`,
      `${WEB}/components/chat/timelineRows/stable.logic.ts`,
      `${WEB}/components/chat/timelineRows/tail.logic.ts`,
      `${WEB}/components/chat/timelineRows/turns.logic.ts`,
      `${WEB}/components/chat/timelineRows/words.logic.ts`,
    ],
    answer: ["deriveMessagesTimelineRows", "withParts", "holdsRow"],
    derive: [],
  },
  {
    concept: "the failure notice at the end of a conversation",
    owner: [`${WEB}/components/chat/threadErrorNotice.logic.ts`],
    answer: ["threadErrorNotice", "dismissThreadError", "threadErrorDismissed", "ThreadEndNotice"],
    derive: [],
  },
  {
    // What a call wrote and what it printed, as the Mate keeps it beside the call: asked once its
    // row wants it, and of a running command what it prints meanwhile. The rows draw these answers.
    concept: "what a call wrote or printed",
    owner: [
      `${WEB}/components/chat/stepPrints.ts`,
      `${WEB}/components/chat/callOutput.logic.ts`,
      `${WEB}/components/chat/useCallRecords.ts`,
    ],
    answer: ["useStepPrints", "StepPrints", "useCallPrint", "useCallRecords"],
    derive: [],
    read: "`useStepPrints` from `components/chat/stepPrints.ts`: what a step opens onto; `useCallPrint` for one of them as it stands",
  },
  {
    // How a conversation's subagents stand: which work and which ended, and of each its mark, word,
    // line, time and tokens. The Subagents page and an opened subagent draw these answers.
    concept: "how a subagent stands",
    owner: [`${WEB}/components/chat/subagentsPage.logic.ts`],
    answer: [
      "subagentsPage",
      "SubagentsPage",
      "SubagentBranch",
      "SubagentRow",
      "SubagentSpan",
      "SubagentStand",
      "subagentStand",
      "WorkflowRow",
      "WorkflowPhaseRow",
    ],
    derive: [],
    read: "`subagentsPage` from `components/chat/subagentsPage.logic.ts`: the Subagents page's two lists and their rows; `subagentStand` for one opened",
  },
  {
    // The person's computers connected to a Mate: what each is, what runs there and what was made is
    // told in one view, so the tab never reads the stream or the wire's types itself. A computer that
    // closed for its Mate is one of them: how it stands, why, and the yes that opens it.
    concept: "the person's computers",
    owner: [
      `${RUNTIME}/computers.ts`,
      `${WEB}/zerops/computersLinks.tsx`,
      `${WEB}/zerops/computerEntry.ts`,
      `${WEB}/components/zerops/computer.logic.ts`,
      `${WEB}/components/zerops/useOthersNearComputers.ts`,
      `${WEB}/components/zerops/useComputerDoor.ts`,
      `${WEB}/components/zerops/useComputerCloses.ts`,
      `${SHARED}/computerDoorWords.ts`,
    ],
    answer: [
      "usePersonComputers",
      "useComputersInWords",
      "ComputersInWords",
      "useComputerDoor",
      "DoorPresses",
      "useDoorStands",
      "DoorStands",
      "doorStandsOf",
      "doorWhy",
      "openComputerDoor",
      "useComputerCloses",
      "PersonComputers",
      "useOthersNearComputers",
      "useComputerEntry",
      "ComputersView",
      "ComputerView",
      "PersonsComputer",
      "ComputerSystem",
      "ComputerLines",
      "ComputerRun",
      "ComputerMade",
      "ComputerPicture",
      "ComputerPress",
      "ComputerAsk",
      "browserSystem",
      "appPlainName",
      "shownComputer",
    ],
    derive: [],
  },
  {
    // The browsers signed in as the person: which are confirmed and what a press did are told here,
    // so the list and the notices of a press never read HQ's list apart.
    concept: "the browsers signed in as the person",
    owner: [
      `${PROJECTIONS}/hqBrowsers.ts`,
      "packages/client-runtime/src/data/adapters/hqBrowsers.ts",
      `${WEB}/zerops/browsers.ts`,
      `${WEB}/components/zerops/browsers/browserDisplay.ts`,
    ],
    answer: [
      "useBrowsers",
      "useOpenBrowsers",
      "openNews",
      "useBrowserOutcomes",
      "useBrowsersOverdue",
      "BrowserPress",
      "Reader",
      "browserRows",
      "browserOutcome",
      "missingEnds",
      "comparePresses",
      "askSignOut",
    ],
    derive: [],
  },
  {
    // HQ rings a person's devices (Karel 12-21): whether this one rings, which Mates do and what
    // the settings page presses are told here, so no surface asks HQ or the browser again.
    concept: "whether a Mate rings the person, and where",
    owner: [
      `${WEB}/zerops/bellDevice.ts`,
      `${WEB}/zerops/bellDevice.logic.ts`,
      `${WEB}/zerops/bellMates.ts`,
      `${WEB}/zerops/bellRingers.ts`,
      `${WEB}/zerops/bellSettings.ts`,
      `${WEB}/threadNotifications.ts`,
    ],
    answer: [
      "useRingsHere",
      "useRingHeardHere",
      "localAlert",
      "useBellHere",
      "useRingsNow",
      "useMateBells",
      "useBellMates",
      "setBellMate",
      "useBellDevices",
      "useBellOn",
      "useBellDeviceOffered",
      "useRingingMates",
      "RingingOrganization",
      "useOtherChatsNotice",
      "otherChatsNotice",
      "quietWhileOpen",
      "hasDesktopNotifications",
      "hasNotificationSound",
    ],
    derive: [],
  },
  {
    // What the settings' pages read before they are pressed, and an organization's billing with it:
    // asked in one place, so the page and the bar over it never ask for two different things.
    concept: "the settings read ahead",
    owner: [`${WEB}/zerops/settingsAhead.ts`],
    answer: ["useSettingsAhead", "useBillingRead"],
    derive: [],
  },
  {
    concept: "what the menu draws while the project list loads",
    owner: [`${WEB}/zerops/menuRows.ts`],
    answer: ["menuDraw", "MenuDraw"],
    derive: [],
  },
  {
    // What decides that the tour of Mate is offered under an empty conversation.
    concept: "whether a Mate is the person's first, with nothing asked yet",
    owner: [`${WEB}/zerops/firstRun.ts`],
    answer: ["useFirstMateUnasked"],
    derive: [],
  },
  {
    // The order a person has the menu's projects in, as the menu's head and Settings offer it: the
    // one chosen, the ones there are, and the choice of one from what the menu stands.
    concept: "the order the menu's list goes by",
    owner: [`${WEB}/zerops/projectOrderPreference.ts`],
    answer: ["useMatesBy"],
    derive: [],
  },
  {
    // Who is looking and where, as the menu's capsule, its panel, its credit line and the bar over
    // every page behind them say it: the person, the organization and their role in it, its people,
    // its credit and when that ends, the sign-ins that wait. No two of them read these apart.
    concept: "the person and the organization in the menu",
    owner: [`${WEB}/zerops/menuAccount.ts`, `${WEB}/zerops/menuAccount.logic.ts`],
    answer: [
      "useMenuPerson",
      "MenuPerson",
      "useMenuAccount",
      "MenuAccount",
      "MenuAccountFacts",
      "useCreditEnds",
      "useMenuShortcut",
      "menuCredit",
      "MenuCredit",
      "creditEndsLine",
    ],
    derive: [],
  },
  {
    // The design panel's list, one design's files with its writes, and the hands on its screens:
    // the canvas draws what these say and writes only through them.
    concept: "a Mate's designs",
    owner: [
      `${WEB}/zerops/designs/useDesign.ts`,
      // A design's stream held from a conversation's first frame, before its panel's code.
      `${WEB}/zerops/designs/DesignHold.tsx`,
      // A design as a change's commit holds it, for its review's screens before and after.
      `${WEB}/zerops/designs/useDesignAtRevision.ts`,
      // The Design tab's reads of them, in the shapes its view and the canvas take.
      `${WEB}/components/zerops/designs/panel/designData.ts`,
      // A turn's pages as it left them, read from the design's history for its reply.
      `${WEB}/components/zerops/designs/app/usePagesThen.ts`,
      `${WEB}/zerops/designs/useDesignMaker.ts`,
      `${RUNTIME}/designList.ts`,
      `${RUNTIME}/designStanding.ts`,
      `${RUNTIME}/designSitting.ts`,
    ],
    answer: [
      "useDesigns",
      "useDesign",
      "DesignHold",
      "useDesignHands",
      // The pages agents are writing in it now, a picture of the work under way.
      "useDesignWriting",
      // What the Mate makes into its boxes on a key, and its maker's offer and presses.
      "useDesignMaking",
      "useDesignMaker",
      "DesignMakerRead",
      "DesignWritingRead",
      "useStopDesignHand",
      "DesignHandStop",
      "DesignRead",
      "DesignAssetEntry",
      "useDesignList",
      // The guide's address as the list last said it, read once at a send.
      "designGuideNow",
      "useDesignSource",
      "useDesignFiles",
      "usePointedDesign",
      "useDesignFilesOf",
      "useDesignMateRestarting",
      "drewSince",
      "useCopyDesignFiles",
      "useDesignMentions",
      "useMentionedDesigns",
      "useScreenFileActs",
      "useDesignAtRevision",
      "DesignAtRevision",
      "useDesignsRead",
      "useWriteDesign",
      // A new design this conversation's own turn makes, opened on its canvas.
      "useOpenMadeHere",
      // Its move into the project, who the project says drew it, and what git calls the one who draws.
      "useMoveDesign",
      // Where one stands on its way into the merged code, and the presses that take it there.
      "designStanding",
      "DesignStanding",
      "DesignStep",
      "useCarryDesign",
      // What was drawn in it, sitting by sitting, a state of it, and making it that again.
      "useDesignHistory",
      "DesignHistoryRead",
      "useReadPast",
      "usePagesThen",
      "PagesAsThen",
      "GivenHistory",
      "useBringBack",
      "sittingWords",
      "whereWords",
      "useDesignAssetUrls",
      "useDesignDrawers",
      "useDrawnBy",
      "DesignDrawer",
      "useDesignWriter",
      "DesignListView",
      "designListView",
      "designListMoving",
      "DesignMove",
    ],
    derive: [],
  },
  {
    // What a change's pages on the canvas know beside themselves: how the change's Mate's own
    // browser read each page (where it ended, the element under a point), what differs between
    // its two reads, and where the change's own lines hold an element's words.
    concept: "what a change's pages on the canvas know",
    owner: [
      `${WEB}/components/zerops/designs/review/reviewRead.logic.ts`,
      `${WEB}/components/zerops/designs/review/useReviewReads.ts`,
    ],
    answer: [
      "usePageReader",
      "usePageReads",
      "useChangeLines",
      "pageStanding",
      "elementAt",
      "elementChangedSince",
      "whereInChange",
      "pageDifferences",
      "PageDifference",
      "diffLines",
      "elementWords",
      "inChangeWords",
      "pageAskKey",
      "PageReader",
      "PageReadState",
      "PageStanding",
      "PageAsk",
      "InChange",
      "ChangeFileLines",
      "ChangeLines",
    ],
    derive: [],
  },
  {
    // The notes a person puts on a change's pages on the canvas, and the one message they make.
    concept: "a change's notes on the canvas",
    owner: [`${WEB}/components/zerops/designs/review/reviewNotes.ts`],
    answer: [
      "useReviewNotes",
      "useChangeNotes",
      "notesMessage",
      "writtenNotes",
      "reviewedChangeKey",
      "ReviewNote",
      "NotePlace",
    ],
    derive: [],
  },
  {
    // The design in sight beside a conversation, as every message from it and a call's voice tell
    // the Mate.
    concept: "the design a person has in sight",
    owner: [`${WEB}/components/zerops/designs/panel/designInSight.ts`],
    answer: ["designSeen", "designInSightNow", "designInSightLines", "pageInSight", "DesignTab"],
    derive: [],
  },
  {
    // A design a chip or a link names opens the conversation's Design tab on it.
    concept: "what opens a conversation's Design tab",
    owner: [`${WEB}/components/zerops/designs/panel/useDesignTabs.ts`],
    answer: ["useDesignTabs"],
    derive: [],
  },
  {
    // What a Mate does at this moment: the working card's one line, and the same said on its hand
    // beside the conversation, on a design's canvas.
    concept: "what a Mate does now",
    owner: [`${WEB}/components/chat/runCard.logic.ts`, `${WEB}/components/chat/handDoing.logic.ts`],
    answer: ["nowLineOf", "handDoingWords"],
    derive: [],
  },
  {
    // How a Mate's design opens for the person reading it: to use on their own Mate, to look at on
    // a colleague's, their own Mate of the project named where they have one.
    concept: "where a design opens for this person",
    owner: [
      `${WEB}/components/zerops/designs/people/designDoor.ts`,
      `${WEB}/components/zerops/designs/people/useDesignDoor.ts`,
    ],
    answer: ["designDoor", "DesignDoor", "useDesignDoor"],
    derive: [],
  },
  {
    // Everyone else who has a design open, each through their own Mate, met in HQ's design room:
    // what the person shows there and who else is there (`zeropsio/mate-hq:spec/live.md`).
    concept: "who else has a design open",
    owner: [`${WEB}/zerops/designs/useDesignRoom.ts`],
    answer: ["useDesignRoom"],
    derive: [],
  },
  {
    // The conversation's composer, for a press elsewhere on its page that puts an ask in it (a
    // reply's design follow-ups, a file's mention, the palette): the person reads and sends it.
    concept: "the conversation's composer, for a press that puts an ask in it",
    owner: [`${WEB}/composerHandleContext.ts`],
    answer: ["useComposerHandleContext", "ComposerHandleContext"],
    derive: [],
  },
  {
    // A change's card says what sending does while the next message is about it.
    concept: "whether a conversation's next message is about a Draft",
    owner: [`${WEB}/composerDraftStore.ts`],
    answer: ["useComposerAimedAt"],
    derive: [],
  },
  {
    // The Board's New task, half written: a draft of the composer's store, by its Board.
    concept: "a New task half written",
    owner: [`${WEB}/zerops/newTaskDraft.ts`],
    answer: [
      "newTaskDraftId",
      "useNewTaskDraft",
      "writeNewTaskTitle",
      "SentNewTask",
      "sendNewTask",
      "newTaskMadeBefore",
      "settleNewTask",
      "dropNewTask",
    ],
    derive: [],
  },
  {
    // A draft's pictures come back with its words after a reload, the composer's and a New task's.
    concept: "a draft's pictures, saved for a reload",
    owner: [`${WEB}/components/chat/usePersistedDraftImages.ts`],
    answer: ["usePersistedDraftImages", "readComposerFileDataUrl"],
    derive: [],
  },
  {
    // The store that holds the drafts alone keeps, reads and sweeps them.
    concept: "the pasted file of a draft's cropped picture",
    owner: [`${WEB}/lib/composerOriginals.ts`],
    answer: ["keepOriginals", "readOriginal", "sweepOriginals"],
    derive: [],
  },
  {
    // The conversation a run card's row of a turn's screens, and its design names, belong to.
    concept: "the conversation a turn's designs are shown in",
    owner: [`${WEB}/components/zerops/designs/app/turnThread.ts`],
    answer: ["useTurnThread", "TurnThread"],
    derive: [],
  },
  {
    // A design's undo, view and selection live as long as its tab stands in the conversation's panel.
    concept: "the session a design's tab holds",
    owner: [`${WEB}/components/zerops/designs/canvas/heldSessions.ts`],
    answer: ["heldSession", "holdSession"],
    derive: [],
  },
  {
    // What a person points at on a design's canvas, as the composer's one chip and the message's
    // <design_context> block, and that block read back when its chip is pressed.
    concept: "what a design's canvas points at, as a message carries it",
    owner: [`${WEB}/components/zerops/designs/panel/designPointing.ts`],
    answer: ["pointingContext", "pointingKey", "pointedPlace", "ASK_KEYS"],
    derive: [],
  },
  {
    // A row about a project is led by its Mate's face, as HQ records it: Activity, Billing, Code.
    concept: "each Mate's recorded face by its project",
    owner: [`${WEB}/zerops/mateFaces.ts`],
    answer: ["useRecordedMateFaces", "useMateFaceOf", "useMyMateFaces", "KnownMateFace"],
    derive: [],
  },
  {
    concept: "whose face the hidden game wears",
    owner: [`${WEB}/zerops/doomWearer.ts`],
    answer: ["useDoomWearer"],
    derive: [],
  },
  {
    // Settings › Activity's lines from HQ's journal: who did what to what, by day, one act on many
    // Mates as one line. The page renders this feed.
    concept: "the lines Activity shows",
    owner: [`${WEB}/components/settings/activitySettings.logic.ts`],
    answer: [
      "activityFeed",
      "activityReferenceLabel",
      "ActivityNames",
      "ActivityPage",
      "ActivityFace",
      "ActivityLine",
      "ActivityMany",
      "ActivityItem",
      "ActivityDay",
      "ActivityTail",
      "ActivityDays",
    ],
    derive: [],
  },
  {
    // A role that reads no activity is told so while the page is open, and an act in a project names
    // it as the menu does.
    concept: "whether the person reads the organization's activity, and its projects' names",
    owner: [`${WEB}/zerops/useActivity.ts`],
    answer: ["useActivityNames", "useActivityWithheld", "useApplicationName"],
    derive: [],
  },
  {
    concept: "who entered a Mate's server and whether the reader owns it",
    owner: [`${WEB}/zerops/useMateEntries.ts`],
    answer: ["useMateEntries", "useMateEntriesMine"],
    derive: [],
  },
  {
    // A Mate's page and its list by day render this feed; only HQ's word says that nobody came in.
    concept: "the lines of who came into a Mate's server",
    owner: [`${WEB}/components/settingsNext/mates/mateEntries.logic.ts`],
    answer: ["entriesAccess", "mateEntriesFeed", "EntriesPage", "MateEntryLine"],
    derive: [],
  },
  {
    // Settings › Coding agents lists the person's Mates: whose sign-in waits on them, the rest of
    // theirs and any the app is connected to, each on the agent HQ records and the page it signs in
    // on. The page renders this answer and reads no environment, sign-in or menu itself.
    concept: "the Mates on Coding agents",
    owner: [
      `${WEB}/components/settings/codingAgentMates.logic.ts`,
      `${WEB}/components/settings/useCodingAgentMates.ts`,
    ],
    answer: [
      "useCodingAgentMates",
      "codingAgentMates",
      "CodingAgentMates",
      "CodingAgentMate",
      "CodingAgentDevice",
      "CodingAgentPlace",
      "CodingAgentName",
    ],
    derive: [],
  },
  {
    // Settings › Shortcuts lists the shortcuts a Mate has, by where each works, its clashes, its
    // default and whether the browser keeps it; the page renders these rows and records keys.
    concept: "the shortcuts Settings lists",
    owner: [`${WEB}/components/settings/KeybindingsSettings.logic.ts`],
    answer: [
      "shortcutRows",
      "shortcutGroups",
      "ShortcutEntry",
      "ShortcutGroup",
      "KeybindingRow",
      "KeybindingCommandOption",
      "buildKeybindingCommandOptions",
      "commandLabel",
      "keybindingConflictLabels",
      "keybindingFromKeyboardEvent",
      "keyCap",
      "whenAstToExpression",
    ],
    derive: [],
  },
  {
    // What was asked, and the files begun for its answer, outlive the question's own id: the Mate
    // asks the same one anew when it goes on.
    concept: "a question's half-made answer",
    owner: [
      `${WEB}/components/chat/questionDraft.logic.ts`,
      `${WEB}/components/chat/useQuestionAttachments.ts`,
      `${WEB}/components/chat/carryTypedAnswer.ts`,
    ],
    answer: ["askedKey", "keptFilesFor", "useQuestionAttachments", "carryTypedAnswerToDraft"],
    derive: [],
  },
  {
    // A Mate's run that stopped: who stopped and why where nothing beside it names the Mate (a Needs
    // you row), and why alone under its own line in the conversation, in the words its status owner
    // gives every surface.
    concept: "a Mate's stopped run, in words",
    owner: [`${PROJECTIONS}/mate/mateStatus.ts`],
    answer: ["mateStoppedNamed", "mateFailureWords"],
    derive: [],
  },
  {
    // A task its Mate answered without a change waits for its taker's Mark done: its conversation's
    // card and Needs you's row press the one the Board offers, under the reply read whole.
    concept: "a task its Mate answered: its reply and Mark done",
    owner: [`${WEB}/zerops/useTaskSession.ts`],
    answer: ["useTaskMarkDone", "useTaskReply"],
    derive: [],
  },
  {
    // A closed dialog left its sign-in running for an hour, its account reading "Signing in…".
    concept: "what leaving a coding agent's sign-in ends",
    owner: [`${WEB}/zerops/useSignInLeave.ts`],
    answer: ["useSignInLeave"],
    derive: [],
  },
  {
    // The mode is each conversation's own; a Mate's settings say it where they agree and set it on all.
    concept: "what a Mate may do without asking, over its open conversations",
    owner: [`${WEB}/zerops/useMateRunsAs.ts`],
    answer: ["useMateRunsAs", "MateAccess"],
    derive: [],
  },
  {
    // A handed-over Mate's old key that Zerops still has: its Needs you row presses the Continue of
    // HQ's deletion, whose standing is the act's own.
    concept: "a handed-over Mate's old key: its deletion's press",
    owner: [`${WEB}/zerops/useOldKeyDelete.ts`],
    answer: ["useOldKeyDelete"],
    derive: [],
  },
  {
    // An operation its maker is to continue, known only as HQ's row of the organization: its Needs
    // you row presses the Continue, whose standing is the act's own.
    concept: "the reader's stopped operation in Needs you: its press",
    owner: [`${WEB}/zerops/useOperationContinue.ts`],
    answer: ["useOperationContinue"],
    derive: [],
  },
  {
    // A photo shared from the phone's Photos: it waits for its Mate, then for that Mate's message.
    // The palette asks, the jump box gives and the composer takes from this one answer.
    concept: "files shared to the app from another one",
    owner: [
      `${WEB}/sharedFiles.ts`,
      `${WEB}/zerops/useMatesToGive.ts`,
      `${WEB}/components/zerops/JumpBox.logic.ts`,
      `${WEB}/zerops/useGivenFiles.ts`,
    ],
    answer: [
      "useSharedFiles",
      "useFilesAskForMate",
      "filesWait",
      "dropWaitingFiles",
      "giveWaitingFiles",
      "takeGivenFiles",
      "useGivenFiles",
      "useMatesToGive",
      "jumpIndexOfMates",
      "sharedFilesWords",
    ],
    derive: [],
  },
  {
    // Words the jump box sent a Mate (production 12-21: they went to the Mate picked next): held
    // with their Mate from the press and sent by one owner, whatever the box shows by then.
    concept: "words sent to a Mate from outside its conversation",
    owner: [`${WEB}/zerops/heldWords.ts`, `${WEB}/zerops/useHeldWordsSend.ts`],
    answer: ["useHeldWords", "holdMateWords", "useHeldWordsSend"],
    derive: [],
  },
  {
    // Typed and not sent: the box alone holds them, and when it goes away and its person did not
    // close it, they wait in that Mate's own message.
    concept: "words typed to a Mate outside its conversation, not sent",
    owner: [`${WEB}/zerops/boxWords.ts`, `${WEB}/zerops/useBoxWords.ts`],
    answer: ["keepBoxWords", "useBoxWords"],
    derive: [],
  },
  {
    // As HQ names it, from the first read: a menu row knows its Mate's environment only once this
    // tab is connected to it.
    concept: "a Mate's environment, by its project",
    owner: [`${WEB}/zerops/useZeropsMates.ts`],
    answer: ["mateEnvironmentOf"],
    derive: [],
  },
  {
    // Set up Mate on a Mate with no computer (Karel 12-21): its page's fix and its conversation
    // press this one, the projects screen's own Create confirmed in its card's words.
    concept: "setting up a Mate with no computer",
    owner: [`${WEB}/components/zerops/useMateSetUpPress.tsx`],
    answer: ["useMateSetUpPress"],
    derive: [],
  },
  {
    // What a running Zerops call runs now (Karel 2026-12-20): the working row's step reads the
    // project's running processes the call started from this one answer, never on its own.
    concept: "what a Zerops step runs now",
    owner: [
      `${WEB}/components/chat/StepRunsNow.tsx`,
      `${WEB}/components/chat/stepRunsNow.logic.ts`,
    ],
    answer: ["StepRunsNow", "stepRunsNow", "waitsOnPlatform", "operationWaitsOnPlatform"],
    derive: [],
  },
  {
    // Which Drafts a turn is known to work on, each named by its application and number: the
    // turn's head, every Draft's card and sheet and Needs you read this one answer, and two names
    // are the same Draft only as the contracts' equality says.
    concept: "the Draft a turn works on",
    owner: [`${RUNTIME}/work/turnSubject.ts`, "packages/contracts/src/engine.ts"],
    answer: ["turnSubject", "TurnDraft", "sameRunDraft"],
    derive: [],
  },
  {
    concept: "the changes a turn left, by Draft",
    owner: [`${RUNTIME}/work/turnSubject.ts`],
    answer: ["turnChangesByDraft"],
    derive: [],
  },
  {
    // The notice door (design-system §9): every notice the app raises goes through it, and the
    // toast managers and the stacked builder are private to it and the kit (lint notice-door).
    concept: "notice",
    owner: [`${WEB}/lib/notices.ts`],
    answer: ["noticeDoor"],
    derive: [],
  },
  {
    // Words a Stop or Take it back took back, and a send admission refused: from the engine's
    // answer they are their conversation's draft's, whichever view is shown, each picture and file
    // a label its bytes replace when read again; the conversation view writes them, the account's
    // reads land them, and both sends wait on this answer while they are read.
    concept: "words back",
    owner: [
      `${WEB}/composerWordsBack.ts`,
      `${WEB}/composerTakeBack.ts`,
      `${WEB}/zerops/WordsBackReads.tsx`,
    ],
    answer: [
      "takeBacks",
      "takeBackPresses",
      "useTakeBackMoves",
      "AskForWords",
      "labelsIn",
      "promptIn",
      "readAttachmentsBack",
      "resumeReturnedBatch",
      "useWordsInBox",
      "wordsBackReading",
      "putWordsBack",
      "landWordsBack",
      "WordsBackReads",
      "takenBackIn",
      "takeWordsOut",
      "useWordsBackReading",
      "useWordsBackReadStore",
      "wordsBackReadEnd",
      "WordsBackRead",
      "StoredAttachment",
    ],
    derive: [],
  },
  {
    // A folder's commands and skills as the Mate states them: absent, marked pending, or complete.
    // The composer asks and draws from this answer; it never guesses the scan's state.
    concept: "workspace snapshot state",
    owner: ["packages/client-runtime/src/providerSkills.ts"],
    answer: ["providerWorkspaceSnapshotState"],
    derive: [],
  },
  {
    // Whether an agent's models can be used or shown, and the press that has the Mate read them
    // again: both model pickers, the composer's availability note and the agent's settings row read
    // this one answer.
    concept: "agent model list",
    owner: [
      `${WEB}/components/chat/modelListState.ts`,
      `${WEB}/components/chat/ModelListPanel.tsx`,
    ],
    answer: [
      "modelListState",
      "ModelListState",
      "agentModels",
      "AgentModels",
      "useRetryModelList",
      "agentPanel",
      "AgentPanel",
      "useAgentPickerPanel",
      "useMateAgentPicker",
      "ModelPickerAgentPanels",
    ],
    derive: [],
  },
  {
    // An agent's accounts as the model picker lists them, a row each under its head, and Add an
    // account: whose each is, by its address and plan or as its login last said, what is left of
    // it, the reader's accounts on their other Mates, and the press each starts.
    concept: "an agent's accounts in the model picker",
    owner: [`${WEB}/components/chat/ModelPickerAccounts.logic.ts`],
    answer: [
      "PickerAgent",
      "pickerAgents",
      "PickerAccounts",
      "usePickerAccounts",
      "accountRows",
      "AddWay",
      "addWays",
      "AgentsPage",
      "KeptChoices",
      "keptChoices",
    ],
    derive: [],
  },
  {
    // A model's name where its agent's mark or name already stands: the composer's control and the
    // picker's rows say the same words for one model.
    concept: "a model's name beside its agent",
    owner: [`${WEB}/components/chat/providerIconUtils.ts`],
    answer: ["withoutAgentName"],
    derive: [],
  },
  {
    // Whether what a pressed Start a project or Add waits on is not coming: HQ's outage for the
    // names, Zerops' silence for the rights and places. The three forms end the press by it.
    concept: "a new project's or Mate's reads that are not coming",
    owner: [`${WEB}/zerops/creationReads.ts`],
    answer: ["useCreationReadsTrouble"],
    derive: [],
  },
  {
    // Usage's subscription limits as one read: which Mates the page holds and
    // waits for, when it stops standing in, and where each account is signed in.
    concept: "Usage's subscription limits",
    owner: [`${WEB}/zerops/usageLimitsRead.ts`],
    answer: ["useUsageLimits", "UsageLimitsView", "LimitsPlace"],
    derive: [],
  },
  {
    // One coding agent's or project action's edit, which the Mate applies to the settings it holds:
    // a page sends what the person changed and never the list it read. The Mate decides by the
    // same shared rules, so a form refuses an ID by them before it is sent.
    concept: "changing one coding agent or action",
    owner: [
      `${WEB}/hooks/useSettings.ts`,
      `${WEB}/components/settings/providerInstanceChange.logic.ts`,
      `${SHARED}/serverSettingsEdits.ts`,
      `${SHARED}/openCodeKeyProviders.ts`,
    ],
    answer: [
      "useSettingsEdit",
      "AgentEdit",
      "ActionEdit",
      "AgentChange",
      "configChange",
      "customModelsChange",
      "environmentChange",
      "isOtherDriversDefaultId",
      "openCodeInstanceEdit",
      "openCodeKeyChange",
    ],
    derive: [],
  },
  {
    // Whether an agent's plan is at its usage limit and until when, as its provider reports its
    // windows, and the agent a limit's work goes on with: the composer's model control, the
    // picker's agent rows, the agents' settings rows and the limit pause read these answers, never
    // a conversation's pause, which lifts when its work goes on with another agent.
    concept: "agent usage limit",
    owner: [`${WEB}/components/chat/agentUsageLimit.ts`],
    answer: [
      "useAgentLimitClock",
      "AgentLimitClock",
      "agentLimitTitle",
      "agentPlanLeft",
      "agentUsageLimitLines",
      "continueOnAgent",
      "modelLimitLeft",
      "PLAN_LOW_LEFT",
    ],
    derive: [],
  },
  {
    // A Mate's MCP servers as the Mate says them, and each login's sign-in to one: the Mate works
    // out whether a login needs one from that login's running sessions; Tools, the proposal card
    // and Mate settings read its answer here, with the logins that name it, and never from the
    // agents' states.
    concept: "a Mate's MCP servers and each login's sign-in",
    owner: [
      `${WEB}/components/mcp/useMcpServers.ts`,
      `${WEB}/components/mcp/mcpSignIns.ts`,
      `${WEB}/components/mcp/mcpPluginRows.ts`,
      `${WEB}/components/mcp/McpServers.logic.ts`,
      `${WEB}/components/zerops/proposal/mcpProposal.logic.ts`,
    ],
    answer: [
      "useMcpServers",
      "mcpPluginRows",
      "McpPluginRow",
      "McpSigner",
      "McpSignInVerdict",
      "McpAgentSignIn",
      "mcpAgentSignIns",
      "mcpServerSignIns",
      "mcpSignInWaits",
      "McpLogins",
      "mcpProposalStands",
      "mcpAddedInPart",
    ],
    derive: [],
  },
  {
    // Whether GitHub shows an origin's repository to anyone, read once with no sign-in, and what
    // the waiting origin card says each choice means for it: the card and its container read these
    // answers, never GitHub's answer itself.
    concept: "an origin repository's visibility on GitHub",
    owner: [`${WEB}/components/zerops/origin/originVisibility.ts`],
    answer: [
      "useGithubVisibility",
      "OriginVisibility",
      "originAskDetails",
      "originMemberWords",
      "githubVisibilityUrl",
    ],
    derive: [],
  },
  {
    // Where zcp may put new work (its start ask's places) as HQ's changes stand now: the start
    // card draws these rows and the settled card's words, and decides no place of its own.
    concept: "start places",
    owner: [`${RUNTIME}/startPlaces.ts`],
    answer: [
      "startPlaceRows",
      "startPlaceAnswered",
      "StartPlaceRow",
      "StartPlaceGone",
      "StartPlaceChange",
    ],
    derive: [],
  },
  {
    // Which of a Mate's sign-ins a person comes back to, and which login its card shows them: the
    // sign-in reads these answers, never who started a login itself.
    concept: "the sign-in a person comes back to",
    owner: [`${RUNTIME}/agentLogin.ts`],
    answer: ["loginFor", "returnsTo"],
    derive: [],
  },
  {
    // How the last sign-out or removal of a login stands, and whether its row offers Sign out: the
    // agents' card draws these answers, never the Mate's retained actions.
    concept: "a login's last sign-out",
    owner: [`${WEB}/zerops/loginAct.logic.ts`],
    answer: ["LoginActOf", "LoginActStatus", "extraLoginSignsOut", "lastLoginAct"],
    derive: [],
  },
  {
    // Whether a person's MCP proposal card is finished for one agent: the card's sign-in step and
    // the Mate's note to the conversation that proposed it read this one answer.
    concept: "a finished MCP card",
    owner: [`${RUNTIME}/mcpFinished.ts`],
    answer: ["mcpServerFinished", "McpServerFinishedInput"],
    derive: [],
  },
  {
    // The Board task a crew card's Start is for: the taken task its fence names, else its
    // chapter's. The cards' Starts read this answer, never the conversation's takes themselves.
    concept: "a crew card's Board task",
    owner: [`${WEB}/zerops/crew/crewCardTask.ts`],
    answer: ["useCrewCardTask"],
    derive: [],
  },
  {
    // Whether a Mate's terminals are listed for a new terminal to take an id beside them, or were
    // waited for long enough: the list's reader alone says so.
    concept: "terminal list standing",
    owner: [`${WEB}/state/terminalSessions.ts`],
    answer: ["useTerminalsListed"],
    derive: [],
  },
  {
    // Where a person's act stands (design-system §9): the data layer derives it from the attempt's
    // operation record, one display function words it at 0, 1 and 10 s, and a surface draws only
    // that view; it keeps no working flag and no failure words of its own.
    concept: "act state",
    owner: [
      `${PROJECTIONS}/act.ts`,
      `${WEB}/zerops/act.ts`,
      `${WEB}/zerops/crew/crewAct.ts`,
      `${WEB}/zerops/crew/crewCardStart.ts`,
      `${WEB}/zerops/useOperationPresses.ts`,
    ],
    answer: [
      "actState",
      "ActState",
      "ActEnd",
      "actView",
      "ActView",
      "ActWords",
      "useCrewAct",
      "useCrewCardStart",
      "CrewAct",
      "CrewPressing",
      "crewCommandKey",
      "useOperationPresses",
      "OperationPresses",
      "OperationPress",
      "OPERATION_PRESS_REFUSED",
    ],
    derive: [],
  },
  {
    // What runs on an object now, in one closed set of display words: each owner's record has one
    // adapter, and a surface asks for the object, never for the record.
    concept: "what is underway on an object",
    owner: [
      `${RUNTIME}/underway.ts`,
      `${PROJECTIONS}/underway.ts`,
      `${WEB}/zerops/useServiceRestarts.ts`,
    ],
    answer: [
      "Underway",
      "UnderwayState",
      "underwayOfProcess",
      "isUnderway",
      "restartsUnderway",
      "useServiceRestarts",
    ],
    derive: ["processUnderwayState"],
  },
  {
    // The restarts an ask for a value makes: one `service-restart` per running reader, one after
    // another and each to its end, one lane per service in the tab.
    concept: "the restarts after a vault change",
    owner: [`${WEB}/components/zerops/vault/readerRestarts.ts`, `${WEB}/zerops/vaultRun.ts`],
    answer: [
      "restartInTurn",
      "notRestartedWords",
      "restartedWords",
      "restartingWords",
      "NotRestarted",
      "RestartsEnded",
      "useVaultRun",
      "useSignedInVaultRun",
      "readWhetherItStands",
    ],
    derive: [],
  },
  {
    // A conversation open's timing for HQ's open line: the page, the connection and the timeline
    // mark it; the timer alone decides an open's kind and legs.
    concept: "conversation open timing",
    owner: [`${RUNTIME}/openTiming.ts`, `${WEB}/zerops/openMarks.ts`],
    answer: ["openTiming", "markOpens"],
    derive: [],
  },
  {
    // What broke in the page, told to HQ's log with nothing a person wrote: one module says what
    // may be told and how often; the page's entry and the account only plug it in.
    concept: "browser error",
    owner: [`${WEB}/zerops/browserErrors.ts`],
    answer: ["hearBrowserErrors", "hearCaughtRender", "bindAccountBrowserErrors"],
    derive: [],
  },
  {
    // Whether a look the Mate's browser took was at a page it published, by the file zcp keeps the
    // page in: the page stands whole above the answer, so a run's report draws no picture of it.
    concept: "look at a published page",
    owner: [`${RUNTIME}/publishedPage.ts`],
    answer: ["checksPublishedPage"],
    derive: [],
  },
  {
    concept: "work state words",
    owner: [`${RUNTIME}/work/workStep.ts`, `${RUNTIME}/phaseWords.ts`],
    answer: [
      "workStep",
      "repairAsk",
      "WORK_CELLS",
      "workBuildFailed",
      "withWorkBuilds",
      "WORK_CARD_WORDS",
      "namedWorkRow",
      "heldRepositoryOf",
    ],
    derive: [],
    inputs: {
      reader: `${RUNTIME}/work/workStep.ts`,
      fields: [
        "HqChange.state",
        "HqChangeRepo.mergeRoute",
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
      "placeStands",
      "PlaceLineRead",
      "PlaceLineFacts",
      "ProductionChip",
      "ChipLabel",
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
    // One project's addresses as the place door answers them, with the project's own routings
    // listing held while drawn where the organization's are refused to the viewer; the Addresses
    // page's with our writes under way on them, from the store's operations.
    concept: "place addresses",
    owner: [
      `${PROJECTIONS}/place/applicationPlaces.ts`,
      `${PROJECTIONS}/place/placeWrites.ts`,
      `${WEB}/zerops/usePlaceAddresses.ts`,
    ],
    answer: ["usePlacePage", "usePlaceWrites", "usePlaceAddresses", "PlaceAddressesView"],
    derive: [],
    read: "`usePlacePage` for a project's addresses by key, `usePlaceWrites` for the Addresses page, `usePlaceAddresses` for the account's project, from `zerops/usePlaceAddresses.ts`",
  },
  {
    // A Mate's agents as its Agents page lists them: each account's address, plan and what is left
    // of it from the window that runs out first with that same window's reset, the agents nobody
    // signed in to, OpenCode's keys, and the share of the Mate's own account its page's door says.
    // The model selector says an account with the same row (`AccountRow`).
    concept: "a Mate's agents and their accounts",
    owner: [
      `${WEB}/components/zerops/ZeropsAgentSettings.tsx`,
      `${WEB}/components/zerops/mateAgentLeft.ts`,
      `${WEB}/components/zerops/ZeropsAgentAuthCard.tsx`,
      `${WEB}/components/zerops/AgentSettingsRow.tsx`,
      `${WEB}/components/zerops/OpenCodeAgentKeys.tsx`,
      `${WEB}/components/zerops/accounts/AccountRow.tsx`,
    ],
    answer: [
      "ZeropsAgentSettings",
      "useMateAgentLeft",
      "ZeropsAgentAuthCard",
      "AgentSettingsActions",
      "AgentAccounts",
      "OpenCodeRows",
      "AgentSettingsRow",
      "AgentRowTile",
      "OpenCodeAgentKeys",
      "useOpenCodeKeyed",
      "AccountLeft",
      "AccountRow",
      "AccountRowProps",
    ],
    derive: [],
    read: "`ZeropsAgentSettings` from `components/zerops/ZeropsAgentSettings.tsx`, `useMateAgentLeft` from `components/zerops/mateAgentLeft.ts`; an account's row from `components/zerops/accounts/AccountRow.tsx`",
  },
  {
    // A Mate's own Zerops project's services with their use and cost: Mate settings › Services
    // and the Services tab beside its conversation draw this one list.
    concept: "a Mate's services",
    owner: [
      `${WEB}/components/settingsNext/mates/MateServices.tsx`,
      `${WEB}/components/settingsNext/mates/mateServices.logic.ts`,
    ],
    answer: ["useMateServices", "MateServicesSection", "MateServicesPanel", "mateServiceLines"],
    derive: [],
    read: "`useMateServices` and `MateServicesSection`, or `MateServicesPanel` beside a conversation, from `components/settingsNext/mates/MateServices.tsx`",
  },
  {
    concept: "place rows",
    owner: [`${PROJECTIONS}/place/placeRows.ts`, `${WEB}/zerops/applicationFlow.ts`],
    answer: [
      "PlaceRowsRead",
      "PlaceRowRead",
      "PlaceRowAction",
      "PlaceRowAddress",
      "PlaceStateWord",
      "StateTone",
      "placeRowsAtom",
    ],
    derive: [],
    read: "`placeRowsAtom` from `zerops/applicationFlow.ts`",
  },
  {
    // A place that stands at no front door while its parts answer: what its row says (several
    // parts, the front door not public here, or not run here) and the ask that has the reader's
    // own Mate in the project pick one, decided by the place rows; the hook names that Mate.
    concept: "front door ask",
    owner: [`${PROJECTIONS}/place/placeRows.ts`, `${WEB}/zerops/frontDoorAsk.ts`],
    answer: ["useFrontDoorAsk"],
    derive: [],
    read: "the row's `unmarkedDoor` and action from `placeRowsAtom`, asked through `useFrontDoorAsk` from `zerops/frontDoorAsk.ts`",
    copy: {
      phrases: [
        /pick the front door/u,
        /A Mate of this project picks/u,
        /Several parts answer/u,
        /isn't public here|doesn't run here|runs in no place/u,
        /can publish it/u,
      ],
    },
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
      "colleaguesMate",
    ],
    derive: [],
    read: "`mateCards` from the work door, joined with `mateStands` through `mateCardState`",
  },
  {
    concept: "change sheet",
    owner: [
      `${PROJECTIONS}/work/changeSheet.ts`,
      `${PROJECTIONS}/work/index.ts`,
      `${WEB}/zerops/useChangeSheet.ts`,
    ],
    answer: [
      "changeSheet",
      "changeSheetOf",
      "ChangeSheetRead",
      "ChangeSheetSources",
      "ChangeSheetKey",
      "ChangeSheetDetail",
      "ChangeSheetWrite",
      "ChangeSheetLink",
      "UNREAD_CHANGE_SHEET",
      "useChangeSheetKey",
      "useChangeSheetRead",
      "useChangeSheetSide",
      "useChangeReadingShape",
      "ChangeReadingShape",
      "ChangeSheetSideAsk",
      "useChangeReviewRead",
      "useChangeAskPress",
      "useReviewFiles",
      "useSheetClock",
      "ChangeSheetTarget",
      "ChangeSheetPress",
      "ChangeSheetFiles",
      "ChangeSheetComments",
    ],
    derive: [],
    read: "`changeSheet` from the work door, joined with the tab's ask through `changeSheetOf`; on the web its surface reads its record and everything beside it through `useChangeSheetRead` and `useChangeSheetSide`, its stand-in's shape while its record is read through `useChangeReadingShape`, and a Needs you row presses its change's act through `useChangeAskPress`",
  },
  {
    concept: "release verdict",
    owner: [`${RUNTIME}/reviewVerdict.ts`, `${RUNTIME}/releaseVersion.ts`],
    answer: [
      "ReleaseOutcome",
      "ReviewPress",
      "releaseReview",
      "releaseVersionField",
      "releaseVersionSuggestions",
      "rollbackReview",
    ],
    derive: [],
    read: "`releaseReview` or `rollbackReview` for a sheet's verdict on a press and its outcome, `releaseVersionField` for the version asked, from `@t3tools/client-runtime/zerops`",
  },
  {
    concept: "git delivery",
    owner: [`${RUNTIME}/gitDelivery.ts`],
    answer: ["gitCiLine", "gitDeliveryOf", "gitRemoteLabel", "gitWhereLine"],
    derive: [],
    read: "`gitDeliveryOf` for where an environment's code goes, and `gitWhereLine`, `gitRemoteLabel` or `gitCiLine` for its words, from `@t3tools/client-runtime/zerops`",
  },
  {
    concept: "release sheet",
    owner: [
      `${WEB}/zerops/useReleaseSheet.ts`,
      `${WEB}/zerops/releaseSheet.logic.ts`,
      `${WEB}/zerops/useReleaseAsk.ts`,
      `${WEB}/zerops/useReleaseServicePlan.ts`,
    ],
    answer: [
      "ReleaseAhead",
      "RELEASE_SHEET_WORDS",
      "RELEASE_ASK_WORDS",
      "ReleaseAskAct",
      "ReleaseAskFor",
      "ReleaseAskPick",
      "ReleaseAskPress",
      "ReleaseProgress",
      "ReleaseSeatView",
      "ReleaseSheetFix",
      "ReleaseSheetGit",
      "ReleaseSheetProblem",
      "ReleaseSheetServicePlan",
      "ReleaseSheetChangeRow",
      "ReleaseSheetDataProps",
      "ReleaseSheetEffects",
      "ReleaseSheetPlanWait",
      "ReleaseSheetProject",
      "ReleaseSheetValues",
      "RollbackList",
      "RollbackSheetDataProps",
      "OutsideCommits",
      "changeTitleKey",
      "changeTitles",
      "productionBefore",
      "releaseChangeRows",
      "releaseEffectsSaid",
      "ReleaseSheetTags",
      "ReleaseTagLine",
      "releaseTagsSaid",
      "releaseFailureFix",
      "releaseOfferRows",
      "releasePlanned",
      "releaseProcessOf",
      "releaseRun",
      "releaseSeatOf",
      "releaseSheetFix",
      "releaseStopReason",
      "releaseSupportDetails",
      "servicePlanUnanswered",
      "useOfferReviewRows",
      "useReleaseAsk",
      "useReleaseNotNow",
      "useMergeNotNow",
      "useReleaseStandingAsk",
      "useReleaseDeployAnswer",
      "useReleaseSeat",
      "useReleaseSheetData",
      "useReleaseSheetProject",
      "useReleaseSheetRead",
      "useReleaseSheetReader",
      "useRollbackSheetData",
      "wayOutStepPresses",
      "releaseStoppedWords",
      "rollbackEffectsSaid",
    ],
    derive: [],
    read: "the web release and rollback surfaces read their application, flow, operations and prepared view through `useReleaseSheetRead`, `useReleaseSheetData` and `useRollbackSheetData`; a place that opens the release sheet holds its review by `ReleaseAhead`",
  },
  {
    // Put live's two doors (production's row on the card and the page) and its one sheet read
    // HQ's `put_live` operation, production's offer and the first release through these owners.
    concept: "put live",
    owner: [
      `${WEB}/zerops/putLive.ts`,
      `${WEB}/zerops/putLive.logic.ts`,
      `${WEB}/components/zerops/usePutLiveSheet.ts`,
      `${WEB}/zerops/productionPlan.logic.ts`,
      `${WEB}/zerops/useProductionPlan.ts`,
      `${WEB}/zerops/publicParts.logic.ts`,
      `${WEB}/zerops/usePublicParts.ts`,
      `${WEB}/zerops/useFirstReleaseReads.ts`,
    ],
    answer: [
      "ElsewhereRepositories",
      "FirstReleaseAhead",
      "PRODUCTION_SLOT_WORDS",
      "PUT_LIVE_AFTER_CREATION",
      "ProductionSlot",
      "PutLiveService",
      "PutLiveShapeChoice",
      "PutLiveSheetView",
      "PutLiveStanding",
      "useProductionSlot",
      "usePutLiveSheet",
      "usePutLiveStanding",
      "useProductionPlan",
      "usePublicParts",
      "useOpenNextRelease",
    ],
    derive: [],
    read: "production's row reads `useProductionSlot`, the sheet `usePutLiveSheet`, and the app bar `usePutLiveStanding`; a page offering Put live holds the sheet's reads by `FirstReleaseAhead`",
  },
  {
    // The conversation's head: the button's count and the panel's groups come from one view of the
    // bar's answer, and a row's act is sent as the Draft's own card and its Needs you row send it.
    // Off the conversation (a Mate's main preview) the count is that view of the bar over the same
    // task reads, and its press opens the conversation with the panel asked open.
    concept: "a Mate's tasks panel",
    owner: [
      `${WEB}/components/chat/appBar/tasksPanel.logic.ts`,
      `${WEB}/components/chat/appBar/projectTaskReads.ts`,
      `${WEB}/zerops/mateTasksAsk.ts`,
    ],
    answer: [
      "TasksPanelView",
      "tasksPanelView",
      "useProjectTaskReads",
      "useMateTaskCounts",
      "useMateOpenRows",
      "NOTHING_TO_RELEASE",
      "useOpenMateTasks",
      "useMateTasksAsked",
    ],
    derive: [],
    read: "the head's tasks button and panel read `tasksPanelView` of `mateBar`'s answer over `useProjectTaskReads`; off the conversation the counts are `useMateTaskCounts` and the press `useOpenMateTasks`, which the head takes through `useMateTasksAsked`; a listed Draft's one act (`MateBarAct`, from `workAskPress`) is pressed through `useChangeAskPress`",
  },
  {
    // The side panel beside a conversation: the tabs a person opened (one store, per conversation)
    //, which pages there are and which the person may open, and the strip that draws them.
    concept: "a conversation's side panel",
    owner: [
      `${WEB}/rightPanelStore.ts`,
      `${WEB}/rightPanelKinds.ts`,
      `${WEB}/components/RightPanelTabs.tsx`,
      `${WEB}/components/RightPanelPage.tsx`,
      `${WEB}/components/useRightPanelSurfaceClosers.ts`,
      `${WEB}/components/useRightPanelSurfaceOpeners.ts`,
      `${WEB}/components/chat/conversationPanelStandIn.logic.ts`,
      `${WEB}/components/chat/conversationWatch.ts`,
      `${WEB}/components/zerops/panelDoors.logic.ts`,
      `${WEB}/zerops/openInMatePanel.tsx`,
    ],
    answer: [
      "useRightPanelStore",
      "selectThreadRightPanelState",
      "ThreadRightPanelState",
      "RightPanelSurface",
      "RightPanelKind",
      "RightPanelLauncherKind",
      "RIGHT_PANEL_KINDS",
      "resolveRightPanelAvailability",
      "panelAvailability",
      "conversationPanel",
      "panelDraws",
      "usePanelDraws",
      "surfaceActions",
      "SurfaceAction",
      "SurfacePageStates",
      "useRightPanelSurfaceClosers",
      "useRightPanelSurfaceOpeners",
      "openSiteInPanel",
    ],
    derive: [],
    read: "the panel draws `conversationPanel` of the stored tabs and the person's reach; a page is offered by `resolveRightPanelAvailability` under `panelAvailability`, listed by `surfaceActions`; a press elsewhere opens one through the store's own presses or `openSiteInPanel`",
  },
  {
    // What changed in a conversation's code that is not merged yet, live from git on the Mate's
    // computer: the side panel's Code. A change's own files are its sheet's (`change sheet`).
    concept: "what changed in a conversation's code",
    owner: [
      `${WEB}/components/CodeChanges.tsx`,
      `${WEB}/components/diffs/AnnotatableCodeView.tsx`,
      `${WEB}/components/DiffPanel.logic.ts`,
      `${WEB}/components/useDiffRepositories.ts`,
      `${WEB}/diffPanelStore.ts`,
      `${WEB}/diffFileActions.ts`,
      `${WEB}/lib/baseRefChoices.ts`,
      `${WEB}/lib/diffFileContents.ts`,
    ],
    answer: [
      "CodeChanges",
      "useDiffPanelStore",
      "DiffChoice",
      "DiffRenderMode",
      "useUncommittedPaths",
    ],
    derive: [],
    read: "`CodeChanges` over the conversation's repositories; what it shows and how is kept in `useDiffPanelStore`; what is not committed in one checkout is `useUncommittedPaths`",
  },
  {
    // The empty link opens the overview on Mine or All: from the organization's remembered landing
    // before HQ answers, corrected by HQ's answer.
    concept: "the empty link's landing",
    owner: [`${WEB}/zerops/homeLanding.ts`],
    answer: ["useHomeLanding", "useHomeLandingSettles"],
    derive: [],
    read: "the empty link runs `useHomeLanding`; the overview page runs `useHomeLandingSettles` with its filter",
  },
  {
    // Hold, Keep on the latest main and Update are one operation each, whichever surface sends it:
    // the Mate's ⋯ menu and its main preview's Update.
    concept: "a Mate's stage presses",
    owner: [`${WEB}/zerops/useMainPreviewUpdate.ts`],
    answer: ["StagePress", "mateStageWrite", "useMainPreviewUpdate", "MainPreviewUpdate"],
    derive: [],
    read: "the menu sends `mateStageWrite(press, projectId)`; the main preview's Update is `useMainPreviewUpdate`",
  },
  {
    // Add a Stage's sheet and the project's own Stage form read the project, HQ's `environment`
    // operation and what HQ found where it refused the Stage through these owners.
    concept: "add a stage",
    owner: [`${WEB}/zerops/addStage.logic.ts`, `${WEB}/components/zerops/useStageSheet.ts`],
    answer: ["StageSheetModel", "useSheetProject", "useStageSheet"],
    derive: [],
    read: "the Stage sheet reads `useStageSheet`, the project's own Stage form `useSheetProject`; its dialog's facts `stageFacts`",
  },
  {
    concept: "HQ findings",
    owner: [`${RUNTIME}/hq/problems.ts`],
    answer: ["environmentFindings", "problemPresentation", "problemSaid", "problemsFix"],
    derive: [],
    read: "HQ's findings on a rollout are said through `problemSaid`, one statement each with who acts next; a sheet's fix comes from `problemsFix`",
  },
  {
    concept: "change conversation",
    owner: [`${RUNTIME}/changeConversation.ts`, `${WEB}/zerops/useChangeDiscussion.ts`],
    answer: [
      "ChangeDiscussion",
      "changeAskLabel",
      "changeHandedPrompt",
      "conversationRows",
      "useChangeDiscussion",
    ],
    derive: [],
    read: "a change's comments are read through `useChangeDiscussion` and drawn as `conversationRows`, the reader's own marked",
  },
  {
    concept: "the schedule proposed in a conversation",
    owner: [`${WEB}/components/ask/scheduleAsk.logic.ts`],
    answer: ["useScheduleAsk", "scheduleAskRequest"],
    derive: [],
    read: "`useScheduleAsk` reads the project's schedules and the answer to this card's own press",
  },
  {
    concept: "picture ask answers",
    owner: [`${WEB}/components/ask/pictureAsk.logic.ts`],
    answer: ["PictureAnswer", "pictureAnswersOf"],
    derive: [],
    read: "what a picture ask has had answered comes from `pictureAnswersOf`, each step's picture as the person's message carries it (`PictureAnswer`)",
  },
  {
    // A picture on another site is shown only when asked (Karel 12-21, audit L-9): which sites
    // are the reader's own, the page's and the Mate server's.
    concept: "the reader's own picture sites",
    owner: [`${WEB}/assets/ownPictureOrigins.ts`],
    answer: ["useOwnPictureOrigins"],
    derive: [],
    read: "which sites a text's picture loads from at once comes from `useOwnPictureOrigins`; any other waits for the person's Show",
  },
  {
    concept: "a Mate picture's size",
    owner: [`${WEB}/assets/mateImageSize.ts`],
    answer: ["useMateImageSize"],
    derive: [],
    read: "the size a Mate's picture stands at before its bytes comes from `useMateImageSize`, which asks it while the picture is drawn",
  },
  {
    // A new Mate's addresses (Karel #1172): where a birth's address leads once HQ answers, and
    // where a ready opening shows its conversation, so no address holds an id only one browser has.
    concept: "a new Mate's address",
    owner: [`${WEB}/zerops/mateAddress.ts`],
    answer: ["useBirthAddress", "readyConversationPlace", "ReadyConversationPlace"],
    derive: [],
    read: "where `/mate/new/$birthId` leads comes from `useBirthAddress`; where a ready Mate page shows its conversation comes from `readyConversationPlace`",
  },
  {
    // The organization's tier tags (`@t3tools/shared/hqTierTags`, Karel #1096): HQ's setting, read
    // while Settings → Zerops shows it; what the row shows and offers by the reader's role.
    concept: "organization tier tags",
    owner: [`${WEB}/zerops/useOrgTierTags.ts`, `${WEB}/zerops/tierTags.logic.ts`],
    answer: ["useOrgTierTags", "TierTagsRow", "TierTagsShown", "TIER_TAGS_NOT_ADMIN"],
    derive: [],
    read: "the organization's tier tags row comes from `useOrgTierTags`",
  },
  {
    // An application's public links (`@t3tools/shared/hqArtifacts`, mate-hq spec/artifacts.md):
    // HQ's list, read while a page's link popover or the project's Links page shows it; what each
    // shows and offers by the reader's verb rule.
    concept: "an application's public links",
    owner: [`${WEB}/zerops/useAppLinks.ts`, `${WEB}/zerops/appLinks.logic.ts`],
    answer: [
      "usePageLink",
      "PageLinkPresses",
      "useLinksPage",
      "useLinksCount",
      "PageLinkView",
      "LinksPageView",
      "LinkRowView",
      "LinkMaker",
      "LinkMakers",
      "pageLinkView",
      "linksPageView",
      "linkMakerWords",
      "linkOpensUntil",
      "LINK_OPENS_FOR_ANYONE",
      "LINK_MADE_BY_DEVELOPERS",
      "LINK_LIVES",
      "DESIGN_LINK_OPENS",
      "useDesignLink",
      "DesignLinkInput",
    ],
    derive: [],
    read: "a page's link comes from `usePageLink`, a design's from `useDesignLink`, the project's links from `useLinksPage` and `useLinksCount`",
  },
  {
    // What rebuilds by itself after Accept and after a merge to main, at the organization, a
    // project and a Mate (`@t3tools/shared/hqFollow`, HQ spec/follow.md, Karel #1144): HQ's
    // setting, read while a screen shows it; each row's value, where it comes from and its Change.
    concept: "follow settings",
    owner: [`${WEB}/zerops/useFollowSettings.ts`, `${WEB}/zerops/follow.logic.ts`],
    answer: [
      "useFollowSettings",
      "FollowRow",
      "FollowRows",
      "FollowLevel",
      "FollowLevelName",
      "FollowRequest",
      "FollowValue",
      "followRows",
      "followFromWords",
      "FOLLOW_TITLES",
    ],
    derive: [],
    read: "a level's After Accept and After merge to main rows come from `useFollowSettings`",
  },
  {
    // A Stage's own source and After merge rule, its row's words and its Update (HQ
    // spec/structure.md Stage, spec/follow.md level environment, Karel 2026-12-19): HQ carries each
    // Stage on navigation's environments; its writes go by the Stage's environment name.
    concept: "Stage settings",
    owner: [
      `${WEB}/zerops/stage.logic.ts`,
      `${WEB}/zerops/useStageSettings.ts`,
      `${WEB}/zerops/useStageUpdate.ts`,
      `${WEB}/zerops/useStageRemoval.ts`,
    ],
    answer: [
      "StageDraft",
      "StageRule",
      "StageRowFacts",
      "StageRecord",
      "NEW_STAGE_DRAFT",
      "stageRowOf",
      "stageRuleWord",
      "stageRuleChoices",
      "stageRuleChoiceWords",
      "branchProblem",
      "draftSource",
      "sourceNameOf",
      "stageDraftProblem",
      "newStageName",
      "stageStartOf",
      "stageSlug",
      "useStageSettings",
      "useStageRecord",
      "StageSettingsWrites",
      "useStageUpdate",
      "StageUpdates",
      "useStageRemoval",
      "StageRemovalFacts",
      "stageRemovalSaid",
      "stageDeploysOf",
    ],
    derive: [],
    read: "a Stage's record comes from `useStageRecord`, its row's words from `stageRowOf`, its writes from `useStageSettings` and `useStageUpdate`, its Remove… from `useStageRemoval`",
  },
  {
    // A Mate reads Stage and Production with its owner's access, which HQ keeps and renews (HQ
    // spec/observe.md): when a session records it by itself, and to whom the Mate's page says it
    // is missing, with the press that gives it.
    concept: "a Mate's access to Stage and Production",
    owner: [`${PROJECTIONS}/observeAuthorization.ts`],
    answer: ["authorizesObserveByItself", "automaticObserveRequestId", "observeMissing"],
    derive: [],
    read: "whether a Mate's page says its access is missing comes from `observeMissing`",
  },
  {
    // Whether a Draft's or Preview's page lets Mate's pane frame it: the page's own Mate reads its
    // headers when the pane opens it (`zerops.frame.check`, Karel 12-17 #904); the pane draws it.
    concept: "page framing refusal",
    owner: [`${WEB}/zerops/useFrameRefusal.ts`],
    answer: ["useFrameRefusal", "FrameAnswer"],
    derive: ["pageFraming"],
    read: "whether the pane's page refuses to be framed, fails or is still checked comes from `useFrameRefusal`",
  },
  {
    concept: "HQ picture",
    owner: [`${WEB}/zerops/useProjectedHqPicture.ts`],
    answer: [
      "ChangePictureState",
      "HqPictureSource",
      "addressOrigin",
      "descriptionPicture",
      "useHqPictureSource",
      "useProjectedHqPicture",
      "useProjectedTaskPicture",
    ],
    derive: [],
    read: "a picture HQ keeps is read as the person through `useProjectedHqPicture`; whether a description's picture is HQ's comes from `descriptionPicture`",
  },
  {
    // What a change's card says of it, for the card and for who says it without drawing it: a call.
    concept: "change card's facts",
    owner: [`${PROJECTIONS}/changeCardOf.ts`, `${PROJECTIONS}/work/changeMoment.ts`],
    answer: [
      "changeCardOf",
      "changeCardFacts",
      "cardsAround",
      "CardsAround",
      "changeMomentOf",
      "ChangeCardRead",
      "ChangeMoment",
    ],
    derive: [],
    read: "`changeCardOf`, or `cardsAround` for a whole application, from `@t3tools/client-runtime/data/projections/changeCardOf`, worded by `changeCard`; the card on screen, which has the moment, reads `changeCardFacts`",
  },
  {
    concept: "work sheet facts",
    owner: [`${WEB}/components/zerops/board/taskLife.logic.ts`],
    answer: ["SheetFacts", "SheetSubject", "pullRequestLink", "sheetFacts", "taskSheetPath"],
    derive: [],
    read: "a work sheet's facts under its stops come from `sheetFacts`, a task's and a change's alike",
  },
  {
    // The Crew tab's switch shows the crew's own setting whether or not it has a lead yet, and is
    // offered only once one leads: it never flips as a lead is seated.
    concept: "a crew's lead asks before building",
    owner: [`${WEB}/components/zerops/crew/CrewEditors.logic.ts`],
    answer: ["crewAsksFirst"],
    derive: [],
  },
  {
    // The crews card, the crew's card in the chat and its side panel say one time of a piece.
    concept: "how long a crew's piece has taken",
    owner: [`${RUNTIME}/crew/crewPieceTime.ts`],
    answer: ["CrewPieceTime", "crewPieceTime"],
    derive: [],
    read: "a piece's row carries it as `time` (`CrewRunPiece`, `CrewCardPiece`), drawn by `PieceClock`; `crewPieceTime` from `@t3tools/client-runtime/zerops/crew/crewPieceTime` for a task read raw",
  },
  {
    // The crews card, the crew's card in the chat, a proposed crew and a crewmate's own page name
    // one crewmate's agent, model and effort alike.
    concept: "what a crewmate runs on",
    owner: [`${RUNTIME}/crew/crewRunsOn.ts`],
    answer: [
      "crewEffortDescriptor",
      "crewEffortOptions",
      "crewModelOptions",
      "crewRunsOn",
      "CrewRunsOnMark",
      "CrewRunsOnMarks",
      "crewRunsOnMarks",
      "crewRunsSaid",
    ],
    derive: [],
    read: "`crewRunsOnMarks` from `@t3tools/client-runtime/zerops/crew/crewRunsOn` for each crewmate's agent's mark and its words, drawn by `RunsOnMark`; `crewRunsOn` for one crewmate's login, model and effort by name; `crewRunsSaid` for what a whole crew runs on, each agent once",
  },
  {
    // Someone new in a crew starts on what the Mate itself runs, where its seat allows that login.
    concept: "what someone new in a crew runs on",
    owner: [`${WEB}/components/zerops/crew/CrewEditors.logic.ts`, `${WEB}/zerops/useBoardTasks.ts`],
    answer: ["crewNewRunsOn", "useMateModel"],
    derive: [],
    read: "`useMateModel` from `zerops/useBoardTasks.ts`: the Mate's main conversation's model selection; `crewNewRunsOn` turns it into a new crewmate's login, model and effort",
  },
  {
    concept: "crew task sheet",
    owner: [`${WEB}/zerops/useCrewTaskSheet.ts`, `${WEB}/zerops/crew/crewmateFace.ts`],
    answer: [
      "CrewTaskSheet",
      "CrewmateFace",
      "crewLandCommand",
      "crewShownReview",
      "crewTaskSheetVerdict",
      "useCrewTaskPress",
      "useCrewTaskSheet",
      "useCrewPieceDiff",
      "CrewPieceDiffRead",
      "writePieceChangeAsk",
    ],
    derive: [],
    read: "a crew piece's sheet reads its piece, faces, story and reader through `useCrewTaskSheet`, and sends its presses through `useCrewTaskPress`",
  },
  {
    // Put live shows the way there while nothing can go out, and at Zerops' project limit its press
    // is the way out: both read one door, whatever the project has open.
    concept: "what stands before a first release",
    owner: [
      `${WEB}/zerops/firstMerge.logic.ts`,
      `${WEB}/zerops/useFirstMerge.ts`,
      `${WEB}/zerops/useProjectLimit.ts`,
    ],
    answer: ["FirstMergeDoor", "StepAhead", "setupStepsAhead", "useFirstMerge", "useProjectLimit"],
    derive: ["firstMergeOf", "firstMergePress", "stepsAhead"],
  },
  {
    // A crew writes for the agent, into its running turn or as its next; the person reads what of it is
    // theirs to know, in one place.
    concept: "what a crew told an agent, and by whom",
    owner: [`${WEB}/zerops/crew/crewTold.ts`, `${WEB}/zerops/crew/useCrewTold.ts`],
    answer: ["CrewTold", "CrewToldBy", "CrewToldHere", "CrewToldNote", "crewToldOf", "useCrewTold"],
    derive: [],
  },
  {
    concept: "why the crew a task's Take named did not take it, as its card says it",
    owner: [`${WEB}/components/zerops/crew/useCrewNotTaken.ts`],
    answer: ["CrewNotTaken", "useCrewNotTaken"],
    derive: [],
  },
  {
    // The crew writes a person's message into the conversation itself, minutes later at times.
    concept: "a person's message on its way to a crewmate",
    owner: [`${WEB}/components/chat/crewSending.ts`],
    answer: ["beginCrewSending", "crewSendingOf", "useCrewSending"],
    derive: [],
    read: "both senders (`useConversationSend`, `LeftSend`) begin it with `beginCrewSending`; the conversation draws what `useCrewSending` from `components/chat/crewSending.ts` still holds",
  },
  {
    // The Crew tab's card and the crews' card under the top bar give a crew a task by one press, and
    // say the same of a crew that has none.
    concept: "a crew with no task, and giving it one",
    owner: [`${WEB}/zerops/crew/useCrewGiving.ts`, `${WEB}/zerops/crew/useCrewResting.ts`],
    answer: ["CrewGiving", "CrewNewTask", "CrewResting", "useCrewGiving", "useCrewResting"],
    derive: [],
  },
  {
    // Every press on a crew's task (its row in the Mate's and the crews' cards, its task in the
    // Crew tab) opens the work where `crewRunOpen` says, and a run no Draft or Board task holds
    // opens its task's sheet read off the crew's own feed.
    concept: "a crew's work, opened",
    owner: [`${WEB}/zerops/crew/useOpenCrewWork.ts`, `${WEB}/components/ask/useCrewRunSheet.ts`],
    answer: ["CrewWorkOpen", "useOpenCrewWork", "CrewRunSheetTarget", "useCrewRunSheet"],
    derive: [],
    read: "`useOpenCrewWork` opens a crew's task as its sheet over the page, where `crewRunOpen` from `@t3tools/client-runtime/zerops/mateBar` says; the `crew-run` sheet reads its task through `useCrewRunSheet`",
  },
  {
    concept: "crew task card",
    owner: [
      `${WEB}/components/ask/crewOnCard.logic.ts`,
      `${WEB}/components/ask/useCrewTaskCard.ts`,
      `${WEB}/components/ask/crewTaskPanel.ts`,
    ],
    answer: [
      "CrewCardSheet",
      "crewCardSheet",
      "CrewTaskPanelRead",
      "useCrewTaskPanel",
      "useCrewTaskPanelFeed",
      "CrewCardAct",
      "CrewCardActions",
      "CrewCardPress",
      "CrewCardReply",
      "CrewCopy",
      "crewCopiesMade",
      "CrewLineEnd",
      "CrewOfferAct",
      "CrewOnCard",
      "CrewOnCardInput",
      "CrewPressUnderWay",
      "CrewProposal",
      "CrewRunOffer",
      "CrewTaskFrameRead",
      "crewHoldsPieces",
      "crewLineUpSeats",
      "crewOnCard",
      "editStandingCrew",
      "isCrewOfferAct",
      "replyUnderPress",
      "saveCrewGoal",
      "useCrewCardAsk",
      "useCrewCardNotNow",
      "useCrewRunOffer",
      "useCrewTaskFrame",
    ],
    derive: [],
    read: "a task a crew takes draws its crew from `crewOnCard`, on the lifecycle card and in its side panel alike; a host reads who the card names through `useCrewTaskFrame` and a crew offered for a task through `useCrewRunOffer`",
  },
  {
    concept: "review opening",
    owner: [`${WEB}/zerops/review.ts`, `${WEB}/zerops/reviewQueue.logic.ts`],
    answer: [
      "OpenReview",
      "OpenReviewOptions",
      "QueuedDone",
      "QueuedTarget",
      "ReviewContext",
      "ReviewQueue",
      "ReviewQueueContext",
      "ReviewQueueControl",
      "ReviewQueueView",
      "ReviewTarget",
      "ShownReviewContext",
      "queuedKey",
      "reviewQueueAfterPress",
      "reviewQueueHolds",
      "reviewQueueOrder",
      "reviewQueueSide",
      "reviewQueueStart",
      "reviewQueueView",
      "reviewQueueWith",
      "reviewTargetKey",
      "useOpenReview",
      "useReviewQueue",
      "useReviewShows",
    ],
    derive: [],
    read: "a surface opens a review, reads what the open review shows and steps its queue through `useOpenReview`, `useReviewShowsChange` and `useReviewQueue`; the review's provider holds them with `ReviewContext`, `ShownChangeContext` and `ReviewQueueContext`",
  },
  {
    concept: "repository lines",
    owner: [`${PROJECTIONS}/project/repositoryLines.ts`, `${PROJECTIONS}/project/index.ts`],
    answer: [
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
    read: "`repositoryLines` from the project door",
  },
  {
    concept: "preview wake",
    owner: [`${WEB}/components/zerops/mateBrowser/usePreviewWake.ts`],
    answer: ["usePreviewWake", "useCopyStart"],
    derive: [],
    read: "`usePreviewWake` beside the Browser: it wakes an asleep preview once it is shown, read through `previewWakeView`; `useCopyStart` on a stopped part's tile: its press sends the same wake, read through `copyStartView`",
  },
  {
    // Who merges and releases a project, and its draft settings, as HQ's navigation holds them; one
    // write through the account's operations (`set-mergers`).
    concept: "who merges a project",
    owner: [
      `${WEB}/zerops/useAppMergers.ts`,
      `${WEB}/components/zerops/projectMerging/projectMerging.logic.ts`,
    ],
    answer: [
      "useAppMergers",
      "AppMergers",
      "MergingPress",
      "MergersSaved",
      "StandingMergers",
      "mergingRequest",
    ],
    derive: [],
    wireTypes: ["HqMergersRequest"],
    read: "a project's settings page and its Merging row read and set it through `useAppMergers`",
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
    ],
    derive: [],
    read: "`projectAccessOf` over the reads `useProjectAccessReads` holds",
  },
  {
    concept: "inviting a person from a project",
    owner: [`${WEB}/components/settingsNext/access/useProjectInvite.tsx`],
    answer: ["useProjectInvite"],
    derive: [],
    read: "`useProjectInvite` on a project's access page and its own page: Invite for who may (`teamOffers`), and its dialog",
  },
  {
    concept: "who reaches a new project",
    owner: [`${PROJECTIONS}/hqNewProjectAccess.ts`, `${WEB}/zerops/useNewProjectAccess.ts`],
    answer: ["NewProjectAccessRead", "newProjectAccess", "NewProjectKind", "useNewProjectAccess"],
    derive: [],
    read: "`useNewProjectAccess` in a creation dialog: HQ's own answer, asked as the dialog opens",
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
      `${RUNTIME}/releaseEnded.ts`,
      `${RUNTIME}/work/placeLine.ts`,
      `${RUNTIME}/release.ts`,
    ],
    answer: [
      "projectFlow",
      "productionStanding",
      "releaseFacts",
      "releaseStep",
      "flowReleaseOf",
      "lastReleaseFailure",
      "liveRelease",
      "releaseMoment",
      "rollBackTags",
      "rollBackTarget",
    ],
    derive: ["releaseFailure"],
    restricted: ["releaseFailureWords"],
    inputs: {
      reader: `${RUNTIME}/releaseFacts.ts`,
      fields: ["FlowReleaseRow.rollBack", "ReleaseRollout.leftOut"],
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
    read: "projectFlow's releaseFailure, productionStanding, releaseFacts, releaseStep, flowReleaseOf, liveRelease, or releaseMoment; a row's `word` is its one word, its `failure` HQ's answer of how it did not go live",
  },
  {
    // One call may deploy several services: each has its own card, dock line and end, or none yet.
    concept: "each service's deploy of one batch",
    owner: [`${RUNTIME}/model/builders/deploy.ts`],
    answer: ["splitBatchDeploy"],
    derive: [],
  },
  {
    // What a person may press on a failed deploy, wherever the failure is said: a place's Work
    // page, a release's failed step in its sheet and Put live's read this one decision, over
    // facts each reads from the same sources and `wayOutInputOf` alone turns into its input: HQ's
    // finding on the job the step draws (its cause), the key as it is now, what is on its way,
    // HQ's offer of Run again, and the person's own Mate. A release's step reads its facts
    // through `useReleaseWayOut`, and its heading's cause through `useReleaseFinding`.
    concept: "a failed deploy's way out",
    owner: [`${RUNTIME}/flow/wayOut.ts`, `${WEB}/zerops/useReleaseWayOut.ts`],
    answer: [
      "failedDeployWayOut",
      "deployCauseOf",
      "wayOutInputOf",
      "releaseFailedJob",
      "DEPLOY_NOT_BUILT",
      "WayOut",
      "WayOutFacts",
      "WayOutPress",
      "useReleaseWayOut",
      "useReleaseFinding",
      "ReleaseWayOut",
      "ReleaseRunAgain",
      "ReleaseWayOutFacts",
    ],
    derive: [],
    read: "`failedDeployWayOut(wayOutInputOf(facts))` from `@t3tools/client-runtime/zerops/flow`, a release's facts from `useReleaseWayOut`",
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
    // Who a person recorded by their Zerops user id (an approver, a commenter, a press) is to the
    // reader: "you", a colleague by the name the organization's member list gives, or nobody known.
    concept: "a recorded person as the reader names them",
    owner: [`${WEB}/zerops/useZeropsMateOwners.ts`],
    // The reader's own name, as the notes they sign on a design's canvas carry it.
    answer: ["useRecordedPerson", "useViewerCalled"],
    derive: [],
  },
  {
    // Whether a Mate is on its way off Zerops and, stopped, whose Continue it waits for: the row,
    // the card, the conversation and the Stage say it in one wording.
    concept: "a Mate's deletion on its way, and whom it waits for",
    owner: [
      `${PROJECTIONS}/mateDeletion.ts`,
      `${WEB}/zerops/mateNoticeVoice.ts`,
      `${WEB}/zerops/useZeropsMateOwners.ts`,
    ],
    answer: [
      "mateGoing",
      "mateDeletionOf",
      "mateDeletionWaitLine",
      "mateDeletionWaitingText",
      "deletionNotice",
      "useDeletionWaitsOnName",
    ],
    derive: [],
  },
  {
    // A waiting ask's Mate as zcp names it ("Billing - Vera"): its own name and its project's.
    concept: "the Mate a waiting ask goes to, by name",
    owner: [`${RUNTIME}/model/mateMessage.ts`],
    answer: ["askedMateNames"],
    derive: [],
  },
  {
    // Who may ask a Mate (Karel 12-21 22:13): HQ's navigation says it, its owner sets it in place.
    concept: "who may ask a Mate",
    owner: [`${WEB}/zerops/useMateAsks.ts`],
    answer: ["useMateAsksSetting"],
    derive: [],
  },
  {
    // The Mates a conversation names with `@`: the person's own from navigation, colleagues'
    // as the conversation's Mate hears them from HQ, each with why an ask of it may wait.
    concept: "the Mates a conversation may name",
    owner: [`${WEB}/zerops/mateMentions.ts`],
    answer: ["useMentionableMates", "useMatePeersReadAgain"],
    derive: [],
  },
  {
    // Who a page draws as signed in: Zerops' answer, and until it comes the person this browser
    // keeps for the account the session host opened. The session provider draws from this answer.
    concept: "the person a page draws",
    owner: [`${WEB}/zerops/personMemory.ts`],
    answer: ["drawnPerson", "rememberPerson"],
    derive: [],
  },
  {
    // What the model picker offers: the Mate's own list, and until it answers the one this browser
    // last had of it; a conversation's model the same way.
    concept: "the models a Mate offers",
    owner: [`${WEB}/zerops/modelMemory.ts`],
    answer: ["useOfferedAgents", "useRememberConversationModel"],
    derive: [],
  },
  {
    // The account panel, the keys and Search move a person among their organizations in one way: what
    // the list holds and in what groups and words, the switch itself, which were opened last, how
    // much waits in the others and which of them the person muted.
    concept: "the person's organizations and the switch among them",
    owner: [
      `${WEB}/components/zerops/useOrganizationSwitch.ts`,
      `${WEB}/components/zerops/OrganizationKeys.tsx`,
      `${WEB}/zerops/organizationsOpened.ts`,
      `${WEB}/zerops/otherOrganizations.ts`,
      `${WEB}/components/zerops/OrganizationSwitch.logic.ts`,
      `${PROJECTIONS}/hqOtherWaits.ts`,
    ],
    answer: [
      "OtherWait",
      "OtherWaits",
      "needsElsewhere",
      "neededElsewhereWords",
      "organizationGroups",
      "organizationWord",
      "rememberSaid",
      "useMutedOrganizations",
      "useOtherOrganizationsWaits",
      "useOtherOrganizationsWhole",
      "useOtherOrganizationsAgain",
      "useOtherOrganizationsFollow",
      "useOrganizations",
      "useSwitchOrganization",
      "useOrganizationKeys",
      "OrganizationAnnouncer",
      "useOrganizationsOpened",
      "useRecordOrganizationOpened",
    ],
    derive: [],
  },
  {
    // The jump box's order (⌘K): the Mates this person opened last in this browser.
    concept: "Mates last opened here",
    owner: [`${WEB}/zerops/matesOpened.ts`],
    answer: ["useMatesOpened", "useRecordMateOpened"],
    derive: [],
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
      `${PROJECTIONS}/mate/mateComputer.ts`,
      `${PROJECTIONS}/mate/mateContainers.ts`,
      `${PROJECTIONS}/mate/mateMoment.ts`,
      `${PROJECTIONS}/mate/mateName.ts`,
      `${PROJECTIONS}/mate/mateSignInAsk.ts`,
      `${PROJECTIONS}/mate/projectMates.ts`,
      `${PROJECTIONS}/mate/mateStanding.ts`,
      `${PROJECTIONS}/mate/mateStands.ts`,
      `${PROJECTIONS}/mate/mateState.ts`,
    ],
    answer: [
      "mateStandingOf",
      "matePress",
      "mateContainerVerbs",
      "mateAwake",
      "mateComputerOf",
      "mateMomentOf",
      "placedMateName",
      "mateRow",
      "orgMateRows",
      "matesStopped",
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
    read: "`mateRow`, `orgMateRows`, `matesStopped`, `matePage`, `mateSignInAsks`, `projectMates`, `projectMatesInOrder`, `orgMateOrder`, `mateSigners` or `readerReach` from `@t3tools/client-runtime/data/projections/mate`",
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
      "useAskedMateWord",
      "mateFaceView",
      "mateLineOf",
      "mateWithCrews",
      "mateRunOf",
      "MateCrewsGlance",
      "MateFaceAsk",
      "MateFaceView",
      "MateFaceInputs",
      "MateFaceCandidate",
    ],
    derive: [],
    read: "`useMateFaceLine`, `useMateFaceViews` or `useAskedMateWord` (what an asked Mate is on) from `components/zerops/mateFaceLine.ts`",
  },
  {
    // The person's own Chief heads the menu and is none of its rows: the menu's top row and Needs you
    // both read it here.
    concept: "the person's own Chief among the Mates",
    owner: [`${WEB}/zerops/useZeropsCandidates.ts`],
    answer: ["ownChiefCandidateAtom"],
    derive: [],
  },
  {
    concept: "candidate holding",
    owner: [`${WEB}/zerops/useZeropsCandidates.ts`],
    answer: [
      "candidateHoldingAtom",
      "useCandidateHolding",
      "useCandidateHoldings",
      "CandidateHolding",
    ],
    derive: [],
    read: "`useCandidateHolding` (one project) or `useCandidateHoldings` (several) from `zerops/useZeropsCandidates.ts`: what a candidate's project holds, its services and addresses, so one project's answer redraws only its own row",
  },
  {
    concept: "an environment's merged changes",
    owner: [`${RUNTIME}/groupRows.ts`],
    answer: ["mergedChangesHere"],
    derive: [],
  },
  {
    // Every line that says a Mate's operation stopped draws HQ's offered End and Continue beside it:
    // the Mate page's alert, its Mates-tab card and its menu row take them from its verbs.
    concept: "a Mate's verbs and its stopped operation's presses",
    owner: [
      `${WEB}/components/zerops/mateActions/useMateActions.tsx`,
      `${WEB}/components/zerops/mateActions/mateMenu.logic.ts`,
    ],
    answer: ["useMateActions", "mateOperationPresses", "useOwnMateDelete"],
    derive: [],
    read: "`mateOperationPresses(useMateActions(…).actionsFor(candidate).entries)`: the End and Continue HQ offers for a Mate's stopped operation, which every surface drawing its stopped line draws; `useOwnMateDelete(projectId)`: a Stage's own Mate, its name, its deletion and its press, for the Stage's Remove dialog whose press deletes that Mate",
  },
  {
    // HQ keeps what the merged app needs and what its person answered; its words, cost and presses
    // are said once, so Needs you, the merged app and a move never word or answer it apart.
    concept: "a service a Mate's merged app needs",
    owner: [`${RUNTIME}/mateServiceAsks.ts`, `${WEB}/components/zerops/ServiceAnswers.tsx`],
    answer: [
      "mateServiceAsks",
      "MateServiceAsks",
      "askedServiceName",
      "SERVICE_ASK_WORDS",
      "useServiceAnswers",
    ],
    derive: [],
    read: "`useServiceAnswers(projectId, services)` from `components/zerops/ServiceAnswers.tsx`: Create and Not now with what each press said, and why the person is asked",
  },
  {
    // A move is the permission for exactly the services it showed at the press.
    concept: "what a Mate's move creates",
    owner: [
      `${WEB}/components/zerops/ZeropsMoveToGroupDialog.logic.ts`,
      `${WEB}/components/zerops/ZeropsMoveToGroupDialog.tsx`,
    ],
    answer: ["moveReview", "MoveStart"],
    derive: [],
  },
  {
    concept: "what a failed send says of its message",
    owner: [`${WEB}/zerops/sendRefusal.ts`],
    answer: ["continueTooLate", "sendUnanswered"],
    derive: [],
    read: "`continueTooLate` from `zerops/sendRefusal.ts`: a queued Try again or Continue the engine refused, as a run already went on with it or newer work came after it, is dropped with its words, never held to be sent again; `sendUnanswered`: no answer came, so it goes again with its own ids",
  },
  {
    concept: "Mate version row",
    owner: [`${WEB}/components/settingsNext/mates/mateLead.logic.ts`],
    answer: ["mateUpdateAnswer", "mateUpdateOffer", "mateVersionStanding", "mateVersionRow"],
    derive: [],
  },
  {
    concept: "the Delete a person is offered on a birth",
    owner: [`${PROJECTIONS}/birthProgress.ts`, `${WEB}/zerops/sharedBirths.ts`],
    answer: ["birthDeleteOf", "birthPresses", "SharedBirth.deletes"],
    derive: [],
    inputs: { reader: `${PROJECTIONS}/birthProgress.ts`, fields: ["HqBirth.offers"] },
  },
  {
    // Navigation's rows, or its held detail's open ones until navigation is first read.
    concept: "an application's open changes",
    owner: [`${PROJECTIONS}/appOpenChanges.ts`, `${WEB}/zerops/useOpenChanges.ts`],
    answer: ["appOpenChanges", "appsOpenChanges", "openChangesListed", "useOpenChanges"],
    derive: [],
    read: "`appOpenChanges` in a projection, `useOpenChanges` from `zerops/useOpenChanges.ts`",
  },
  {
    // The composer asks it; its run's card says what waits, and what became of it.
    concept: "a call its agent has to be allowed, as its run's card says it",
    owner: [`${WEB}/zerops/runSteps/approvals.ts`],
    answer: ["askedStep", "isApprovalLine", "wantsToRun"],
    derive: [],
    read: "`isApprovalLine`, `askedStep` and `wantsToRun` from `zerops/runSteps/approvals.ts`",
  },
  {
    // As HQ places it, or as the last visit had it until HQ's navigation is read.
    concept: "which application a Mate is of, and its changes as its conversation draws them",
    owner: [`${WEB}/zerops/useMateGroup.ts`, `${WEB}/zerops/useMateWork.ts`],
    answer: ["useMateGroup", "useMateWork"],
    derive: [],
    read: "`useMateGroup` from `zerops/useMateGroup.ts`, `useMateWork` from `zerops/useMateWork.ts`",
  },
  {
    // Seconds pass between the provider's yes and HQ's word: the Mate checks the login and
    // registers it with Zerops, and either may stop.
    concept: "what became of a sign-in its provider accepted",
    owner: [`${RUNTIME}/agentLogin.ts`],
    answer: ["finishesSignIn", "acceptedSignInStopped"],
    derive: [],
    read: "`finishes` of the Mate's sign-in verdict (`useMateSignIn`); `acceptedSignInStopped` on a sign-in's card",
  },
  {
    // A running birth is a coming Mate's one bar, whatever HQ offers on it meanwhile.
    concept: "what the Chief page shows, from its offer to its conversation",
    owner: [`${WEB}/components/zerops/chief/chiefTop.logic.ts`],
    answer: ["chiefPageView", "ChiefPageView"],
    derive: [],
  },
  {
    concept: "how a Mate coming up stands, as its screens and its menu say it",
    owner: [`${PROJECTIONS}/birthProgress.ts`, `${WEB}/zerops/sharedBirths.ts`],
    answer: ["birthPresentation"],
    derive: [],
  },
  {
    // HQ answers each act on a project or a Mate; a surface draws the answer and decides nothing.
    concept: "whether a press on a project or a Mate is offered, held or absent",
    owner: [
      `${RUNTIME}/hq/projectPress.ts`,
      `${PROJECTIONS}/projectPress.ts`,
      `${WEB}/zerops/useHqOffers.ts`,
      `${WEB}/zerops/useProjectActs.ts`,
    ],
    answer: [
      "projectPress",
      "pressOn",
      "useProjectPress",
      "useProjectActs",
      "mateOperator",
      "useOrgRight",
    ],
    derive: [],
  },
  {
    concept:
      "every running copy of a project a person opens: Production, the Stages, its Mates' apps",
    owner: [`${WEB}/components/zerops/place/useProjectCopies.ts`],
    answer: ["useProjectCopies"],
    derive: [],
  },
  {
    concept: "a project's Stages and its Production, in the order its work reaches them",
    owner: [`${WEB}/components/zerops/workWay/useWayPlaces.ts`],
    answer: ["useWayPlaces"],
    derive: [],
  },
  {
    concept: "whether a conversation's last answer can be marked unread, and the press that does",
    owner: [`${WEB}/zerops/useMarkUnread.ts`],
    answer: ["useMarkUnread"],
    derive: [],
  },
  {
    concept: "whether HQ takes writes now",
    owner: [`${PROJECTIONS}/hqLink.ts`],
    answer: ["hqWritesAway"],
    derive: [],
  },
  {
    concept: "HQ's plan of a project's deletion, as its page draws it",
    owner: [
      `${WEB}/components/zerops/deletion.logic.ts`,
      `${WEB}/components/zerops/useDeletionReview.ts`,
    ],
    answer: ["deletionPlanView", "useDeletionReview"],
    derive: [],
  },
  {
    concept: "what deleting a project's kept code takes with it",
    owner: [`${WEB}/components/zerops/KeptGitQuestions.logic.ts`],
    answer: ["keptCodeAsk", "keptCodeConfirm"],
    derive: [],
  },
  {
    // The app's icon counts what the menu counts, from the same reading.
    concept: "the menu's rows and what waits on the viewer, read once for a window",
    owner: [`${WEB}/components/zerops/SidebarReading.tsx`],
    answer: ["SidebarReadingContext", "useSidebarReading"],
    derive: [],
  },
  {
    concept: "one Mate's standing for the reader, live",
    owner: [`${WEB}/zerops/mateActivityAtoms.ts`],
    answer: ["mateStandingAtom", "sharedMateStandingAtom"],
    derive: [],
  },
  {
    concept: "whether a restart left a Mate waiting for its person's Continue",
    owner: [`${PROJECTIONS}/mate/mateActivity.ts`],
    answer: ["waitsForContinue"],
    derive: [],
  },
  {
    concept: "a Mate's operation as its settings say it",
    owner: [`${WEB}/components/settingsNext/mates/mates.logic.ts`],
    answer: ["settingsMateOperation"],
    derive: [],
  },
  {
    concept: "what a recipe's file brings into a new Mate",
    owner: [`${WEB}/zerops/newProjectBirth.ts`],
    answer: ["recipeManaged", "recipeRuntimes"],
    derive: [],
  },
  {
    concept: "what a connected Mate's server can do",
    owner: [`${WEB}/zerops/useMateCapabilities.ts`],
    answer: ["useMateCapabilities"],
    derive: [],
  },
  {
    concept: "an application's births as its deletion reads them",
    owner: [`${PROJECTIONS}/birthProgress.ts`, `${WEB}/zerops/sharedBirths.ts`],
    answer: ["appBirthsOf", "useAppBirths"],
    derive: [],
  },
  {
    concept: "every date and time a person reads, on their hour clock",
    owner: [`${SHARED}/dateWords.ts`, `${WEB}/timestampFormat.ts`, `${WEB}/hooks/useHourClock.ts`],
    answer: [
      "HourClock",
      "DayShape",
      "ClockShape",
      "knownLocale",
      "localeClock",
      "hostTimeZone",
      "dayWords",
      "clockWords",
      "clockRangeWords",
      "sameDay",
      "ZoneParts",
      "zoneParts",
      "zoneWall",
      "zoneDay",
      "personClock",
      "useHourClock",
      "formatTimestamp",
      "formatChatTimestampTooltip",
      "formatShortTimestamp",
      "formatReleaseMoment",
      "useReleaseMoment",
      "formatDayAwareTimestamp",
      "formatUpcomingTimestamp",
      "spokenUpcomingTimestamp",
      "formatTimeRange",
      "getRelativeTimeState",
    ],
    derive: [],
  },
  {
    concept: "who made the changes a release carries, as their faces, and who asked for it",
    owner: [
      `${WEB}/components/zerops/place/releaseSummary.logic.ts`,
      `${WEB}/zerops/releaseMakers.ts`,
    ],
    answer: ["makersOf", "faceFold", "useMakerFaces", "useReleaseAsker"],
    derive: [],
  },
  {
    concept:
      "the next release as every place sums it up: where it runs, what it says and who made its changes",
    owner: [
      `${WEB}/components/zerops/place/useNextReleaseSummary.ts`,
      `${WEB}/components/zerops/place/releaseSummary.logic.ts`,
    ],
    answer: ["useNextReleaseSummary", "nextReleaseSummary"],
    derive: [],
  },
  {
    concept: "when this tab lets go of a creation it holds: once HQ's births answer for it",
    owner: [`${WEB}/zerops/creations.ts`],
    answer: ["useReleaseHqAnsweredCreations"],
    derive: [],
  },
  {
    concept: "which places of an application are being created, and whose creations are held",
    owner: [`${WEB}/zerops/useEnvironmentCreation.ts`],
    answer: ["useEnvironmentCreationActivity"],
    derive: [],
  },
  {
    concept:
      "which pieces make up a crew's run and what each is at: the Mate's word, as clients read it",
    owner: [`${RUNTIME}/crew/crewPieceStands.ts`],
    answer: [
      "crewPieceStands",
      "crewPieceRead",
      "crewPieceAfter",
      "crewRunWorkOf",
      "crewPieceOrdinal",
    ],
    derive: [],
    inputs: { reader: `${RUNTIME}/crew/crewPieceStands.ts`, fields: ["CrewTask.state"] },
  },
  {
    concept: "crew run standing",
    owner: [`${RUNTIME}/crew/crewRunStanding.ts`],
    answer: ["crewRunStanding", "crewRunRead", "crewWaitLine", "digestNeeds"],
    derive: [],
    inputs: {
      reader: `${RUNTIME}/crew/crewRunStanding.ts`,
      fields: [
        "CrewRun.state",
        "CrewDigest.waits",
        "CrewDigest.attention",
        "CrewDigest.readyTasks",
      ],
    },
    wireTypes: ["CrewDigest"],
  },
  {
    concept: "a crewmate held by its plan's usage limit",
    owner: [
      `${WEB}/components/zerops/crew/crewLimit.logic.ts`,
      `${WEB}/components/zerops/crew/useCrewLimit.ts`,
    ],
    answer: [
      "CrewOpenLogin",
      "crewLoginLimitedUntil",
      "crewOpenLogins",
      "crewLimitWays",
      "crewLimitPresses",
      "crewPlanUsedUp",
      "crewAskLimited",
      "crewAskLimitedWords",
      "useCrewOpenLogins",
      "useCrewContinueOn",
    ],
    derive: [],
    read: "a crewmate's usage-limit row, the crew card's and Start's word on a used-up plan and every Continue on another agent come from `crewLimit.logic.ts` and `useCrewLimit.ts`",
  },
  {
    // A crewmate's face pressed for its crew (the app bar's crews, a crew task's card) goes where
    // `crewSeatOpens` says through this one opener.
    concept: "a crewmate's face, opened",
    owner: [`${WEB}/zerops/crew/useOpenCrewSeat.ts`],
    answer: ["useOpenCrewSeat", "CrewSeatsOpened"],
    derive: [],
    read: "`useOpenCrewSeat` opens a crewmate pressed for its crew: its conversation in that crew, else its page in the Crew tab, where `crewSeatOpens` from `@t3tools/client-runtime/zerops/crew/crewLineUp` says",
  },
  {
    // Whether a crew runs is its Mate's pulse, from the turns that really run: the top bar's lights,
    // the menu's row, the overview's card and the crews card draw this one answer, and none works
    // it out from the plan.
    concept: "whether a crew runs",
    owner: [`${RUNTIME}/crew/crewPulse.ts`],
    answer: [
      "CrewPulseLine",
      "CrewPulseState",
      "crewPulseLine",
      "mateCrewPulse",
      "digestCrewPulses",
      "digestCrewWorks",
      "snapshotCrewPulse",
      "crewAtWorkNow",
      "crewAtWorkLastSaid",
      "crewFacesAtWork",
      "crewPulsePaused",
      "crewPulsePieces",
    ],
    derive: [],
    read: "`crewPulseLine` from `@t3tools/client-runtime/zerops/crew/crewPulse` (`digestCrewPulses` from HQ's digest, `snapshotCrewPulse` from the Mate's own frame, `mateCrewPulse` for a Mate with several crews), drawn by `CrewPulseRow`",
  },
  {
    concept: "how far a crew's run is",
    owner: [
      `${RUNTIME}/crew/phrases.ts`,
      "packages/contracts/src/zeropsCrew.ts",
      `${RUNTIME}/crew/crewRunStanding.ts`,
      `${WEB}/components/ask/crewRunCard.logic.ts`,
    ],
    answer: [
      "CrewProgress",
      "CrewRunMeter",
      "crewFarWords",
      "crewInReviewWords",
      "crewPiecesCounted",
    ],
    derive: [],
    read: "`crewFarWords` from `@t3tools/client-runtime/zerops/crew/phrases` says it in every place, `crewInReviewWords` what stands beside it, and `PiecesMeter` draws it a segment per piece; `crewPiecesCounted` gives a run of one piece neither",
  },
  {
    // A Mate's crews in its conversation are read once from their pulses: the crews card draws
    // these answers and works nothing out.
    concept: "a Mate's crews in its conversation",
    owner: [`${WEB}/components/zerops/crew/crewPulseReads.ts`],
    answer: ["useCrewCardRuns", "useCrewWaits", "useCrewsWaitFor", "useBuilderTurn"],
    derive: [],
    read: "`useCrewCardRuns` for who does what in the crews card, `useCrewWaits` for everything of the crews that waits on the reader, each with its press, `useBuilderTurn` for whether a builder is at its own piece now",
  },
  {
    // The crews' card, the task's card, the work's sheets and the Crew tab draw one crew alike.
    concept: "the rows of a crew at its task",
    owner: [`${WEB}/components/ask/crewBody.logic.ts`],
    answer: [
      "CrewBodyRows",
      "CrewRow",
      "crewBodyRows",
      "crewFoldWords",
      "crewOverGroups",
      "crewSeatAt",
    ],
    derive: [],
    read: "`CrewBody` from `components/ask/CrewBody.tsx` draws them on one set of columns (`CREW_COLUMNS`), and `CrewRowLine` one row: who works or asks, and on what; `crewBodyRows` keeps their places, `crewFoldWords` says what is folded under them",
  },
  {
    // Every place that draws a crewmate at work says what they do from one reading.
    concept: "what a crewmate does at this moment",
    owner: [`${WEB}/zerops/crew/crewmatesNow.ts`],
    answer: ["CrewmateNow", "CrewmatesNow", "crewmatesNow", "useCrewmatesNow"],
    derive: [],
    read: "`useCrewmatesNow` for one crew by handle, which its run's card carries as `doing`; `crewmatesNow` over a Mate's crews read at once",
  },
  {
    // Each of a Mate's crews with its crewmates in their seats, as the top bar and the card it
    // opens draw them: who works and who asks are asked, never told apart.
    concept: "a Mate's crews in its top bar",
    owner: [`${RUNTIME}/mateBar.ts`],
    answer: ["MateBarCrew", "MateBarSeat", "barCrewWorks", "barSeatState"],
    derive: [],
    read: "`mateBar`'s `crew` from `@t3tools/client-runtime/zerops/mateBar`: `barSeatState` for what a crewmate is at, `barCrewWorks` for whether anyone of a crew works",
  },
  {
    // The open and the closed menu read a Mate's crews once, from HQ's digest of them.
    concept: "a Mate's crews on its menu row",
    owner: [
      `${WEB}/components/zerops/crew/SidebarCrewMinis.logic.ts`,
      `${WEB}/components/zerops/crew/SidebarCrewMinis.tsx`,
    ],
    answer: ["crewRowFacts", "CrewRowFacts", "useCrewRows"],
    derive: [],
    read: "`useCrewRows` from `~/components/zerops/crew/SidebarCrewMinis`: a Mate's crews' faces, how far their run is, whether one works or asks",
  },
  {
    concept: "a Mate's crews as lights",
    owner: [`${RUNTIME}/crew/crewLineUp.ts`],
    answer: ["crewLights", "CrewLightsModel", "mateCrews", "MateCrewsCrew", "MateCrewsSeat"],
    derive: [],
    read: "`crewLights` from `@t3tools/client-runtime/zerops/crew/crewLineUp` for a crew's faces in the top bar and the menu's row, `mateCrews` for every crewmate of a Mate's crews once",
  },
  {
    concept: "a Board task's Take",
    owner: [
      `${WEB}/components/zerops/projectAutomation/takeMenu.logic.ts`,
      `${WEB}/components/zerops/projectAutomation/useTaskTake.ts`,
    ],
    answer: ["takeMenu", "TakeMenu", "takeOffered", "takeWriteOf", "useTaskTake", "TaskTake"],
    derive: [],
    read: "`useTaskTake` from `components/zerops/projectAutomation/useTaskTake.ts`, drawn by `TakePress`: the Board row, the task's sheet and the task's card in a conversation offer one Take, its Mates and their crews",
  },
  {
    concept: "crew on a Board task",
    owner: [`${RUNTIME}/crew/crews.ts`, `${WEB}/zerops/crew/useBoardCrewGive.ts`],
    answer: ["useCrewOnTask", "CrewOnTask", "useCrewOnTaskSheet", "CrewOnTaskSheetHeld"],
    derive: [],
    read: "`useCrewOnTask` from `zerops/crew/useBoardCrewGive.ts`: the crew that holds a task, for its Board row, its sheet and its folded Up next row; `useCrewOnTaskSheet`: that crew on the task's sheet, with what of its run waits on the reader",
  },
  {
    concept: "the crew a crew-run card is for",
    owner: [`${RUNTIME}/crew/crews.ts`, `${WEB}/zerops/crew/useCrew.ts`],
    answer: ["crewRunCrewOf", "CrewRunCrew", "useCrewOfRunAsk"],
    derive: [],
    read: "`useCrewOfRunAsk` from `zerops/crew/useCrew.ts`: a crew-run card nobody holds offers the crew its pick or its fence names, or asks the person to pick",
  },
  {
    concept: "the crew a crew ask's card is for",
    owner: [`${RUNTIME}/crew/crews.ts`, `${WEB}/zerops/crew/useCrew.ts`],
    answer: ["crewAskCrewOf", "CrewAskCrew", "useCrewOfAsk"],
    derive: [],
    read: "`useCrewOfAsk` from `zerops/crew/useCrew.ts`: a crew ask's card nobody holds offers a standing crew only where its fence names it as it stands, and proposes its own crew otherwise",
  },
  {
    concept: "a crew's card on its way to a conversation",
    owner: [`${WEB}/zerops/crew/useCrew.ts`],
    answer: ["useCrewCardsComing"],
    derive: [],
    read: "`useCrewCardsComing` from `zerops/crew/useCrew.ts`: HQ's digest says a crew's run is on and its feed has not answered, so the conversation waits for the card before it shows",
  },
  {
    concept: "what the person opened in a conversation's rows",
    owner: [`${WEB}/components/chat/keptOpens.ts`],
    answer: ["useKeptOpen", "useKeptPlace", "TimelineRowKeyCtx", "forgetKeptOpens"],
    derive: [],
    read: "`useKeptOpen` from `components/chat/keptOpens.ts`: a fold the person set in a row stands as they left it while the conversation is kept",
  },
  {
    concept: "a conversation kept out of sight has changed since it was left",
    owner: [`${WEB}/zerops/keptConversationWatch.ts`],
    answer: ["useKeptConversationChanged", "useKeptConversationHold"],
    derive: [],
    read: "`useKeptConversationChanged` from `zerops/keptConversationWatch.ts`: a list out of sight reads its conversation only once something of it changed; `useKeptConversationHold` holds its Mate's application at HQ while it is kept",
  },
  {
    concept: "a crew's card's room at a conversation's end",
    owner: [`${WEB}/components/chat/CrewCardRoom.tsx`, `${WEB}/zerops/mateIdentityMemory.ts`],
    answer: [
      "CrewCardRoom",
      "crewRunsComing",
      "crewCardRoomKnown",
      "useCrewCardAtEnd",
      "useCrewCardRoomKept",
      "TimelineEndCardCtx",
    ],
    derive: ["readCrewCardRoom", "writeCrewCardRoom"],
    read: "`crewRunsComing` from `components/chat/CrewCardRoom.tsx`: a crew's card coming to a conversation's end holds the room it stood in there last while its feed is read",
  },
  {
    concept: "the crew at work a crew's start would wait behind",
    owner: [`${WEB}/zerops/crew/useCrew.ts`],
    answer: ["useCrewAheadOf"],
    derive: [],
    read: "`useCrewAheadOf` from `zerops/crew/useCrew.ts`: a Mate's crews work one at a time, so a card that offers a crew names the one that works now before its press",
  },
  {
    concept: "a taken task's head in its conversation",
    owner: [
      `${WEB}/components/zerops/taskChapter.logic.ts`,
      `${WEB}/components/zerops/TaskHeadWays.tsx`,
      `${WEB}/components/zerops/MateTaskCard.tsx`,
    ],
    answer: [
      "taskChapterPress",
      "TaskChapterPress",
      "taskHeadWays",
      "TaskHeadWay",
      "TaskHeadWays",
      "TaskWaysRead",
      "TaskHeadOf",
    ],
    derive: [],
    read: "`TaskHeadWays` from `components/zerops/TaskHeadWays.tsx`: a task's chapter heading, the board ask that heads it, or a crew's card that is its one card there offer its press and its ways from `taskHeadWays`",
  },
  {
    concept: "where a crew's task's card stands",
    owner: [
      `${WEB}/components/chat/conversationCards.logic.ts`,
      `${WEB}/components/zerops/crew/useShowCrewTask.ts`,
    ],
    answer: ["crewTaskCardOf", "CrewTaskCardPlace", "crewTaskCardId", "useShowCrewTask"],
    derive: [],
    read: "`useShowCrewTask` from `components/zerops/crew/useShowCrewTask.ts`: the Crew tab's task shows the task's card where its run reports, its run's own row or the card that started it",
  },
  {
    concept: "what holds a task's card in its conversation",
    owner: [
      `${RUNTIME}/crew/crews.ts`,
      `${WEB}/zerops/crew/useCrew.ts`,
      `${WEB}/components/ask/CrewRunCard.tsx`,
    ],
    answer: [
      "crewTaskCardHold",
      "CrewTaskCardHold",
      "useCrewTaskHold",
      "useCrewTaskCardHold",
      "useCrewCardAnswers",
    ],
    derive: [],
    read: "`useCrewTaskCardHold` from `components/ask/CrewRunCard.tsx`: a crew-ask and a crew-run card follow the crew whose run or start names them, settle on their end report, settle once a later answer proposes their crew again (`useCrewCardAnswers`), offer the crew they made, or offer",
  },
  {
    concept: "the Draft a crew's task's work is in",
    owner: [
      `${RUNTIME}/crew/crewTaskDraft.ts`,
      `${RUNTIME}/model/handedChange.ts`,
      `${WEB}/components/chat/useCrewRunEnds.ts`,
    ],
    answer: [
      "crewTaskDraft",
      "CrewTaskDraftInput",
      "draftsLeftByTurn",
      "useDraftsLeftByTurn",
      "CrewRunEnded",
    ],
    derive: [],
    read: "`crewTaskDraft` from `@t3tools/client-runtime/zerops/crew/crewTaskDraft`: a task's card numbers its ended row by the Draft its run worked in, its report names, or the Mate opened in the turn its report woke (`useCrewRunEnds`); a Draft's card draws the crew a report leads there (`crewOfReportedDraft`)",
  },
  {
    concept: "the code a crew's run builds on",
    owner: [`${RUNTIME}/crew/crewRunBase.ts`, `${SHARED}/agentCards.ts`],
    answer: ["crewRunBase", "crewFenceBaseOf", "CrewFenceBase"],
    derive: [],
    read: "`crewRunBase` from `@t3tools/client-runtime/zerops/crew/crewRunBase`: the crew ask's and the crew run's cards say where their run builds and start it there",
  },
  {
    concept: "a card a Mate drew in its answer",
    owner: [`${SHARED}/agentCards.ts`],
    answer: [
      "agentCard",
      "isAgentCard",
      "cardsDrawn",
      "cardTitles",
      "AgentCardKind",
      "CrewAsk",
      "CrewAskCrewmate",
      "CrewRunAsk",
      "ScheduleAsk",
      "PictureAsk",
    ],
    derive: [],
    read: "`agentCard` from `@t3tools/shared/agentCards`: the web draws the card a fence holds, the engine tells the agent why one did not draw, and a row says a card by its title",
  },
  {
    concept: "a crew a report names that is gone",
    owner: [`${RUNTIME}/crew/crews.ts`, `${WEB}/zerops/crew/useCrew.ts`],
    answer: ["crewGone", "useCrewGone"],
    derive: [],
    read: "`useCrewGone` from `zerops/crew/useCrew.ts`: a crew run's report stands as the crew's card or a gone crew's ended row once the Mate's list of its crews is read",
  },
  {
    concept: "the Mate's crewmates",
    owner: [`${WEB}/zerops/crew/useCrewHome.ts`],
    answer: ["useMateCrewmates"],
    derive: [],
    read: "`useMateCrewmates` from `zerops/crew/useCrewHome.ts`: a crew's empty seat offers the Mate's crewmates it does not seat, read through a crew that stands",
  },
  {
    concept: "how a crew run's report says it ended",
    owner: [`${WEB}/components/ask/crewReport.logic.ts`],
    answer: ["crewReportEnd", "crewReportSaid", "crewReportRow"],
    derive: [],
    read: "`crewReportSaid` from `components/ask/crewReport.logic.ts`: the crew's one line over the Mate's answer",
  },
  {
    concept: "what an edit of a task sends of the words its fields opened on",
    owner: [`${WEB}/components/zerops/projectAutomation/taskBoard.logic.ts`],
    answer: ["wordsEdit", "OpenedWords"],
    derive: [],
    read: "`wordsEdit` from `components/zerops/projectAutomation/taskBoard.logic.ts`: the words a person changed, with HQ's mark of those they opened",
  },
  {
    // What a repository's connection to GitHub stands at, why it stopped and what may be pressed:
    // every surface says it from here, never from the connection HQ records.
    concept: "how a repository and its connection stand",
    owner: [`${RUNTIME}/repoState.ts`, `${RUNTIME}/repoConnection.ts`],
    answer: [
      "repoState",
      "RepoState",
      "repoAnswer",
      "remoteStop",
      "connectionOffers",
      "connectionState",
      "sameRepoConnection",
      "RepoAtHost",
    ],
    derive: [],
    read: "`repoState` or `repoAnswer` from `@t3tools/client-runtime/zerops/repoState`",
  },
  {
    concept: "what frees a change GitHub holds",
    owner: [`${RUNTIME}/standingTable.ts`],
    answer: ["GithubFreeMove", "githubFreeMove"],
    derive: [],
    read: "`githubFreeMove` from `@t3tools/client-runtime/zerops/standingTable`",
  },
  {
    concept: "a place's failed deploys and their Run again",
    owner: [`${RUNTIME}/flow/stopDetail.ts`],
    answer: ["StopFailedDeploy", "stopFailedDeploys", "stopRunAgain"],
    derive: [],
    read: "`stopFailedDeploys` and `stopRunAgain` from `@t3tools/client-runtime/zerops/flow/stopDetail`",
  },
  {
    concept: "connecting a Git repository from its form",
    owner: [`${WEB}/zerops/setUpEnvironment.ts`],
    answer: ["gitEnvironmentSetup", "GitEnvironmentSetup"],
    derive: [],
    read: "`gitEnvironmentSetup` from `zerops/setUpEnvironment.ts`",
  },
  {
    concept: "what is merged and waits to go live",
    owner: [`${RUNTIME}/work/mergedGate.ts`, `${WEB}/zerops/projectDoor.ts`],
    answer: [
      "MergedGateState",
      "mergedGateRuns",
      "mergedGateView",
      "releaseCardLineFor",
      "sentStands",
      "useMergedGate",
      "useStandingGate",
      "workForRelease",
    ],
    derive: [],
    read: "`useStandingGate` or `useMergedGate` from `zerops/projectDoor.ts`, worded by `mergedGateView` from `@t3tools/client-runtime/zerops/work/mergedGate`",
  },
  {
    concept: "the release a Mate's top bar names",
    owner: [`${RUNTIME}/mateBar.ts`],
    answer: ["mateBarRelease"],
    derive: [],
    read: "`mateBarRelease` from `@t3tools/client-runtime/zerops/mateBar`",
  },
  {
    concept: "the next release HQ offers a reader",
    owner: [
      `${RUNTIME}/appOffers.ts`,
      `${WEB}/components/zerops/releaseOffer.logic.ts`,
      `${WEB}/components/zerops/proposal/productionAsk.logic.ts`,
    ],
    answer: ["releaseAct", "releaseOffered", "releaseOfferView"],
    derive: [],
    read: "`releaseAct` from `@t3tools/client-runtime/zerops/appOffers`, `releaseOffered` for a project's verb and `releaseOfferView` for a card that asks for production",
  },
  {
    concept: "what a release in Production's list says",
    owner: [`${WEB}/components/settingsNext/places/places.logic.ts`],
    answer: ["releaseRunSays"],
    derive: [],
    read: "`releaseRunSays` from `components/settingsNext/places/places.logic.ts`",
  },
  {
    concept: "the press a release card confirms",
    owner: [`${WEB}/components/zerops/review/ReleaseCard.tsx`],
    answer: ["ReleaseConfirmation"],
    derive: [],
    read: "`ReleaseConfirmation` from `components/zerops/review/ReleaseCard.tsx`: the review shown, which the press sends",
  },
  {
    concept: "the words of a change's card",
    owner: [`${RUNTIME}/work/changeCard.ts`],
    answer: ["CardFacts", "phaseTips"],
    derive: [],
    read: "`changeCard` from `@t3tools/client-runtime/zerops/work/changeCard`, on the `CardFacts` that `changeCardFacts` reads",
  },
  {
    concept: "the repository a Git form opens on",
    owner: [
      `${WEB}/components/zerops/github/githubConnect.logic.ts`,
      `${WEB}/components/zerops/GitEnvironmentForm.logic.ts`,
    ],
    answer: ["pickerRepository", "gitSetupRepository"],
    derive: [],
    read: "`pickerRepository` for the picker that connects one, `gitSetupRepository` for an environment's form",
  },
  {
    concept: "the repository a press names",
    owner: [`${RUNTIME}/repoState.ts`],
    answer: ["ShownRepo", "githubDisconnected", "sameRepoAddress"],
    derive: [],
    read: "`ShownRepo` from `@t3tools/client-runtime/zerops/repoState`: the repository as the page showed it, which a press that changes it says to HQ",
  },
  {
    concept: "a Board task's row and what its reader may press",
    owner: [
      `${WEB}/components/zerops/projectAutomation/taskBoard.logic.ts`,
      `${WEB}/components/zerops/projectAutomation/useTaskFacts.ts`,
    ],
    answer: ["boardOf", "BoardContext", "BoardRow", "taskVerbs", "useTaskFacts"],
    derive: [],
    read: "`boardOf` with the facts `useTaskFacts` reads beside HQ's record: the Board, a conversation's task card and Usage say a task the same",
  },
  {
    concept: "a change's state and presses in HQ's words",
    owner: [
      `${RUNTIME}/changeWords.ts`,
      `${RUNTIME}/changeStatus.ts`,
      `${RUNTIME}/changeAct.ts`,
      `${WEB}/components/zerops/projectAutomation/taskBoard.logic.ts`,
    ],
    answer: [
      "changeUsesClock",
      "ChangeStatus",
      "statusOfWork",
      "askingPeople",
      "changeReviewActions",
      "BoardStages",
    ],
    derive: [],
    read: "`statusOfWork` for a change's row and `changeReviewActions` for the presses HQ offers its reader, both from `@t3tools/client-runtime/zerops`",
  },
  {
    concept: "the row a turn's result draws for its change",
    owner: [`${WEB}/components/chat/runResult.logic.ts`],
    answer: ["resultRow"],
    derive: [],
    read: "`resultRow` from `components/chat/runResult.logic.ts`",
  },
  {
    concept: "what of Usage its reader is offered",
    owner: [`${WEB}/state/usage.logic.ts`, `${WEB}/components/usage/usageShortcuts.ts`],
    answer: ["usagePageHidesCosts", "metricsOffered"],
    derive: [],
    read: "`usagePageHidesCosts` from `state/usage.logic.ts`, and its tabs and letters from `metricsOffered`",
  },
  {
    concept: "a take of a task given to one of the reader's Mates",
    owner: [`${WEB}/zerops/useTaskSourceSettings.ts`],
    answer: ["useTakeGiven"],
    derive: [],
    read: "`useTakeGiven` from `zerops/useTaskSourceSettings.ts`",
  },
  {
    concept: "the words typed into a Board task",
    owner: [`${WEB}/components/zerops/projectAutomation/wordsDraft.ts`],
    answer: ["WordsDraft", "wordsDraftOf", "useKeptWords", "saveKeptWords"],
    derive: [],
    read: "`useKeptWords` in the task's fields and `saveKeptWords` at their Save: typed words stay until they are saved or cancelled",
  },
  {
    concept: "where a Board task stands, in words",
    owner: [`${WEB}/components/zerops/board/taskLife.logic.ts`],
    answer: ["TaskLife", "TaskLifeInput", "taskLife", "taskLabel"],
    derive: [],
    read: "`useTaskLife` from `components/zerops/board/TaskLine.tsx`, or `TaskStandsNote` where one label is all a list draws",
  },
  {
    concept: "whether a task card's work was on the Board before its press",
    owner: [`${WEB}/components/zerops/board/boardAsk.logic.ts`],
    answer: ["workAlreadyThere"],
    derive: [],
    read: "`workAlreadyThere` from `components/zerops/board/boardAsk.logic.ts`: a task's card and a plan's card",
  },
  {
    concept: "which take a task's brief in a conversation came with",
    owner: [`${WEB}/zerops/automatedMate.logic.ts`],
    answer: ["conversationTakes"],
    derive: [],
    read: "`conversationTakes` from `zerops/automatedMate.logic.ts`, handed to a conversation's cards through `TaskTakesContext`",
  },
  {
    concept: "a held task's needs that broke",
    owner: [`${WEB}/components/zerops/projectAutomation/taskBoard.logic.ts`],
    answer: ["brokenWords"],
    derive: [],
    read: "`brokenWords` from `components/zerops/projectAutomation/taskBoard.logic.ts`: the Board row, the task's sheet and its Needs you row say what broke",
  },
  {
    concept: "how many browser checks passed",
    owner: [`${RUNTIME}/model/browserChecks.ts`],
    answer: ["browserChecks", "BrowserChecks", "BrowserTakeState", "browserCheckPage"],
    derive: [],
    read: "The log, pictures and report read each take and the counts from `browserChecks`.",
  },
  {
    // A row claims a change's card (`rowCardAnchors`) only where it draws it: a press on the
    // change's number never lands on a row that draws nothing.
    concept: "where a run's changes are drawn in its conversation",
    owner: [`${WEB}/components/chat/drawnWork.ts`],
    answer: ["drawsChangeCard", "DrawnWork", "DrawnChanges", "LeftChange", "useDrawnWork"],
    derive: [],
    read: "from `components/chat/drawnWork.ts`: a run's report (`TurnReport`) and its work card (`ChangeWorkCard`) draw a change's card where `drawsChangeCard` says, the timeline's rows claim it and a reveal reads the changes its runs left through `useDrawnWork`",
  },
  {
    // HQ's Work row of a Draft names the one conversation at work on it (`AppWorkRow.conversationId`).
    concept: "which conversation holds a Draft's card, and opening it",
    owner: [`${WEB}/components/chat/draftHolder.ts`],
    answer: ["useDraftHolder", "OpenDraftHolderProvider"],
    derive: [],
    read: "from `components/chat/draftHolder.ts`: a reveal of a Draft no run of its conversation left asks `useDraftHolder` which conversation HQ's Work row names, and opens it through `OpenDraftHolderProvider` where ChatView provides it",
  },
  {
    // A press reveals its card in one conversation; it ends where that conversation's pane says.
    concept: "a press's reveal of a card in a conversation, and when it ends",
    owner: [`${WEB}/components/ask/askReveal.ts`, `${WEB}/components/ask/askPress.ts`],
    answer: ["useAskReveal", "useRevealPane", "showProposalInConversation"],
    derive: [],
    read: "from `components/ask/askReveal.ts`: a conversation's list takes a press's reveal through `useAskReveal`, and the pane that opens conversations (`KeptTimelines`) ends one aimed elsewhere through `useRevealPane`",
  },
  {
    // One rule for every press on a Draft's number: its card where it draws one, else its sheet.
    concept: "where a press on a Draft's number goes",
    owner: [`${WEB}/components/chat/pressDraft.ts`],
    answer: ["pressDraft"],
    derive: [],
    read: "`pressDraft` from `components/chat/pressDraft.ts`: a reply head's Draft chip, a word token and a link chip in a Mate's answer, a carried change's ended row, a Needs you row and a crew card press a Draft through it",
  },
  {
    // Whether a change's work went into another, and where a press on its number leads: one answer.
    concept: "where a change's work went: folded into another Draft, or carried by its landing",
    owner: [`${RUNTIME}/work/changeFold.ts`],
    answer: ["changeFolds", "foldLead", "foldedStop", "ChangeFold"],
    derive: [],
    read: "`foldLead` and `foldedStop` from `@t3tools/client-runtime/zerops/work/changeFold`: a Draft chip, a link chip and a carried change's ended row lead a press there and stand where its work went; the folds themselves ride on the work reading (`WorkChange.fold`) and `appChangeFolds`, which `changeFolds` derives",
  },
  {
    concept: "an answer's Try it line",
    owner: [`${WEB}/components/chat/answerTry.logic.ts`],
    answer: ["answerTryOf", "AnswerTry"],
    derive: [],
    read: "`answerTryOf` from `components/chat/answerTry.logic.ts`: the answer's last line, a press that opens what was built",
  },
  {
    concept: "a built piece's Accept that waits",
    owner: [`${RUNTIME}/crew/builderWork.ts`, `${WEB}/zerops/crew/useCrew.ts`],
    answer: ["crewAcceptWaits", "handedAcceptWaits", "useCrewAcceptWaits"],
    derive: [],
    read: "`crewAcceptWaits` from `@t3tools/client-runtime/zerops/crew/builderWork`: the piece's sheet and its builder's card hold Accept by it, the card through `useCrewAcceptWaits`",
  },
  {
    concept: "who judges a crew's built piece, and whether they are at it now",
    owner: [`${RUNTIME}/crew/crewReview.ts`],
    answer: ["crewPieceReview", "CrewPieceReview"],
    derive: [],
    read: "`crewPieceReview` from `@t3tools/client-runtime/zerops/crew/crewReview`: every row, card, sheet and menu line that says a piece is under review reads its words and its ring there",
  },
  {
    concept: "work that goes with a removed crewmate",
    owner: [`${RUNTIME}/crew/crews.ts`, `${WEB}/zerops/crew/crewRemoval.ts`],
    answer: [
      "crewWorkDroppedWith",
      "crewWorkDroppedWithCrew",
      "CrewDroppedWork",
      "crewCopyShown",
      "crewCopiesLetGo",
      "crewDropsLetGo",
      "removeCrewAsking",
      "removeCrewmateAsking",
    ],
    derive: [],
    read: "`crewWorkDroppedWith` from `@t3tools/client-runtime/zerops/crew/crews`: a crewmate's removal names it before the press; `removeCrewmateAsking` and `removeCrewAsking` from `zerops/crew/crewRemoval.ts` press it, asking about the files the Mate names",
  },
  {
    concept: "whether the listing of the person's projects has told what it will",
    owner: [`${WEB}/zerops/fixMates.ts`],
    answer: ["useMatesListingSettled"],
    derive: [],
    read: "`useMatesListingSettled` from `zerops/fixMates.ts`: a name the listing lacks says nothing before it",
  },
  {
    concept: "asking a Mate to fix a place",
    owner: [`${WEB}/components/zerops/projects/usePlaceFix.ts`],
    answer: ["usePlaceFix"],
    derive: [],
    read: "`usePlaceFix` from `components/zerops/projects/usePlaceFix.ts`: which of the viewer's Mates is asked, with the problem written, on the overview's card and the project's page alike",
  },
  {
    concept: "what a Stage lacks",
    owner: [`${RUNTIME}/stageLacks.ts`, `${WEB}/zerops/useStageValues.ts`],
    answer: [
      "stageLacksOf",
      "stageLacksState",
      "stageLacksWords",
      "stageLacksSentence",
      "missingValues",
      "StageLacks",
      "useStageOperator",
      "useStageValues",
      "StageValueSteps",
    ],
    derive: [],
    read: "`useStageValues` from `zerops/useStageValues.ts` on its page, a place's `lacks` with the words of `zerops/stageLacks` everywhere else",
  },
  {
    // Every surface that shows a vault value takes it here, so none can show one HQ kept no
    // receipt of.
    concept: "a vault value shown to a person, its receipt kept",
    owner: [`${WEB}/zerops/useVaultReveal.ts`],
    answer: ["useVaultReveal"],
    derive: [],
    read: "`useVaultReveal` from `zerops/useVaultReveal.ts`",
  },
  {
    concept: "a project's vault, held while its caller is drawn",
    owner: [`${WEB}/zerops/useProjectVault.ts`],
    answer: ["useProjectVault"],
    derive: [],
    read: "`useProjectVault` from `zerops/useProjectVault.ts`",
  },
  {
    concept: "whether a vault held a key before a write",
    owner: [`${PROJECTIONS}/vault.ts`],
    answer: ["vaultWriteRow"],
    derive: [],
    inputs: {
      reader: `${PROJECTIONS}/vault.ts`,
      families: ["projectVariables", "serviceVariable"],
    },
    read: "`vaultWriteRow` from `data/projections/vault.ts`",
  },
  {
    concept: "when Zerops last wrote a vault value, which a write over it names",
    owner: ["packages/client-runtime/src/data/projections/vaultModel.ts"],
    answer: ["vaultWrittenAt"],
    derive: [],
    read: "`vaultWrittenAt` from `@t3tools/client-runtime/data`",
  },
  {
    concept: "whether removing a vault value needs confirmation and which apps lose it",
    owner: ["packages/client-runtime/src/data/projections/vaultChanges.ts"],
    answer: ["vaultRemoval", "VaultRemoval", "VAULT_READERS_UNKNOWN"],
    derive: [],
    read: "`vaultRemoval` from `@t3tools/client-runtime/data` for the row and text review",
  },
  {
    // Saving a vault edited as text writes only what the person changed since they opened it.
    concept: "what a person changed in a vault edited as text",
    owner: [
      `${WEB}/components/zerops/vault/vaultText.logic.ts`,
      `${WEB}/components/zerops/vault/vaultReview.logic.ts`,
    ],
    answer: [
      "openVaultText",
      "diffVaultText",
      "reviewedWrites",
      "reviewAfter",
      "writeVaultBatch",
      "VaultTextEdit",
    ],
    derive: [],
    read: "`openVaultText` as the text opens, `diffVaultText` and `reviewedWrites` for what it writes",
  },
  {
    concept: "whether a person's access change still holds their next change",
    owner: [`${PROJECTIONS}/accessOperations.ts`],
    answer: ["activeAccessChangeTargets"],
    derive: [],
    read: "`activeAccessChangeTargets` from `@t3tools/client-runtime/data`",
  },
  {
    // Saving a person's access writes only the levels changed on the page.
    concept: "what a person changed in somebody's project access",
    owner: [`${WEB}/components/settings/teamMember.logic.ts`],
    answer: ["editedAccess", "withAccessEdits", "refusedAccess", "showsSent"],
    derive: [],
    read: "`editedAccess` from `components/settings/teamMember.logic.ts`",
  },
  {
    concept: "a vault save's restarts at HQ",
    owner: [`${WEB}/zerops/vaultRestartsAtHq.ts`],
    answer: [
      "useVaultAskRestartsAtHq",
      "useVaultRestartsOpen",
      "restartAskAtHq",
      "useRestartAskAtHq",
      "restartReadersAtHq",
      "useRestartReadersAtHq",
      "VaultSave",
      "VaultSaved",
      "VaultNotSaved",
      "VaultRestartsEnded",
      "VaultRestartsRun",
      "writesOf",
    ],
    derive: [],
    read: "`restartAskAtHq` and `restartReadersAtHq` from `zerops/vaultRestartsAtHq.ts`: the vault ask card and the Vault panel hand a save's restarts to HQ, started before the write and marked written, unwritten, or neither where an answer was lost",
  },
  {
    concept: "where a crew run started from a card comes from",
    owner: [`${WEB}/components/ask/crewRunAsk.logic.ts`],
    answer: ["crewRunFrom"],
    derive: [],
    read: "`crewRunFrom` from `components/ask/crewRunAsk.logic.ts`: a card's start names its conversation, chapter task and item",
  },
  {
    concept: "why a crewmate's last start did not serve its work",
    owner: [`${RUNTIME}/crew/crewTry.ts`],
    answer: ["crewTryFailedWords"],
    derive: [],
    read: "`crewTryFailedWords` from `zerops/crew/crewTry.ts`: Try it's wait settles with it",
  },
  {
    concept: "a start that waits on the Mate",
    owner: [`${RUNTIME}/crew/crewRunStanding.ts`, `${WEB}/zerops/crew/useCrewLandingRead.ts`],
    answer: ["crewStartHeld", "CrewStartHeld", "crewStartUnshipped", "useCrewLandingRead"],
    derive: [],
    read: "`crewStartHeld` from `@t3tools/client-runtime/zerops/crew/crewRunStanding`: a task's card says the crew's refusal (a dev service off main, its last work in no Draft) with its one press, which asks the Mate (`crewOnCard`); a surface saying a dev service is off main asks the crew to read it again through `useCrewLandingRead`",
  },
  {
    concept: "how a crew run starts",
    owner: [
      `${RUNTIME}/crew/crewRunStanding.ts`,
      `${RUNTIME}/crew/crewLanding.ts`,
      `${WEB}/components/zerops/crew/useCrewRunFrom.ts`,
    ],
    answer: [
      "crewStartOptions",
      "crewDefaultLanding",
      "crewReviewer",
      "crewUsageStop",
      "useCrewRunFrom",
    ],
    derive: [],
    read: "`crewStartOptions` from `@t3tools/client-runtime/zerops/crew/crewRunStanding`: every start of a crew run, its usage stop by the crew's meter (`crewUsageStop`) and who lands its pieces by whether the crew has a lead (`crewDefaultLanding`, from `crew/crewLanding`), which the run dialog opens on and by which the Mate's person sits in Reviews or not (`crewReviewer`); `useCrewRunFrom`: whom a run started away from a card reports to",
  },
  {
    concept: "who a crew's run waits on",
    owner: [`${RUNTIME}/crew/crewAccess.ts`, `${WEB}/components/zerops/crew/CrewRows.logic.ts`],
    answer: ["crewRunLock", "crewNeedFixable"],
    derive: [],
    read: "`crewRunLock` from `@t3tools/client-runtime/zerops/crew/crewAccess`: without a lock the run's presses are the reader's and what it waits on waits on them; `crewNeedFixable`: whether a broken piece's need has a way on for the reader, so the run waits on them for it. Every surface reading a run's wait (its card, the Crew tab's card) hands `crewRunStanding` both",
  },
  {
    concept: "crewmate need",
    owner: [`${RUNTIME}/crew/crewTabLine.ts`],
    answer: ["crewmateNeed", "crewAgentRefusal", "crewPlannedPieces", "crewLeftPieces"],
    derive: [],
    read: "what of its crew waits on the reader at one crewmate: `crewmateNeed` from `@t3tools/client-runtime/zerops/crew/crewTabLine`, the same need the crew card's line presses; `crewAgentRefusal`: the reason its agent refused its piece, while it still runs on what refused; `crewPlannedPieces`: what its lead planned that waits for a run; `crewLeftPieces`: what its stopped run left begun",
  },
  {
    concept: "Whether a change's card answers for HQ's notice",
    owner: [`${WEB}/components/zerops/MateMessageRow.logic.ts`],
    answer: ["noticeMoot"],
    derive: [],
    read: "`noticeMoot` from `components/zerops/MateMessageRow.logic.ts`: such a notice draws no row",
  },
  {
    concept: "Which files a conflict notice names, and in which repository",
    owner: [`${WEB}/components/zerops/MateMessageRow.logic.ts`],
    answer: ["conflictNoticeFiles"],
    derive: [],
    read: "`conflictNoticeFiles` from `components/zerops/MateMessageRow.logic.ts`: each file, with its repository where the change touches several or clashes in several",
  },
  {
    concept: "Whether a person sees Adobe Express",
    owner: [`${WEB}/components/express/useExpressOn.ts`],
    answer: ["useExpressOn"],
    derive: [],
    read: "`useExpressOn` from `components/express/useExpressOn.ts`",
  },
  {
    concept: "Mate settings address",
    owner: [`${WEB}/components/settingsNext/mates/useMateSettingsLocation.ts`],
    answer: ["useMateSettingsLocation", "useMateSettingsHere", "useMateEntriesLocation"],
    derive: [],
    read: "`useMateSettingsLocation` from `components/settingsNext/mates/useMateSettingsLocation.ts`",
  },
  {
    concept: "open Mate route",
    owner: [
      `${WEB}/threadRoutes.ts`,
      `${WEB}/routes/-environmentTargets.ts`,
      `${WEB}/zerops/useOpenMate.ts`,
    ],
    answer: [
      "useOpenMate",
      "useOpenMateFromRouter",
      "resolveThreadRouteRef",
      "useKnownMateConversation",
      "comingHandOverDestination",
    ],
    derive: ["selectOpenMatePathname", "matchOpenMateRoute", "resolveOpenMateConversation"],
    restricted: ["openMenuMate", "useRouteMateProject"],
    wireTypes: ["HqChatLink"],
    read: "`useOpenMate` from `threadRoutes.ts`",
  },
  {
    concept: "the conversation a task was put from, opened",
    owner: [`${WEB}/zerops/useBoardTasks.ts`],
    answer: ["useOpenTaskConversation"],
    derive: [],
    read: "`useOpenTaskConversation` from `zerops/useBoardTasks.ts`",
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
      families: ["publicRouting", "routingProject", "publicPortRouting"],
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
      "HqMateEntryRow",
      "HqMateEntriesPage",
      "HqAiKeyView",
      "HqChannelView",
      "HqDiscordChannelView",
      "HqDiscordView",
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
      "stageCoversRelease",
      "stageStandings",
      "stageRead",
      "stageMarks",
      "workLiveSince",
      "workHasRelease",
      "workStageMark",
      "StageMark",
    ],
    derive: [],
    inputs: { reader: `${PROJECTIONS}/stageStanding.ts`, fields: ["HqWorkVerdict.stands"] },
    wireTypes: ["HqDeployAnswer", "HqPreview", "HqPushNavigationJob", "ChangeStop"],
  },
  {
    // HQ's finished answer: a window draws its words and derives nothing from them.
    concept: "where a thing stands, in HQ's words",
    owner: ["packages/contracts/src/says.ts"],
    answer: ["Says"],
    derive: [],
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
    // The settings stores keep only what differs from the defaults.
    concept: "what a client settings store keeps",
    owner: [`${SHARED}/clientSettingsStore.ts`],
    answer: ["storedClientSettings"],
    derive: [],
  },
  {
    concept: "time words",
    owner: [`${SHARED}/timeWords.ts`],
    answer: ["agoWords", "compactAgoParts", "elapsedWords"],
    derive: [],
    restricted: [
      "compactSidebarTimeLabel",
      "endedWords",
      "formatDuration",
      "formatElapsedDurationLabel",
      "formatRelativeTime",
      "formatRelativeTimeLabel",
      "shortAge",
    ],
  },
  {
    concept: "work title",
    owner: [`${PROJECTIONS}/appWork.ts`, `${RUNTIME}/work/workTitle.ts`],
    answer: ["appWork", "workTitleOf", "changeWorkTitle", "DraftlessName", "draftlessName"],
    derive: [],
    inputs: { reader: `${PROJECTIONS}/appWork.ts`, families: ["hqAppWork"] },
    read: "the Work title from HQ in appWork; before a Draft, what the work is known by from `draftlessName`",
  },
  {
    // Work a Mate makes in a conversation that no Draft holds yet: which of its copies hold it,
    // the Draft a copy's work becomes, the one sheet its card opens and what that sheet is handed.
    concept: "work no Draft holds yet",
    owner: [
      `${RUNTIME}/mateWork.ts`,
      `${WEB}/components/chat/draftlessSheet.logic.ts`,
      `${WEB}/components/chat/draftlessPanel.ts`,
    ],
    answer: [
      "MateWorkCopy",
      "MateWorkLine",
      "chatDraftlessWork",
      "draftOfCopy",
      "draftlessSheetTarget",
      "DraftlessPanelRead",
      "openCodeChanges",
      "useDraftOfPanel",
      "useDraftlessPanel",
      "useDraftlessPanelFeed",
    ],
    derive: [],
    read: "the card of work no Draft holds yet opens the sheet `draftlessSheetTarget` names, and that sheet reads what its conversation hands it (`useDraftlessPanel`) and the Draft its copy's work becomes (`useDraftOfPanel`)",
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
      "cardAfterPut",
      "BoardPutHere",
      "boardPutsHere",
      "ComposerBoardTask",
      "useComposerBoardTask",
      "ManualTaskDraft",
      "useManualTaskPut",
      "useBoardPutsHere",
      "putBackRequest",
      "usePutBackInLine",
      "ManualPutAnswer",
      "useDraftStillReads",
    ],
    derive: [],
    read: "`useComposerBoardTask`, `useManualTaskPut`, `usePutBackInLine` and `useBoardPutsHere` from `zerops/useComposerTask.ts`; the mode chip's words and `putBackRequest` from `zerops/composerTask.ts`",
  },
  {
    concept: "asking GitHub again for a refused push",
    owner: [`${WEB}/zerops/useCheckGithub.ts`],
    answer: ["useCheckGithub", "CheckGithubSaid"],
    derive: [],
    read: "`useCheckGithub` from `zerops/useCheckGithub.ts`",
  },
  {
    concept: "how far HQ is with keeping an asked origin in Mate",
    owner: [`${WEB}/components/zerops/origin/originAsk.logic.ts`],
    answer: ["originBringing", "originLeft", "originNotBrought"],
    derive: [],
    read: "`originBringing`, `originLeft` and `originNotBrought` from `components/zerops/origin/originAsk.logic.ts`",
  },
  {
    // One change sent to GitHub once: the engine's ask, HQ's send of it, this person's right and
    // press, and where its card stands. The card, its container, the conversation's watch and the
    // timeline draw these answers and decide nothing of their own.
    concept: "where a send of a change to GitHub stands, as its card says it",
    owner: [
      `${WEB}/components/zerops/githubSend/githubSendAsk.logic.ts`,
      `${WEB}/components/zerops/githubSend/githubSendAnswers.ts`,
      `${WEB}/components/zerops/githubSend/useGithubSendAsk.ts`,
    ],
    answer: [
      "useGithubSendAsk",
      "useGithubSendAskRecord",
      "useGithubSendOpen",
      "useGithubSendsDone",
      "GithubSendAskWhere",
      "githubSendAskState",
      "GithubSendCard",
      "GithubSendAskPlace",
      "githubSendAskPlaces",
      "githubSendAskPlacesKey",
      "githubSendAskRowId",
      "isGithubSendAskActivity",
      "githubSendAskTitle",
      "sentPullRequestWords",
      "OPEN_PULL_REQUEST",
      "GITHUB_SEND_ONCE",
      "GITHUB_SEND_HELD",
      "sendRepositories",
      "sendOpeningAccount",
    ],
    derive: [],
    read: "`useGithubSendAsk` from `components/zerops/githubSend/useGithubSendAsk.ts`",
  },
  {
    concept: "why a connected repository's mirror stands still, as the connect card says it",
    owner: [`${WEB}/components/zerops/mirror/mirrorAsk.logic.ts`],
    answer: ["mirrorStopped", "mirrorCopy", "mirrorAskAnswer"],
    derive: [],
    read: "`mirrorStopped` from `components/zerops/mirror/mirrorAsk.logic.ts`",
  },
  {
    concept: "change token",
    owner: [`${RUNTIME}/work/changeToken.ts`, `${WEB}/zerops/useChangeTokenFace.ts`],
    answer: ["changeTokenFace", "ChangeTokenFace", "useChangeTokenFace"],
    derive: [],
    read: "`useChangeTokenFace` from `zerops/useChangeTokenFace.ts`",
  },
  {
    concept: "a change's line in a list, as its card stands it",
    owner: [`${RUNTIME}/mateNextStep.ts`, `${WEB}/zerops/useMarkedLine.ts`],
    answer: ["markedLine", "useMarkedLine", "useGitChangesStatus"],
    derive: [],
    read: "`useMarkedLine` from `zerops/useMarkedLine.ts`",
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
    answer: ["resolveThreadStatus", "statusLabel"],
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
    // The pointer over a conversation's foot reads the engine's open vault asks of the
    // conversation, ordered by the cards its list draws.
    concept: "the vault values a conversation waits on the reader for",
    owner: [
      `${WEB}/components/chat/waitingPointer.logic.ts`,
      `${WEB}/components/chat/conversationCards.ts`,
    ],
    answer: [
      "waitingPointer",
      "openVaultAsks",
      "drawnCards",
      "DrawnCard",
      "PointedCard",
      "WAITING_POINTER_WORDS",
      "usePublishConversationCards",
      "useWaitingCards",
      "showWaitingCard",
      "WaitingCard",
      "nextWaitingCard",
      "pointerWay",
      "PointerWay",
      "CardSide",
      "useCardWay",
    ],
    derive: [],
    read: "`useWaitingCards` from `components/chat/conversationCards.ts`: the engine's open vault asks of this conversation for a reader who answers here, top to bottom",
  },
  {
    concept: "waiting for you",
    owner: [
      `${WEB}/zerops/useNeedsYou.ts`,
      `${WEB}/zerops/usePressedAsk.ts`,
      `${WEB}/zerops/waiting.logic.ts`,
      `${WEB}/zerops/waitingKinds.ts`,
      `${WEB}/zerops/waitingRow.ts`,
      `${WEB}/zerops/waitingNotice.ts`,
      `${WEB}/zerops/waitingOpens.ts`,
      `${WEB}/zerops/useSendCard.ts`,
      `${WEB}/zerops/useInstallationAccept.ts`,
      "packages/shared/src/scheduleWords.ts",
      `${WEB}/components/zerops/projects/useWaitingAnswer.ts`,
      `${WEB}/components/chat/useStartAnswer.ts`,
    ],
    answer: [
      // What waits on the viewer in one application, as its Board, pages and app bars mark it.
      "useAppNeedsYou",
      "AppNeedsYou",
      "needsYouList",
      "useNeedsYouByMate",
      "viewerWaits",
      // Where a pressed release request opens: Needs you, or its Task Board once it was answered.
      "usePressedAsk",
      "pressedMergeWork",
      "PressedAskPlace",
      // Needs you's entries, and those in one project: what its overview card asks.
      "needsYouEntries",
      "needsYouIn",
      "signInAsked",
      // What waits in the organization itself, and its GitHub account accepted from its row.
      "isOrgWait",
      "useInstallationAction",
      // A proposed schedule's days, said the same in Settings.
      "scheduleDays",
      "waitingCountWords",
      "projectWaitLabel",
      "fixRequest",
      "waitAskers",
      "openCrewWait",
      // What a notice of a Mate says: who asks, what, and its press.
      "askNotice",
      "ringWords",
      "waitingNotice",
      "WaitNotice",
      "waitingRowOf",
      "WaitingRowFacts",
      // Needs you's rows as a project's card draws and presses them: each row's press and what it opens to.
      "needsYouAct",
      "mergeAskedOf",
      "needsYouWords",
      "NeedsYouAct",
      "NeedsYouEntry",
      "NeedsYouList",
      "NeedsYouListRow",
      "WaitingItem",
      "WaitingMateItem",
      "WaitingReleaseAsk",
      "isMateWait",
      // The card a Mate's question to another Mate stands on, as its row opens to it.
      "useSendCard",
      // What a Mate waits on as its row opens to it, each kind's reading and presses.
      "useWaitingAnswer",
      "useWaitingQuestion",
      "useWaitingStart",
      "useWaitingStartCard",
      // The start question's card in its conversation and under its row.
      "useStartAnswer",
      "useWaitingVault",
      "isReleaseResult",
    ],
    derive: [],
    inputs: {
      reader: `${WEB}/zerops/waitingKinds.ts`,
      fields: ["WaitingMate.signInNeed", "WaitingMate.reviewCounts"],
    },
  },
  {
    // The app's own theme before any design stands: the likeliest stylesheet of the conversation's
    // code and its text. The way in to a new design draws "Your app's design system" from this
    // one answer and writes the system's first files from it; no surface reads the app's files there.
    concept: "the app's theme for its design system",
    owner: [`${WEB}/zerops/designs/appSystem.ts`],
    answer: ["useAppSystemOffer", "AppSystemOffer"],
    derive: [],
  },
  {
    // Which of the person's own Mates a problem's fix is asked of, and whether that is known yet:
    // a surface draws no other step while it is not.
    concept: "the Mate a fix is asked of",
    owner: [`${WEB}/zerops/fixMates.ts`],
    answer: ["useFixMates", "useFixMatesSettled", "runFixMate"],
    derive: [],
  },
  {
    // The person's own Mates of a project, each with when they last opened it, for the rule that
    // picks the one a press opens on (`fixMateChoice`): a project's design opens on it, and is
    // copied to another project that has one; its files are read while that Mate is connected.
    concept: "the person's Mates of a project, as the Mate a press opens on is picked from",
    owner: [`${WEB}/zerops/fixMates.ts`],
    answer: ["useGroupMates", "useProjectsWithMate", "useConnectedMate"],
    derive: [],
  },
  {
    // A project's design as HQ's Git browser holds it at a commit: the design panel's while its
    // Mate is away, a design's first page on the project's page.
    concept: "a project's design as HQ holds it",
    owner: [`${WEB}/zerops/designs/useSavedDesigns.ts`],
    answer: ["useSavedDesign"],
    derive: [],
  },
  {
    // A message's uploads: each picture's and file's state, what a failure says, and which failures
    // Send tries again before it goes. The composer and the send read these answers.
    concept: "attachment upload",
    owner: [`${WEB}/lib/attachmentUploadQueue.ts`, `${WEB}/lib/attachmentUploadState.ts`],
    answer: ["retryFailedAttachmentUploads", "uploadsSendRetries"],
    derive: [],
  },
  {
    // A press on Send its composer could not make yet: it waits by the draft, not in the composer's
    // view, and the conversation's composer makes it once it can. Where the person left, the app's
    // layout makes it (`LeftSendsSender`).
    concept: "a pressed send that waits for its composer",
    owner: [
      `${WEB}/composerHeldSends.ts`,
      `${WEB}/components/chat/leftSend.logic.ts`,
      `${WEB}/components/chat/LeftSend.tsx`,
    ],
    answer: [
      "HeldSend",
      "holdSend",
      "takeHeldSend",
      "useHeldSend",
      "heldSendStep",
      "leftSendStep",
      "leftSends",
      "useLeftSends",
      "useLeftQueued",
      "useHeldSendsByDraft",
      "PressSettings",
      "leftSendSettings",
      "beginPictureReads",
      "picturesBeingRead",
      "usePicturesBeingRead",
      "useComposerShown",
      "heldSettingsKey",
    ],
    derive: [],
  },
  {
    // A send reads its pictures and waits for its Mate after its page is gone: the Mate stays
    // connected from the press to the send's end.
    concept: "a Mate held for a send under way",
    owner: [`${WEB}/zerops/accountEnvironments.ts`],
    answer: ["useWhileMateHeld"],
    derive: [],
  },
  {
    // The composer and the layout send one message alike: the name it gives its conversation.
    concept: "the conversation a first message opens, and its name",
    owner: [`${WEB}/components/chat/conversationSend.logic.ts`],
    answer: ["sendTitle", "opensConversation"],
    derive: [],
  },
  {
    // Whether a message to a crewmate is known not to have arrived, and why.
    concept: "a message to a crewmate that failed",
    owner: [`${WEB}/zerops/crew/useCrewCommand.ts`],
    answer: ["crewSendFailure"],
    derive: [],
  },
  {
    // A crewmate as its page edits it: from the crew's files, or from its feed until they are read.
    concept: "a crewmate as its page edits it",
    owner: [`${WEB}/zerops/crew/crewHome.ts`],
    answer: ["CrewmateDraft", "emptyCrewmateDraft", "crewmateDraftOf", "crewmateDraftOfStanding"],
    derive: [],
  },
  {
    // What a tab had not sent when a Stop, a Cancel or a refusal came: the box of its conversation
    // tells what its editor holds, and the words go back there, or to the stored draft if none is open.
    concept: "what a tab had not sent, back in its message box",
    owner: [`${WEB}/zerops/restoreQueued.ts`],
    answer: ["openMessageBox", "restoreQueuedMessages", "giveBackQueued"],
    derive: [],
  },
  {
    // HQ's Send back of a Draft its person asked its Mate to change: kept with the message, sent once
    // the Mate has it, after a reload too.
    concept: "a Draft sent back once its message is out",
    owner: [`${WEB}/zerops/sendBack.ts`, `${WEB}/composerDraftStore.ts`],
    answer: ["ChangeSendBack", "OfferedBack", "sendBackOf", "sendBackNoteKey", "useSendBack"],
    derive: [],
  },
  {
    // What a person wrote and its Mate did not take: which messages this browser sent or took back,
    // and what became of one sent just before a reload. The conversation reads these answers.
    concept: "a message whose words come back",
    owner: [`${WEB}/composerWordsBack.ts`, `${WEB}/components/chat/savedSendRecovery.ts`],
    answer: [
      "sendEndWords",
      "putWordsBack",
      "sentIn",
      "takenBackIn",
      "takeWordsOut",
      "useSavedSendRecovery",
      "settleFailedSend",
      "landAim",
      "checksSend",
      "useChecksSend",
    ],
    derive: [],
  },
  {
    // Who has the words of a message its agent did not get: the offer over the box, the row's Send
    // again and its press read this one answer.
    concept: "who has a returned message's words",
    owner: [
      `${WEB}/components/ChatView.logic.ts`,
      `${WEB}/components/chat/SendAgain.tsx`,
      `${WEB}/types.ts`,
    ],
    answer: ["wordsBackOffer", "wordsToSendAgain", "SendAgainPress", "useSendAgain"],
    derive: [],
  },
  {
    // The line under a message, and why it stands there: each reason is one the record holds.
    concept: "where a sent message stands",
    owner: [
      `${WEB}/components/chat/deliveryWords.logic.ts`,
      "packages/client-runtime/src/data/projections/mateEngine.ts",
      `${SHARED}/threadStatus.ts`,
    ],
    answer: ["deliveryWords", "MessageDelivery", "MessageWaitsFor", "agentNameOf"],
    derive: [],
  },
  {
    // A message goes under one id, and its Mate's refusal of it is read by its code.
    concept: "a message's one send",
    owner: ["packages/client-runtime/src/data/engineCommands.ts"],
    answer: ["turnMessageKey", "engineRefusalCode"],
    derive: [],
  },
  {
    // Whether a source still brings tasks, and what a press on it is doing: Settings, the
    // project's sources and a schedule's card read these.
    concept: "a task source's standing",
    owner: [
      `${WEB}/components/settings/automatedMatesSettings.logic.ts`,
      `${WEB}/components/settings/taskSourcesSettings.logic.ts`,
      `${WEB}/components/settings/automationParts.tsx`,
      `${WEB}/components/zerops/projectAutomation/projectAutomation.logic.ts`,
      "packages/client-runtime/src/data/projections/hqTaskSources.ts",
    ],
    answer: [
      "sourceReading",
      "scheduleReading",
      "slackRefusal",
      "scheduleFormRequest",
      "webhookDisplay",
      "writeUnderWay",
      "workingWords",
      "SettingHeld",
      "TaskSourceSettingValue",
    ],
    derive: [],
  },
  {
    // Which pictures of a stashed prompt its stash keeps and which go back to the composer.
    concept: "where a stashed prompt's pictures stand once saved",
    owner: [`${WEB}/components/chat/stashedImages.ts`],
    answer: ["settleStashedImages"],
    derive: [],
  },
  {
    // A change HQ does not know or could not read says why in the sheet's place; while it is asked, nothing.
    concept: "why a change's sheet has nothing to show",
    owner: [`${WEB}/zerops/changeRead.ts`],
    answer: ["changeReadReason"],
    derive: [],
  },
  {
    // Settings › General edits the Mate last opened, or one the person may change: which one, and why
    // its rows cannot be changed now, is told once for all of them.
    concept: "whose settings Settings › General edits",
    owner: [
      `${WEB}/components/settings/useGeneralSettings.ts`,
      `${WEB}/components/settings/SettingsPanels.logic.ts`,
    ],
    answer: [
      "useGeneralSettings",
      "generalSettingsEnvironment",
      "generalSettingsTarget",
      "mateSettingsLine",
    ],
    derive: [],
  },
  {
    // Zerops refuses to remove a member while keys they minted are in use: the keys, and who may take them.
    concept: "what a member's removal waits on",
    owner: [`${WEB}/zerops/useMemberTakeOver.ts`],
    answer: ["useMemberTakeOver", "TakeOverGrants"],
    derive: [],
  },
  {
    // A card shows the login its viewer started and hides another person's, which still holds the agent.
    concept: "the login an agent's sign-in card shows",
    owner: [`${WEB}/components/zerops/ZeropsAgentSignIn.logic.ts`],
    answer: ["cardLogin", "loginRunning", "CancellingLogins", "LeftLogins"],
    derive: [],
  },
  {
    // A crewmate's page opened at a message it did not get, or at what it needs, until that is settled.
    concept: "what a crewmate's page opens on",
    owner: [
      `${WEB}/components/zerops/crew/useCrewPageNeed.ts`,
      `${WEB}/components/zerops/crew/CrewRows.logic.ts`,
    ],
    answer: ["useCrewPageNeed", "crewDeliveryFix"],
    derive: [],
  },
  {
    // Whether the viewer may write in a conversation, as whom, and who owns its Mate.
    concept: "who the viewer is in a conversation",
    owner: [`${WEB}/components/chat/useConversationAccess.ts`],
    answer: ["useConversationAccess"],
    derive: [],
  },
  {
    // A message between Mates is asked, answered or told: its row and its heading say the same verb.
    concept: "what a message between Mates does, in a word",
    owner: ["packages/contracts/src/mateMessage.ts"],
    answer: ["mateMessageVerb"],
    derive: [],
  },
  {
    // Amounts shown in whole cents beside their sum add up to it.
    concept: "an amount's parts in whole cents",
    owner: [`${PROJECTIONS}/shares.ts`],
    answer: ["shareCents"],
    derive: [],
  },
];

export const WIRE_TYPES = OWNER_MAP.flatMap((row) => row.wireTypes ?? []);
