import type { MediaProvider } from "@t3tools/contracts";
import { HqMadeUsage } from "@t3tools/shared/hqMade";
import type { HqMediaKeyChange, HqMediaKeyRequest } from "@t3tools/shared/hqMediaKeys";
import { hqRequest } from "./request.ts";
import { HqBrowser, HqBrowsers } from "@t3tools/shared/hqBrowsers";
import {
  BROWSER_SIGNED_OUT,
  browserToCheck,
  replacementWithdrawal,
  missingBrowser,
  type BrowserStanding,
  type browserStanding,
} from "./browserStanding.ts";
import { browserCode, publicKey, signText, type DoorBrowser } from "./browserKey.ts";
import { ObserveCredential } from "./observeCredential.ts";
import type { ReadAccessOutcome } from "./readAccess.ts";
import {
  readDeletionPlan,
  type HqDeletionChoice,
  type HqDeletionPlan,
  type HqDeletionReview,
} from "./deletionPlan.ts";
import { type HqProblem, HqRefusal } from "@t3tools/shared/hqProblems";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { RECIPE_TIER_PATHS, type MovedRecipe } from "@t3tools/shared/hqRecipe";
import {
  HqAccessOffers,
  HqServiceDeletion,
  HqGitStageAccess,
  HqNewProjectAccess,
  HqRepoStorage,
  ReadAccessRequest,
  ReadAccessRequests,
  type HqRepoCapRequest,
  type HqNewProjectKind,
  type KeptGitAnswer,
  type KeptGitNamed,
  type MatePersona,
  type VoiceLanguage,
} from "@t3tools/contracts";
import { HqRemoteRefusal } from "@t3tools/shared/hqGitTargets";
import { HqGitOperationReceipt, type HqGitTargetIntent } from "@t3tools/shared/hqGitTargets";
import { HqAutoUpdatePolicy } from "@t3tools/shared/mateAutoUpdatePolicy";
import { HqTierTags, type HqTierTagsRequest } from "@t3tools/shared/hqTierTags";
import {
  HqArtifactAnswer,
  HqArtifactList,
  type HqArtifact,
  type HqArtifactUpload,
} from "@t3tools/shared/hqArtifacts";
import {
  followPath,
  HqFollow,
  type HqFollowLevel,
  type HqFollowRequest,
  type HqFollowValue,
} from "@t3tools/shared/hqFollow";
import { HqStage, HqStageFollow } from "@t3tools/shared/hqStage";
import { HqOperationFailure } from "@t3tools/shared/hqOperationFailure";
import { PersonaTemplate, type SavePersonaTemplate } from "@t3tools/shared/personaTemplates";
import { HqActivityEntry, HqActivityPage, HqMateEntriesPage } from "@t3tools/shared/hqActivity";
import {
  HqGithubInstallView,
  HqGithubManifestView,
  HqGithubReachView,
  HqGithubView,
  type HqGithubInstallRequest,
  type HqGithubManifestRequest,
  type StartConnectRequest,
} from "@t3tools/shared/hqGithub";
import type { StartFollowsRequest } from "@t3tools/shared/hqChanges";
import { RASTER_CONTENT_TYPES } from "@t3tools/shared/hqAttachments";
/**
 * HQ's API as the client calls it (`mate-hq spec/protocol.md`), through HQ's door.
 *
 * A person signs in at `POST /api/door` with their Zerops access token, its expiry and the organization.
 * The browser signs a digest of that request's token and sends `browser: {}` if it has no proof.
 * HQ issues a session that ends no later than the token. The client sends it as a bearer and
 * renews it through the door with a current token.
 * Create, an operation's Continue, hand-over and take-over replace also carry the access token for
 * HQ’s Zerops writes; a take-over list read carries it for HQ's Zerops read.
 * Where the account keeps it (`kept`), a load presents the kept session before any sign-in.
 *
 * Every failure is an {@link HqError}: `unavailable` when HQ could not be reached or does not
 * answer, `refused` when it
 * answered no — with HQ's own code and words — and `uncertain` when a write's answer was lost and
 * what HQ holds, read back at once, does not show it made.
 *
 * @module hq/client
 */
import {
  type AcceptChangePin,
  AcceptChangeReceipt,
  SendBackReceipt,
  type SendBackNote,
  AppReposGovernance,
  type HqRepoGovernance,
  changeQuerySuffix,
  ChangeMetadataResponse,
  ChangeCommitsResponse,
  type ChangeDetailQuery,
  type ChangeMetadataQuery,
  type ChangePressRequest,
  type ChangeVersionPin,
  type RebuildChangePin,
  type CloseChangePin,
  CloseChangeReceipt,
  HqChange,
  type HqRun,
  type ChangeLink,
  type MergeChangePin,
  type MergeAskPin,
  MergeAsksReceipt,
  type MergeRecipientsPin,
  MergeVersionReceipt,
  RebuildChangeReceipt,
  type StopBuildPin,
  Sha,
  StopBuildReceipt,
} from "@t3tools/shared/hqChanges";
import { GitCredential, GitCredentialList, type GitCredentialRecord } from "@t3tools/shared/hqGit";
import { HqDeployAnswer, WithDeploys } from "@t3tools/shared/hqDeploys";
import {
  Release,
  PushTagAgainAnswer,
  ReleaseServicePlan,
  type CreateReleaseRequest,
  type ProductionServiceChoices,
  type ProductionShape,
  RollbackPlan,
  type RollbackRequest,
  ReleaseTag,
} from "@t3tools/shared/hqRelease";
import type { HqOffers } from "@t3tools/shared/hqOffers";
import {
  HQ_STREAM_RELOAD_CLOSE,
  HqWriteCommit,
  HqPressSettlement,
  type HqCurrentWork,
  type HqHiddenEnvironment,
  type HqMateOpenWork,
  type HqMateFailedService,
  type HqMateServiceAsk,
  type HqNavigationMateStage,
  type HqProjectMay,
  HqOperationSays,
  type HqNavigationAppChanges,
  type HqNavigationAppReleases,
  type HqNavigationIntake,
  type HqNavigationMateTask,
} from "@t3tools/shared/hqStream";
import {
  appDetailScope,
  NAVIGATION_SCOPE,
  openingBySession,
  openingByTicket,
  type StructureSocketHandlers,
} from "./structureSocket.ts";
import { HqMergersAnswer, type HqMergers, type HqMergersRequest } from "@t3tools/shared/hqMergers";
import {
  type HqDropDeletesBranch,
  HqDropDeletesBranchAnswer,
  type HqNewWorkStart,
  HqNewWorkStartAnswer,
  type HqNewWorkStartValue,
} from "@t3tools/shared/hqModes";
import {
  HqOutsideProductionAnswer,
  type HqOutsideProductionRequest,
} from "@t3tools/shared/hqOutsideProduction";
import type { HqOutsideTarget } from "@t3tools/shared/hqEnvironment";
import {
  HqAiKeyView,
  HqChannelView,
  HqDiscordChannelView,
  HqDiscordView,
  HqIntakeView,
  HqScheduleView,
  HqBellDeviceKept,
  type HqBellMate,
  HqBellMatesView,
  HqBellView,
  type HqBellDeviceRequest,
  HqPlanAnswer,
  HqTaskAnswer,
  type HqEditTaskRequest,
  type HqPlanTasksRequest,
  type HqPutTaskRequest,
  type HqTakeTaskRequest,
  type HqTaskMessageRequest,
  HqSlackChannels,
  HqSlackView,
  type HqTaskLimitsRequest,
  HqTaskLimitFacts,
  type HqTaskLimitsRead,
  HqTaskLimitsView,
  HqWebhookView,
  HqAppTask,
  type HqAiKeyRequest,
  type HqChannelRequest,
  type HqDiscordChannelRequest,
  type HqDiscordConnectRequest,
  type HqIntakeRequest,
  type HqScheduleRequest,
  type HqSlackConnectRequest,
  type HqWebhookRequest,
} from "@t3tools/shared/hqIntake";
import {
  briefPictures,
  hqPicturePath,
  taskPictureMarkdown,
  type HqPictureLink,
  type TaskPicture,
} from "@t3tools/shared/taskPictures";
import { HqTakeOverList, HqTakeOverStarted } from "@t3tools/shared/hqTakeOver";
import {
  type HqVoiceCallReport,
  type HqVoiceCallRequest,
  HqVoiceCallOpened,
  HqVoiceUsage,
} from "@t3tools/shared/hqVoice";
import { HqChatLink } from "@t3tools/shared/hqChatLinks";
import { HqAssistantConnected, HqAssistantRequest } from "@t3tools/shared/hqAssistants";
import type { OverviewLogins } from "@t3tools/shared/mateLink";
import type { RoleProjectKind } from "@t3tools/shared/zeropsRoles";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { AskedBirthIntent } from "../birthIntent.ts";
import type { AccessChange } from "../projectAccess.ts";
import {
  GIT_BROWSE_READS,
  gitBrowsePath,
  type GitBrowseBytesRead,
  type GitBrowseParams,
  type GitBrowseRead,
  type GitBrowseValue,
} from "../gitBrowse/reads.ts";
import { fileSize } from "../gitBrowse/blob.ts";
import { heldType } from "../gitBrowse/raw.ts";

import type { FetchImplementation, ZeropsAccess, ZeropsAccessAsk } from "../api.ts";
import type { CanonicalHqEnvironment } from "./environments.ts";
import { eachOf, entriesOf } from "./lists.ts";
import {
  artifactRefusedWords,
  GIT_BOX_UNAVAILABLE,
  HQ_DEFECT,
  hqDisagreesOn,
  hqRefusalWords,
  knownRefusalWords,
  MERGE_TOO_LARGE,
  mergeTooLargeWords,
  ZEROPS_NO_CREDENTIAL,
  ZEROPS_UNANSWERED,
} from "./refusals.ts";
import { accessEnded } from "./accessEnded.ts";
import { hqStructureOf } from "./structure.ts";
import { makeChiefCalls, type HqChiefCalls } from "./chief.ts";

/** An organization's HQ: its project, and the address its anchor names. */
export interface HqEndpoint {
  readonly projectId: string;
  readonly address: string;
}

/**
 * Who may ask a Mate: `people`, any Mate of its organization whose people all open its project (one
 * whose people do not waits for a person's Send); `owner`, its owner's own Mates only.
 */
export type MateAsks = "people" | "owner";

/** A Mate's record in HQ: its face in the grammar `readMateFace` reads. */
interface HqMateRecord {
  readonly face: string;
}

/**
 * A Mate as HQ reads it: its record, its birth, and — joined from HQ's overview of it, where the
 * reader may observe it (`hqMates.ts`) — its agents' logins.
 */
export interface HqMate extends Partial<HqMateRecord> {
  readonly may?: HqProjectMay | undefined;
  readonly work?: HqCurrentWork | null | undefined;
  /** Its open Work's keys Drafts and Pull requests; absent until HQ answers. */
  readonly open?: HqMateOpenWork | undefined;
  /** What runs for its application, its latest runs report; absent before its first. */
  readonly runs?: { readonly at: string; readonly runs: ReadonlyArray<HqRun> } | undefined;
  readonly birthId?: string | null;
  /** The accepted setup import, retained after its browser press ends. */
  readonly importProcessId?: string | undefined;
  /**
   * Who made it — whoever set its record up: a Mate recorded before HQ kept it is null; absent:
   * not read yet.
   */
  readonly madeBy?: string | null | undefined;
  /** Who asked for its stand-up, with its record: nobody is null; absent: not read yet. */
  readonly standupRequestedBy?: string | null | undefined;
  /** Who signed each of its agents' logins in, as its overview says; absent where HQ holds none. */
  readonly logins?: OverviewLogins;
  /** A ready agent outside Mate's sign-in flow, relayed in its overview. */
  readonly runsWithoutSignIn?: boolean;
  /**
   * It takes tasks from outside and runs on the organization's API key, never on a person's
   * sign-in (`HqNavigationMate.automated`); absent: not one.
   */
  readonly automated?: boolean | undefined;
  /** The task an automated Mate is on, or none. */
  readonly task?: HqNavigationMateTask | null | undefined;
  readonly keyRefused?: true | undefined;
  /** When HQ first heard another organization has its project (`HqNavigationMate.elsewhereSince`). */
  readonly elsewhereSince?: string | undefined;
  readonly keyWithoutProject?: true | undefined;
  readonly serviceAsks?: ReadonlyArray<HqMateServiceAsk> | undefined;
  readonly answersServices?: true | undefined;
  /** Its tier's services Zerops did not build (`HqNavigationMate.failedServices`); absent: none. */
  readonly failedServices?: ReadonlyArray<HqMateFailedService> | undefined;
  /** Its stage, its main's preview, as navigation names it (`HqNavigationMateStage`); absent where HQ names none. */
  readonly stage?: HqNavigationMateStage | undefined;
}

/**
 * What the person may do with a thing HQ streams, decided by the verb rule over their live Zerops
 * roles (`@t3tools/shared/zeropsOffers`): of a Mate `observe_mate`, `edit_mate_record`, `detach`;
 * of an environment its deploys and removal, and `finish`. Absent while those roles are not read.
 * Where a Mate may go HQ answers as the move opens.
 */
interface HqOffered {
  readonly may?: HqProjectMay | undefined;
  readonly can?: HqOffers;
}

/** HQ's held records, including projects whose removal has not finished at HQ. */
export interface HqAppContents {
  /** The same project, change, release and code repository records that guard Delete. */
  readonly empty: boolean;
  /** By id: still held at HQ, deleting or absent in HQ's Zerops view. */
  readonly deletingProjectIds: ReadonlyArray<string>;
}

/** HQ's structure: the organization's applications, and the Mates HQ holds in none. */
export interface HqStructure {
  readonly may?: HqProjectMay | undefined;
  /** What the person may do with the organization's applications (`organizationOffers`). */
  readonly can?: HqOffers;
  /**
   * Each placeable project, by id: one in the person's own live Zerops list that HQ holds no row
   * for, with whether they may write its Mate's record (`create_mate_record`), where their roles
   * are read. The client derives it; HQ sends none. Absent until both are read.
   */
  readonly placeable?: Readonly<Record<string, HqOffers>>;
  /** The Mates HQ holds in no application, their recorded names and their records. */
  readonly ungrouped: ReadonlyArray<
    {
      readonly projectId: string;
      readonly name?: string | undefined;
      readonly mate: HqMate;
      /** The operation HQ runs on it, as navigation shows it (`HqOperation`). */
      readonly operation?: HqOperation;
      /** What HQ itself offers the reader on it (`set_up_mate`). */
      readonly offers?: ReadonlyArray<string>;
    } & HqOffered
  >;
  readonly apps: ReadonlyArray<{
    readonly may?: HqProjectMay | undefined;
    readonly problems?: HqNavigationAppReleases["problems"] | undefined;
    readonly id: string;
    readonly name: string;
    /**
     * The operation HQ runs on it (`HqOperation`): its deletion with its code (`app_deletion`), or
     * another of its kinds; absent where navigation shows none.
     */
    readonly operation?: HqOperation;
    readonly projects: ReadonlyArray<
      {
        readonly projectId: string;
        readonly name?: string | undefined;
        readonly kind: string;
        readonly mate: HqMate | null | undefined;
        /** The operation HQ runs on it, as navigation shows it (`HqOperation`). */
        readonly operation?: HqOperation;
        /** What HQ itself offers the reader on it (`set_up_mate`). */
        readonly offers?: ReadonlyArray<string>;
      } & HqOffered
    >;
    /** What the person may do with it: its changes, its deploys, its release (`applicationOffers`). */
    readonly can?: HqOffers;
    /** While `can` is awaited: its verbs that no project decides (`applicationOffersBeforeProjects`). */
    readonly canBeforeProjects?: HqOffers;
    /** Set up Mate on one of its projects stands in for Add a Mate: no other Mate stands in it. */
    readonly setUpOffered?: true;
    /**
     * Absent while HQ's record of the application is not read whole: projected projects cannot
     * establish emptiness.
     */
    readonly contents?: HqAppContents;
    /**
     * Its stage and production with their deploys (`hq/environments.ts`); absent where HQ sent none
     * this build can read.
     */
    readonly environments?: ReadonlyArray<CanonicalHqEnvironment & HqOffered>;
    /** The Mates on their way into it whose attach has not landed. */
    readonly births?: ReadonlyArray<HqBirth>;
    /**
     * Where its automated Mates take tasks from, and how many wait for one to be free; null:
     * nowhere.
     */
    readonly intake?: HqNavigationIntake | null;
    readonly asks?: HqNavigationAppChanges["asks"];
    readonly releaseOffer?: HqNavigationAppReleases["releaseOffer"];
    /**
     * Who merges its changes, where it limits that: the organization's Owner and Admins, and the
     * people it names. Absent: whoever may push merges.
     */
    readonly mergers?: HqMergers;
    readonly newWorkStart?: HqNewWorkStart;
    readonly dropDeletesBranch?: HqDropDeletesBranch;
    /** Its stages and productions Zerops does not list to the person, to ask read access to. */
    readonly hiddenEnvironments?: ReadonlyArray<HqHiddenEnvironment>;
    /**
     * Each place's own creation HQ runs or stopped, oldest accepted first (`HqPlaceOperation`):
     * every row, page, dialog and menu mark reads its own place's here. Absent: none.
     */
    readonly places?: ReadonlyArray<HqPlaceOperation>;
  }>;
}

/**
 * A birth's operation as HQ runs it (`mate-hq spec/protocol.md` S13a): its phase, its failure, and
 * while it waits for its maker the person whose Continue it waits for.
 */
export const HqBirthOperation = Schema.Struct({
  endedAt: Schema.optionalKey(Schema.String),
  kind: Schema.Literal("birth"),
  phase: Schema.Literals([
    "accepted",
    "access_requested",
    "project_requested",
    "project_created",
    "project_ready",
    "key_requested",
    "import_requested",
    "import_accepted",
    "restart_requested",
    "delete_requested",
    "delete_accepted",
    "project_gone",
  ]),
  at: Schema.String,
  acceptedAt: Schema.String,
  failure: Schema.optionalKey(
    Schema.Struct({
      ...HqOperationFailure.fields,
      step: Schema.Literals([
        "create",
        "watch",
        "access",
        "settings",
        "key",
        "import",
        "restart",
        "delete",
        "prove",
        "zerops",
      ]),
    }),
  ),
  continueBy: Schema.optionalKey(Schema.String),
  /** Whom HQ gave which role on the project it creates, beside what their organisation role gives. */
  access: Schema.optionalKey(
    Schema.Array(Schema.Struct({ clientUserId: Schema.String, roleCode: Schema.String })),
  ),
});

/**
 * An open birth's lifecycle state, HQ's one derivation of it (`mate-hq spec/protocol.md`,
 * Lifecycle states): the client draws it and derives none.
 */
export const HqBirthState = Schema.Literals([
  "running",
  "waiting_for_maker",
  "failed",
  "awaiting_link",
  "awaiting_registration",
]);
export type HqBirthState = typeof HqBirthState.Type;

/**
 * A request a birth's state lets its reader ask HQ for (navigation, `births[].offers`): `continue`
 * its operation, `end` its waiting operation, `delete` the birth alone, or `delete_project`, the
 * Mate deletion of its project.
 * An offer is no permission: HQ decides the reader's right again at the press.
 */
export const HqBirthOffer = Schema.Literals(["continue", "end", "delete", "delete_project"]);
export type HqBirthOffer = typeof HqBirthOffer.Type;

/**
 * One thing an adopted birth's attempt may have written to the existing project (navigation,
 * `births[].left`): the `zcp` service its import asked for, the Mate key it minted, the project's
 * `mate` tag, its isolation settings,
 * the `OWNER` grant it asked for a person, and what enabling the project's own zcp service wrote
 * to it (the Mate key and HQ's address as secrets, `ZCP_MATE_ENABLED`, a restart).
 */
export const HQ_BIRTH_LEFT = [
  "zcp_service",
  "mate_key",
  "mate_tag",
  "isolation",
  "owner_grant",
  "zcp_enabled",
] as const;
export type HqBirthLeft = (typeof HQ_BIRTH_LEFT)[number];

/**
 * The operation HQ shows on a project, an application or a production (`mate-hq spec/protocol.md`
 * navigation, S13c): a Mate's deletion (`mate_deletion`), an application's (`app_deletion`), a
 * production's removal (`production_removal`), a project's move (`project_move`), an application's
 * rename (`app_rename`, S13d) or another kind it runs there, by its `id` (what Continue names), open
 * or stopped with its failure, which names who stopped it and why,
 * and while it waits for its maker the person whose Continue it waits for. An
 * application's rename names the projects of its receipt the person sees, each with its result once
 * it has one (`renamed`, `renamed_since`, `kept`, `moved`, `gone` or `refused:<Zerops' code>`). Its kind and
 * phase are read as strings: a kind or phase this build does not know never takes its project away.
 */
export const HqOperation = Schema.Struct({
  says: Schema.optionalKey(HqOperationSays),
  id: Schema.String,
  kind: Schema.String,
  tier: Schema.optionalKey(Schema.Literals(["stage", "production"])),
  phase: Schema.String,
  at: Schema.String,
  acceptedAt: Schema.String,
  failure: Schema.optionalKey(HqOperationFailure),
  /** The project named by a failed environment placement, when HQ lets this reader see it. */
  unplacedProjectId: Schema.optionalKey(Schema.String),
  continueBy: Schema.optionalKey(Schema.String),
  /** Whom HQ gave which role on the project it creates, beside what their organisation role gives. */
  access: Schema.optionalKey(
    Schema.Array(Schema.Struct({ clientUserId: Schema.String, roleCode: Schema.String })),
  ),
  /** A Put live's maker, the person whose release it makes. */
  madeBy: Schema.optionalKey(Schema.String),
  /** What an application's operation ended at for the person to decide (`release_review`). */
  needs: Schema.optionalKey(Schema.String),
  /** The requests its state lets the person reading ask for (`continue`, `end`, `again`), as HQ decides them. */
  offers: Schema.optionalKey(Schema.Array(Schema.String)),
  projects: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({ projectId: Schema.String, result: Schema.optionalKey(Schema.String) }),
    ),
  ),
  /**
   * An application's deletion's parts in the order it runs them, each by its project where it has
   * one, and how it stands: `pending`, `deleting` or `gone`. A `code` part names in `deleteRepos`
   * the repositories that go and in `deleteEnvironments` the environments without a Zerops project,
   * and says `nothingStays` when the project goes with everything. Read as strings, as `kind` and `phase` are.
   */
  steps: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        part: Schema.String,
        projectId: Schema.optionalKey(Schema.String),
        name: Schema.optionalKey(Schema.String),
        deleteRepos: Schema.optionalKey(Schema.Array(Schema.String)),
        deleteEnvironments: Schema.optionalKey(Schema.Array(Schema.String)),
        nothingStays: Schema.optionalKey(Schema.Boolean),
        state: Schema.String,
      }),
    ),
  ),
});
export type HqOperation = typeof HqOperation.Type;

/**
 * One place's newest creation (`environment`, `put_live`) as HQ's structure carries it: by the HQ
 * environment name it takes ("stage-2"), its tier, and its operation, present while it runs or
 * ended failed or with needs, gone once done. A placed creation still running also has its
 * environment's row: the two join by `name`.
 */
export interface HqPlaceOperation {
  readonly name: string;
  readonly tier: "stage" | "production";
  readonly operation: HqOperation;
}

/** A deletion HQ retains for its maker until its outcome is acknowledged. */
export const HqBirthDeletion = Schema.Struct({
  id: Schema.String,
  birthId: Schema.String,
  projectId: Schema.optionalKey(Schema.String),
  operation: HqOperation,
  outcome: Schema.optionalKey(Schema.String),
  unconfirmedSetup: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type HqBirthDeletion = typeof HqBirthDeletion.Type;

/** Where a project stands, or is moved to: an application (`null`: none) and its kind there. */
interface HqPlacementSide {
  readonly appId: string | null;
  readonly kind: RoleProjectKind;
}

/**
 * The reviewed effect an approval carries (`mate-hq spec/protocol.md` S19b), which HQ carries out
 * as its `proposal_effect` operation. It starts, stops or restarts a service, routes a domain
 * to a service's port, changes access with one client-chosen operation id per person, or
 * delivers a message to the named Mate's project through HQ's mailbox.
 */
export type HqProposalEffect =
  | {
      readonly kind: "service.restart" | "service.start" | "service.stop";
      /** The project it acts on, a Stage the Mate proposed for as well as the conversation's own. */
      readonly projectId: string;
      readonly serviceId: string;
    }
  | {
      readonly kind: "domain.add";
      readonly projectId: string;
      readonly serviceId: string;
      readonly domains: ReadonlyArray<string>;
      readonly port: number;
    }
  | { readonly kind: "access.set"; readonly changes: ReadonlyArray<HqStartedAccessChange> }
  | {
      /**
       * A value the browser writes after this start, into `writes`: HQ sees the write at Zerops,
       * restarts the services that read it in turn, and takes the approval back where none came.
       */
      readonly kind: "env.set";
      readonly projectId: string;
      readonly serviceIds: ReadonlyArray<string>;
      readonly deferred?: ReadonlyArray<string>;
      readonly writes: HqVaultRestartsStart["writes"];
      /** The variable's name, so HQ knows this write in the project's history. */
      readonly keys: ReadonlyArray<string>;
    }
  | {
      readonly kind: "mate.message";
      readonly toProjectId: string;
      readonly words: string;
    };

/**
 * An approval's start: its operation's `id` (made by the client; for `access.set` one of its
 * changes' ids), the proposal's own project (the conversation's) and the reviewed effect.
 */
/** A vault change's restarts as the tab starts them at HQ; never a value. */
export interface HqVaultRestartsStart {
  readonly id: string;
  /** The running services that read the values, restarted in this order. */
  readonly serviceIds: ReadonlyArray<string>;
  readonly deferred?: ReadonlyArray<string>;
  /** Where the values are written: services' own vaults, and Shared. */
  readonly writes: { readonly serviceIds: ReadonlyArray<string>; readonly shared: boolean };
  readonly keys: ReadonlyArray<string>;
  /** The values stood in the vault before this start: HQ waits for no write. */
  readonly written?: true;
  /** The person leaves each of `keys` empty: HQ asks for none of them again while it stands so. */
  readonly leftEmpty?: true;
  /** The Mate told `vault-restarted` at the end, and the ask it answers. */
  readonly tell?: { readonly mateProjectId: string; readonly ask: string };
}

export interface HqProposalApproval {
  readonly id: string;
  readonly projectId: string;
  readonly effect: HqProposalEffect;
}

/**
 * A project's move as HQ starts it (`POST /api/projects/{projectId}/move`, S13d): from the
 * placement the person reviewed (`from`) to `to`, into a new application named `newApp` where `to`
 * names none; `id` the operation's, made by the client.
 */
export interface HqProjectMoveStart {
  readonly id: string;
  readonly from: HqPlacementSide;
  readonly to: HqPlacementSide;
  readonly newApp?: { readonly name: string };
  readonly services?: ReadonlyArray<{ readonly hostname: string; readonly definition: string }>;
}

/**
 * A stage or a production added to an application (`POST /api/apps/:appId/environments`, S13d),
 * which HQ runs as its `environment` operation on the person's token: a new project (`create`, its
 * stage services read by HQ from the recipe repository) or an existing unattached one (`projectId`). `id`
 * is the operation's, made by the client; the same id with the same body is answered again.
 */
export interface HqEnvironmentStart {
  readonly id: string;
  readonly tier: "stage" | "production";
  /** The recipe commit a Stage's person saw: HQ refuses `group_moved` where it would use another. */
  readonly recipeHead?: string;
  readonly projectId?: string;
  readonly create?: {
    readonly name: string;
    readonly location?: string;
    readonly corePackage?: string;
    /** Whose access its maker changed by hand, as a birth's; HQ reads the rest from Zerops. */
    readonly access: { readonly changes: ReadonlyArray<AccessChange> };
  };
  /**
   * The environment's name, and a Stage's alone: the branch it builds from (`{}` for `main`) and
   * its own After merge rule (spec/structure.md S13d, `environment?:{name?,source?,afterMerge?}`).
   */ readonly environment?: {
    readonly name: string;
    readonly source?: { readonly branch?: string };
    readonly afterMerge?: HqFollowValue;
  };
}

/**
 * *Put live* (`POST /api/apps/:appId/put-live`, S13d), which HQ runs as its `put_live` operation
 * on the person's token: the application's production made from `production`, then its first
 * release of `release`, creating only the services the person `approves`. Where the release
 * creates anything else, or reads a value production's vault lacks, the operation ends with
 * `needs: "release_review"`. `id` as {@link HqEnvironmentStart}'s.
 */
export interface HqPutLiveStart {
  readonly id: string;
  readonly production: NonNullable<HqEnvironmentStart["create"]>;
  readonly release: {
    readonly tag: string;
    readonly groupHead: string;
    readonly entries: ReadonlyArray<{ readonly service: string; readonly sha: string }>;
    readonly shape?: ProductionShape;
    /** Each created service as the person set it (`ProductionServiceChoices`). */
    readonly services?: ProductionServiceChoices;
  };
  /** The services the pressed sheet named, by hostname. */
  readonly approves: ReadonlyArray<string>;
}

/** What a start on an application says while another of its operations runs there. */
const ENVIRONMENT_IN_FLIGHT = "Another setup on this application is running.";

/**
 * A birth's start (`POST /api/births`), which HQ runs as its operation: a new project in a new
 * application (`app`) or in one that stands (`appId`), or a Mate on a project that exists
 * (`projectId`; with `appId` too, the application whose `add_mate` and `attach` authorise the
 * adoption, never where the project lands).
 */
export type HqCreateBirth = {
  readonly id: string;
  readonly face: string;
  readonly intent: AskedBirthIntent;
  /** The persona its stand-up runs with; HQ keeps it only with a stand-up ask. */
  readonly standupPersona?: MatePersona;
} & (
  | {
      readonly app: { readonly name: string };
      readonly appId?: never;
      readonly projectId?: never;
      readonly owner?: never;
    }
  | {
      readonly appId: string;
      readonly app?: never;
      readonly projectId?: never;
      readonly owner?: never;
    }
  | {
      readonly projectId: string;
      readonly appId?: string;
      readonly app?: never;
      /** The person (`clientUserId`) its operation grants `OWNER` on the project, first. */
      readonly owner?: string;
    }
);

/** An organisation role and its rights, as a `role` change or an invitation sets them. */
interface HqAccessMembership {
  readonly roleCode: string;
  readonly canCreateProjects: boolean;
  readonly canViewFinances: boolean;
  readonly canEditFinances: boolean;
}

/**
 * One person's access change as its start asks it (`mate-hq spec/protocol.md` S13a), which HQ runs
 * as an operation of kind `access`: the person by Zerops user id (an invitation by its address, a
 * read-access grant by its request) and the variant's own fields. A grant's `roleCode: null`
 * takes the project's role away. A person's grants and their role say `from`, what their maker was
 * shown (a project's `null`: no grant of their own): where it no longer holds, HQ writes nothing
 * and stops the change `changed_meanwhile`.
 */
export type HqAccessChange =
  | {
      readonly kind: "projects";
      readonly userId: string;
      readonly set: ReadonlyArray<{
        readonly projectId: string;
        readonly roleCode: string | null;
        readonly from: { readonly roleCode: string | null };
      }>;
      readonly from: HqAccessMembership;
    }
  | {
      readonly kind: "app";
      readonly userId: string;
      readonly appId: string;
      readonly level: "work" | "look" | "withdraw";
    }
  | {
      readonly kind: "role";
      readonly userId: string;
      readonly membership: HqAccessMembership;
      readonly from: HqAccessMembership;
    }
  | {
      readonly kind: "remove";
      readonly userId: string;
      readonly membership: string;
      readonly status: string;
      readonly from: HqAccessMembership;
      readonly seen: ReadonlyArray<{ readonly projectId: string; readonly roleCode: string }>;
    }
  | {
      readonly kind: "resend";
      readonly userId: string;
      readonly names?: { readonly firstName: string; readonly lastName: string };
    }
  | {
      readonly kind: "invite";
      readonly email: string;
      readonly membership?: HqAccessMembership;
      readonly names?: { readonly firstName: string; readonly lastName: string };
      readonly grants?: ReadonlyArray<{ readonly projectId: string; readonly roleCode: string }>;
    }
  | { readonly kind: "readAccess"; readonly requestId: string };

/** A change of a start with the operation id this client chose for it. */
export interface HqStartedAccessChange {
  readonly id: string;
  readonly change: HqAccessChange;
}

/** HQ's answer to a start: one operation per change, by the id its start chose. */
const HqStartedAccessChanges = Schema.Struct({
  operations: Schema.Array(Schema.Struct({ id: Schema.String })),
});

/**
 * A Mate's birth intent at HQ: where it goes and with which face, bound to its Zerops project once
 * created or adopted, until its Mate links.
 */
export interface HqBirth {
  readonly says?: typeof HqOperationSays.Type;
  readonly operation: typeof HqBirthOperation.Type;
  readonly state: HqBirthState;
  readonly offers: ReadonlyArray<HqBirthOffer>;
  readonly projectId?: string | null;
  readonly importProcessId?: string;
  readonly id: string;
  /** Its face as its attach records it; empty where none was picked. */
  readonly face: string;
  /** The person who opened the birth, and the plan HQ retained for it. */
  readonly madeBy?: string;
  readonly chief?: boolean;
  readonly chiefRegistered?: boolean;
  readonly adopted?: boolean;
  /** An adopted birth's `HqBirthLeft`s as HQ sends them; one this build does not know is read past. */
  readonly left?: ReadonlyArray<string>;
  readonly intent?: Readonly<Record<string, unknown>>;
  /** HQ's last refusal of a hello of the birth's key; absent while HQ refused none. */
  readonly linkRefusal?: HqLinkRefusal;
}

/**
 * Why HQ refused the hello of a birth's Mate and when (UTC, ISO 8601).
 * Keep unknown codes as sent.
 */
export interface HqLinkRefusal {
  readonly code: string;
  readonly at: string;
}

/** HQ's answer to `POST /api/births`: the birth intent it recorded, by id, and its face. */
const HqRecordedBirth = Schema.Struct({ id: Schema.String, face: Schema.String });
type HqRecordedBirth = typeof HqRecordedBirth.Type;

export class HqError extends Error {
  /**
   * `unavailable` when HQ could not be reached or is not serving; `refused` when it answered no;
   * `uncertain` when a write was sent and its answer lost — HQ may have made it.
   */
  readonly kind: "unavailable" | "refused" | "uncertain";
  /** HQ's code (`forbidden`, `conflict`, …), or `network`. */
  readonly code: string;
  /** HQ's reason code beside it, where it named one (`tag_taken`, `change_not_open`, …). */
  readonly reason: string | undefined;
  readonly box: string | undefined;
  readonly status: number | undefined;
  readonly problems: ReadonlyArray<HqProblem> | undefined;
  /** The change the refusal waits on (`change_half_merged`). */
  readonly change: number | undefined;
  /** Which limit of OpenAI's a voice key reached (`no-credit`). */
  readonly limit: string | undefined;
  /** What a Stage would be made from now (`group_moved`). */
  readonly recipe: MovedRecipe | undefined;
  readonly taskLimits: typeof HqTaskLimitFacts.Type | undefined;
  constructor(input: {
    readonly kind: HqError["kind"];
    readonly code: string;
    readonly reason?: string | undefined;
    readonly box?: string | undefined;
    readonly status?: number | undefined;
    readonly message: string;
    readonly problems?: ReadonlyArray<HqProblem> | undefined;
    readonly change?: number | undefined;
    readonly limit?: string | undefined;
    readonly recipe?: MovedRecipe | undefined;
    readonly taskLimits?: typeof HqTaskLimitFacts.Type | undefined;
  }) {
    super(input.message);
    this.name = "HqError";
    this.kind = input.kind;
    this.code = input.code;
    this.reason = input.reason;
    this.box = input.box;
    this.status = input.status;
    this.problems = input.problems;
    this.change = input.change;
    this.limit = input.limit;
    this.recipe = input.recipe;
    this.taskLimits = input.taskLimits;
  }
}

type CommittedAnswer<A extends object> = A & Partial<HqWriteCommit>;

/**
 * A write that asked for deploys, and where HQ answered they stand (`@t3tools/shared/hqDeploys`);
 * none where its answer was lost and HQ's records were read back for it — HQ's stream brings the
 * jobs either way.
 */
export interface Asked<T> extends Partial<HqWriteCommit> {
  readonly made: T;
  readonly deploys: HqDeployAnswer | undefined;
}

/**
 * What HQ hands for a Mate's socket: the ticket, its life in seconds, the origin to open and
 * `grantSeconds`, how long a connection opened or extended with it may stay open (a positive
 * integer).
 */
export interface HqMateTicket {
  readonly ticket: string;
  readonly expiresIn: number;
  readonly origin: string;
  readonly grantSeconds: number;
  /**
   * The Zerops service the Mate's hello named (`mate-hq:spec/sign-in.md`): with the project, the
   * Mate's target, known before any Zerops read lists it.
   */
  readonly serviceId: string;
  /**
   * The environment and server version the Mate's overview on the link the ticket went down
   * names, absent before that overview; with its name (absent for none) and face, the web
   * registers the Mate without reading its descriptor first.
   */
  readonly environmentId?: string;
  readonly serverVersion?: string;
  readonly name?: string;
  readonly face?: string;
  readonly entry: import("@t3tools/shared/hqStream").HqMateAdmission;
  /** The engine protocol the same overview names; absent when it names none. */
  readonly engine?: { readonly protocol: number };
}

export interface RepoGovernanceEntry {
  readonly name: string;
  readonly url: string;
  readonly synced: boolean;
  readonly governance: HqRepoGovernance | null;
}

export type WebFailureKind = "descriptor-unreachable" | "identity-failed" | "opening-deadline";

/** An error the page met, with nothing a person wrote: HQ logs it (spec/sign-in.md, browser error). */
export interface BrowserError {
  readonly source: "uncaught" | "rejection" | "render";
  readonly name: string;
  /** Up to four `file:line:column` of the build's own files, nearest first, space-separated. */
  readonly place: string;
  /** The route's pattern (`/_chat/mate/$projectId`), never the address. */
  readonly route: string;
}

type WebFailureReport =
  | { readonly kind: WebFailureKind; readonly projectId: string }
  | (BrowserError & { readonly kind: "browser-error" });

/** An application's tasks as this build read them. */
export interface HqAppTasksRead {
  readonly tasks: ReadonlyArray<HqAppTask>;
  /** How many tasks HQ sent that this build could not read; absent when none. */
  readonly unread?: number;
}

export interface HqApi {
  readonly settlePress: (requestId: string, signal: AbortSignal) => Promise<HqPressSettlement>;
  readonly browsers: (signal?: AbortSignal) => Promise<HqBrowsers>;
  readonly confirmBrowser: (
    id: string,
    shown: Required<Pick<HqBrowser, "id" | "key" | "number" | "code">>,
  ) => Promise<void>;
  readonly endBrowser: (id: string) => Promise<void>;
  readonly thisBrowser: () => Pick<BrowserStanding, "id" | "known" | "doubted"> | null;
  readonly onBrowserChange: (listener: () => void) => () => void;
  readonly gitTargetWrite: (
    requestId: string,
    intent: HqGitTargetIntent,
    candidate?: string,
  ) => Promise<HqGitOperationReceipt>;
  readonly gitTargetReceipt: (
    requestId: string,
    intent: HqGitTargetIntent,
  ) => Promise<HqGitOperationReceipt | null>;
  /** The reader's Chief registered for, or moved to, `projectId` (`chief.ts`). */
  readonly setChief: HqChiefCalls["setChief"];
  /** Every decision HQ holds of the proposals named (`chief.ts`). */
  readonly proposalDecisions: HqChiefCalls["proposalDecisions"];
  /** One proposal's decision, then once how an approval ended (`chief.ts`). */
  readonly decideProposal: HqChiefCalls["decideProposal"];
  /** Records that the person was shown a hidden value (`chief.ts`). */
  readonly recordReveal: HqChiefCalls["recordReveal"];
  /** Records that the person changes a project's Vault (`chief.ts`). */
  readonly recordVaultChange: HqChiefCalls["recordVaultChange"];
  readonly recordAddressChange: (
    change: { readonly id: string; readonly projectId: string } & (
      | { readonly act: "address_opened" | "address_closed"; readonly serviceId: string }
      | {
          readonly act: "domain_added";
          readonly domains: ReadonlyArray<string>;
          readonly serviceId: string;
          readonly port: number;
        }
      | { readonly act: "domain_removed"; readonly domains: readonly [string] }
    ),
  ) => Promise<void>;
  /** What HQ offers the viewer on each Vault id named (`chief.ts`). */
  readonly vaultOffers: HqChiefCalls["vaultOffers"];
  readonly setAutoUpdatePolicy: (enabled: boolean) => Promise<HqAutoUpdatePolicy>;
  /**
   * `PUT /api/persona-templates/{id}`, the id the client made: the template as saved, at its new
   * revision. A write over a revision HQ no longer holds is refused (`revision_conflict`).
   */
  readonly savePersonaTemplate: (
    id: string,
    template: SavePersonaTemplate,
  ) => Promise<PersonaTemplate>;
  /** `DELETE /api/persona-templates/{id}?revision=N`: done also where HQ holds it no more. */
  readonly deletePersonaTemplate: (id: string, revision: number) => Promise<void>;
  readonly structure: (signal?: AbortSignal) => Promise<HqStructure>;
  /**
   * A ticket to open the Mate of `projectId`'s socket with (`POST /api/mates/:projectId/ticket`):
   * the connection's first frame is `{ticket}`, sent to `origin`. A Mate's connection is one per
   * tab, and every reconnect asks again. With `extend` the ticket extends an open connection
   * instead (body `{"extend":true}`), presented through the Mate's `zerops.grant.extend`.
   */
  readonly mateTicket: (
    projectId: string,
    signal?: AbortSignal,
    options?: { readonly extend: true },
  ) => Promise<HqMateTicket>;
  /**
   * One segment of HQ's scope stream (`@t3tools/shared/hqStream`): a socket opened with the
   * session, or with a ticket if that one never opens. It tells `on` once it is open, of every
   * message and of its close code. A socket HQ closed for its session (`4401`) forgets that session
   * first, so the next segment enters the door again.
   */
  readonly openScopeSocket: (on: StructureSocketHandlers, signal: AbortSignal) => Promise<HqSocket>;
  /**
   * A Mate's face, as HQ records it (`PATCH /api/mates/{projectId}`).
   */
  readonly updateMate: (projectId: string, change: { readonly face: string }) => Promise<void>;
  /** Who may ask a Mate, set by its owner only (`PUT /api/mates/{projectId}/asks`). */
  readonly setMateAsks: (projectId: string, asks: MateAsks) => Promise<void>;
  readonly answerMateServices: (
    projectId: string,
    answer: "create" | "not_now",
    asks: ReadonlyArray<string>,
  ) => Promise<void>;
  /** Deploys today's main on a held stage (`POST /api/mates/{projectId}/stage-update`). */
  readonly updateMateStage: (projectId: string) => Promise<void>;
  /** One use of the person's session to open the support console. */
  readonly operatorExchange: () => Promise<{ readonly exchange: string }>;
  readonly webFailure: (report: WebFailureReport) => Promise<void>;
  /** Answers the removed project’s Git question (`POST /api/apps/{id}/kept-git`). */
  readonly answerKeptGit: (
    appId: string,
    answer: KeptGitAnswer["answer"],
    /** `askedAt` of the question shown: one asked anew since is not answered. */
    seen: string,
    /** All the question said `delete` takes. */
    deletes: KeptGitNamed,
  ) => Promise<void>;
  readonly createBirth: (
    birth: HqCreateBirth,
  ) => Promise<HqRecordedBirth & { readonly appId: string }>;
  /**
   * Gives an operation waiting for its maker the current access token (`POST
   * /api/operations/{id}/continue`); HQ queues its job again from the phase it recorded.
   */
  readonly continueOperation: (id: string) => Promise<void>;
  /**
   * Ends an application's operation that waits for a maker who cannot continue it (`POST
   * /api/operations/{id}/end`), an organisation Owner's or Admin's: HQ frees the application and
   * deletes nothing, so a project the operation made stays.
   */
  readonly endOperation: (id: string) => Promise<void>;
  /**
   * Starts a Mate's deletion with the person's access token (`POST
   * /api/projects/{projectId}/deletion`): HQ deletes its project and releases its records; `id` is
   * the operation's, made by the client, and the same id with the same body is answered again.
   * `keptGit: "keep"` answers HQ's question whether to keep its application's Git. `elsewhere`
   * drops the records alone of a Mate whose project another organization has; HQ refuses it
   * (`held_changed`) where that no longer holds. `review` starts it as the person reviewed it on
   * its project's page (`deletionPlan`).
   */
  readonly startMateDeletion: (
    projectId: string,
    start:
      | { readonly id: string; readonly keptGit?: "keep"; readonly elsewhere?: true }
      | { readonly review: HqDeletionReview },
  ) => Promise<Partial<HqWriteCommit> | void>;
  /**
   * Starts a failed Mate's restart with the person's access token (`POST
   * /api/projects/{projectId}/restart`, S13d): HQ stops its container, waits for the stop to end
   * and starts it, as its `mate_restart` operation. `id` as `startMateDeletion`'s.
   */
  readonly startMateRestart: (projectId: string, start: { readonly id: string }) => Promise<void>;
  /**
   * Starts a vault change's restarts with the person's access token (`POST
   * /api/projects/{projectId}/restarts`), before the tab writes its values: HQ restarts
   * `serviceIds` one at a time once the values are written (`markRestartsWritten`, else its own
   * read of Zerops), as its `service_restarts` operation, and tells `tell`'s Mate at the end.
   */
  readonly startVaultRestarts: (projectId: string, start: HqVaultRestartsStart) => Promise<void>;
  /**
   * The maker's mark that the values are written: HQ's restarts go on at once. The restarts as
   * they stand, with their `failure` where HQ ended them before it (`not_written`); `undefined`
   * where this version of Mate cannot read them, for the mark stands all the same.
   */
  readonly markRestartsWritten: (projectId: string, id: string) => Promise<HqOperation | undefined>;
  /**
   * The maker's mark that Zerops refused the values (`POST …/restarts/{id}/unwritten`): HQ ends
   * the restarts `not_written` at once and tells the Mate so. The first mark holds.
   */
  readonly markRestartsUnwritten: (projectId: string, id: string) => Promise<void>;
  /** HQ starts or stops the services of a Mate's project on the carried access token (S13d). */
  readonly startMatePower: (
    projectId: string,
    verb: "stop" | "start",
    start: { readonly id: string },
  ) => Promise<void>;
  /** HQ renames the project and records the Mate's name once Zerops confirms it (S13d). */
  readonly startMateRename: (
    projectId: string,
    start: { readonly id: string; readonly name: string },
  ) => Promise<void>;
  /**
   * Starts a production's removal with the person's access token (`POST
   * /api/apps/{appId}/productions/{projectId}/removal`): HQ retires its deploy token and lets go of
   * it, deleting its project too where `deleteProject` (the fate the person reviewed); `id` as
   * `startMateDeletion`'s.
   */
  readonly startProductionRemoval: (
    appId: string,
    projectId: string,
    start: { readonly id: string; readonly deleteProject: boolean },
  ) => Promise<void>;
  /**
   * Starts a Zerops Stage's removal with the person's access token (`POST
   * /api/apps/{appId}/environments/{name}/removal`, S17c): HQ deletes its project with its
   * services and data where `deleteProject` (HQ created it), else lets it go untouched, then forgets
   * the Stage; `environmentId` is the Stage's HQ row the person reviewed. `id` as
   * `startMateDeletion`'s.
   */
  readonly startStageRemoval: (
    appId: string,
    name: string,
    start: {
      readonly id: string;
      readonly deleteProject: boolean;
      readonly environmentId: string;
    },
  ) => Promise<void>;
  /**
   * What an application's deletion would do now with the person's `choices`, and the basis its
   * start names (`POST /api/apps/{appId}/deletion/plan`). It writes nothing. A choice that is not
   * open any more is `400 invalid`.
   */
  readonly deletionPlan: (
    appId: string,
    choices: ReadonlyArray<HqDeletionChoice>,
    signal?: AbortSignal,
  ) => Promise<HqDeletionPlan>;
  /**
   * Starts an application's deletion with the person's access token (`POST
   * /api/apps/{appId}/deletion`) as they reviewed it: HQ takes the parts of that plan and refuses
   * where it would differ now (`held_changed`). `review.id` as `startMateDeletion`'s.
   */
  readonly startAppDeletion: (
    appId: string,
    start: { readonly review: HqDeletionReview },
  ) => Promise<Partial<HqWriteCommit> | void>;
  /** Starts a stage's or a production's addition to the application (`HqEnvironmentStart`). */
  readonly startEnvironment: (appId: string, start: HqEnvironmentStart) => Promise<void>;
  /**
   * Starts setting up or renewing an attached environment's deploy key (`POST
   * /api/apps/:appId/environments/:name/deploy-key`, S13d), which HQ runs as its `deploy_key`
   * operation on the person's token; `id` as {@link HqEnvironmentStart}'s.
   */
  readonly startDeployKey: (
    appId: string,
    name: string,
    start: { readonly id: string },
  ) => Promise<void>;
  /** Starts the application's *Put live* (`HqPutLiveStart`). */
  readonly startPutLive: (appId: string, start: HqPutLiveStart) => Promise<void>;
  /**
   * Starts a project's move with the person's access token (`POST
   * /api/projects/{projectId}/move`): HQ places it (in a new application where `newApp` names one)
   * in the start's write, then renames it in Zerops after its application; it refuses a placement
   * that differs from `from` (`held_changed`). `id` as `startMateDeletion`'s.
   */
  readonly startProjectMove: (projectId: string, start: HqProjectMoveStart) => Promise<void>;
  /**
   * Starts an application's rename with the person's access token (`POST
   * /api/apps/{appId}/rename`): HQ renames it in the start's write, then each of its projects in
   * Zerops after it. `id` as `startMateDeletion`'s.
   */
  readonly startAppRename: (
    appId: string,
    start: { readonly id: string; readonly name: string },
  ) => Promise<void>;
  /**
   * Starts access changes, one operation per person, on the current access token (`POST
   * /api/access-changes`); the same ids with the same changes answer the operations again.
   */
  /**
   * Approves a proposal whose effect HQ carries out (`POST /api/proposals/{id}/approval`, S19b):
   * HQ writes the decision and starts its operation in one write, and records how it ended itself.
   * A Zerops effect carries the person's access token; a message carries none. HQ holding another
   * decision is its `409 conflict/decided`.
   */
  readonly approveProposal: (proposalId: string, approval: HqProposalApproval) => Promise<void>;
  readonly startAccessChanges: (
    changes: ReadonlyArray<HqStartedAccessChange>,
  ) => Promise<{ readonly operations: ReadonlyArray<{ readonly id: string }> }>;
  /**
   * Deletes the maker's access change that failed or waits for their token (`DELETE
   * /api/access-changes/{id}`); one still running is refused (`operation_running`).
   */
  readonly deleteAccessChange: (id: string) => Promise<void>;
  /** Starts a birth deletion on the person's token; its outcome is in navigation. */
  readonly deleteBirth: (birthId: string, start: { readonly id: string }) => Promise<void>;
  /** Acknowledges the maker's ended birth-deletion outcome. */
  readonly acknowledgeBirthDeletion: (id: string) => Promise<void>;
  /**
   * Starts a Mate's hand-over to `ownerUserId` with the person's access token (`POST
   * /api/mates/:projectId/hand-over`): HQ records its new owner and replaces its key, as its
   * `mate_handover` operation. `id` as `startMateDeletion`'s.
   */
  readonly handOver: (
    projectId: string,
    start: { readonly id: string; readonly ownerUserId: string },
  ) => Promise<void>;
  /**
   * "Run again": the environment's newest deploy of `service`, at `sha`, ended, asked again as the
   * person (`POST /api/apps/:appId/environments/:name/redeploy`): where HQ's submission of it
   * stands.
   */
  readonly redeploy: (
    appId: string,
    environment: string,
    deploy: { readonly requestId?: string; readonly service: string; readonly sha: string },
  ) => Promise<HqDeployAnswer>;
  /**
   * "Add <service>": a service the environment's tier declares, imported into its project and
   * deployed, as the person (`POST /api/apps/:appId/environments/:name/services`).
   */
  readonly addService: (
    appId: string,
    environment: string,
    added: { readonly requestId?: string; readonly service: string },
  ) => Promise<HqDeployAnswer>;
  /**
   * Points the application's automated Mates at a GitHub repository's issues carrying a label
   * (`PUT /api/apps/:appId/intake`): the webhook HQ made, or the URL and secret to paste, the
   * secret shown this once.
   */
  readonly setIntake: (appId: string, request: HqIntakeRequest) => Promise<HqIntakeView>;
  /**
   * Stops the application's automated Mates taking tasks from the repository `seen`
   * (`DELETE /api/apps/:appId/intake`).
   */
  readonly stopIntake: (appId: string, seen: string) => Promise<void>;
  /** The organization's API keys, by provider, as set or not, never their values. */
  readonly aiKeys: () => Promise<ReadonlyArray<HqAiKeyView>>;
  /** The organization's tier tags (`GET /api/org/tier-tags`). */
  readonly tierTags: (signal?: AbortSignal) => Promise<HqTierTags>;
  /** Keeps them, for an Owner or Admin (`PUT /api/org/tier-tags`): HQ answers them as kept. */
  readonly setTierTags: (request: HqTierTagsRequest) => Promise<HqTierTags>;
  /** A level's follow settings (`GET /api/follow`, `/api/apps/:id/follow`, `/api/mates/:id/follow`). */
  readonly follow: (level: HqFollowLevel, signal?: AbortSignal) => Promise<HqFollow>;
  /** Writes one of them at the level: HQ answers the level's read after the write. */
  readonly setFollow: (level: HqFollowLevel, request: HqFollowRequest) => Promise<HqFollow>;
  /**
   * A Stage's own After merge rule (`PUT /api/apps/:appId/environments/:name/follow`, by its name),
   * `null` for as its application's: HQ answers the Stage's rule after the write.
   */
  readonly setStageRule: (
    appId: string,
    name: string,
    value: HqFollowValue | null,
  ) => Promise<HqStageFollow>;
  /** What a Stage builds from (`PUT …/environments/:name/source`), `null` for `main`. */
  readonly setStageSource: (appId: string, name: string, branch: string | null) => Promise<HqStage>;
  /**
   * A Stage built from its source's head now (`POST …/environments/:name/stage-update`): the rollout
   * HQ handed over, `undefined` where this version cannot read it.
   */
  readonly updateStage: (appId: string, name: string) => Promise<HqDeployAnswer | undefined>;
  /** A page of what people did in the organization, or of everything, newest first, before the entry `before` names (`GET /api/activity`). */
  readonly activity: (
    show: "people" | "everything",
    before: string | null,
  ) => Promise<HqActivityPage>;
  readonly mateEntries: (
    projectId: string,
    before: string | null,
    signal?: AbortSignal,
  ) => Promise<HqMateEntriesPage>;
  /** Keeps the organization's key for a provider, sealed (`PUT /api/org/ai-keys/:provider`). */
  readonly setAiKey: (provider: string, request: HqAiKeyRequest) => Promise<HqAiKeyView>;
  /** Forgets the organization's key set at `seen` for a provider (`DELETE /api/org/ai-keys/:provider`). */
  readonly removeAiKey: (provider: string, seen: string) => Promise<void>;
  /**
   * The integration tokens a member minted that keep Zerops refusing their removal, as HQ picks
   * them for an Owner or Admin (`POST /api/members/:userId/take-over`). HQ reads them with the
   * person's current access token.
   */
  readonly takeOverList: (userId: string) => Promise<HqTakeOverList>;
  /**
   * Takes one of them over with the person's access token (`POST
   * /api/members/:userId/take-over/:tokenId`): `null` once HQ deleted one it no longer uses, else
   * the operation `id` HQ started to replace it; a Mate's key goes to `ownerUserId` when given.
   */
  readonly takeOver: (
    userId: string,
    tokenId: string,
    start: { readonly id: string; readonly ownerUserId?: string },
  ) => Promise<HqTakeOverStarted | null>;
  /**
   * Takes a chat account link HQ said to the person's Slack or Discord account: that account is
   * theirs in the organization from now on (`POST /api/chat-links`).
   */
  readonly takeChatLink: (code: string) => Promise<HqChatLink>;
  /**
   * Claims a Mate whose state names no owner for the person (`POST /api/mates/:projectId/owner`,
   * no body): HQ reads their role at Zerops and records them the owner only while the Mate has
   * none. `409 conflict` `mate_owned` while another person owns it; its owner asking again is
   * answered again, and nothing changes.
   */
  readonly claimMate: (projectId: string) => Promise<{ readonly ownerUserId: string }>;
  /** Whether the organization's Slack app is connected, and to which workspace (`GET /api/org/slack`). */
  readonly slack: () => Promise<HqSlackView>;
  /** The manifest the organization's Slack app is made from (`GET /api/org/slack/manifest`). */
  readonly slackManifest: () => Promise<unknown>;
  /**
   * Connects the organization's Slack app by its bot token and signing secret, both sealed; once
   * connected, either alone replaces the one HQ holds.
   */
  readonly connectSlack: (request: HqSlackConnectRequest) => Promise<HqSlackView>;
  /** The channels the organization's Slack bot is in (`GET /api/org/slack/channels`). */
  readonly slackChannels: () => Promise<HqSlackChannels>;
  /** Disconnects the connection made at `seen`; a newer one stays. */
  readonly disconnectSlack: (seen: string) => Promise<void>;
  /** The organization's Discord application, its interactions URL and allowlist (`GET /api/org/discord`). */
  readonly discord: () => Promise<HqDiscordView>;
  /** Connects the organization's Discord application; its bot token is sealed. */
  readonly connectDiscord: (request: HqDiscordConnectRequest) => Promise<HqDiscordView>;
  /** The same of Discord's. */
  readonly disconnectDiscord: (seen: string) => Promise<void>;
  /** The channel an application takes tasks from on Slack (`GET /api/apps/:appId/slack`), `null` for none. */
  readonly appSlackChannel: (appId: string) => Promise<HqChannelView | null>;
  readonly setAppSlackChannel: (appId: string, request: HqChannelRequest) => Promise<HqChannelView>;
  /**
   * The channel an application takes tasks from on Discord, with which of its tasks wait for
   * approval (`GET /api/apps/:appId/discord`), `null` for none.
   */
  readonly appDiscordChannel: (appId: string) => Promise<HqDiscordChannelView | null>;
  readonly setAppDiscordChannel: (
    appId: string,
    request: HqDiscordChannelRequest,
  ) => Promise<HqDiscordChannelView>;
  /** Stops the application taking tasks from the channel `seen`; one chosen since stays. */
  readonly stopAppChannel: (
    appId: string,
    source: "slack" | "discord",
    seen: string,
  ) => Promise<void>;
  /** An application's signed webhooks, never their secrets (`GET /api/apps/:appId/webhooks`). */
  readonly webhooks: (appId: string) => Promise<ReadonlyArray<HqWebhookView>>;
  /** Makes a signed webhook: its answer carries the secret, this once. */
  readonly makeWebhook: (appId: string, request: HqWebhookRequest) => Promise<HqWebhookView>;
  readonly deleteWebhook: (appId: string, webhookId: string) => Promise<void>;
  /** An application's live public links, newest first (`GET /api/apps/:appId/artifacts`). */
  readonly artifacts: (appId: string, signal?: AbortSignal) => Promise<ReadonlyArray<HqArtifact>>;
  /** Publishes files at a new public link (`POST /api/apps/:appId/artifacts`): the link made. */
  readonly publishArtifact: (appId: string, upload: HqArtifactUpload) => Promise<HqArtifact>;
  /**
   * Puts `upload`'s files at a link in place of all it holds, or with none makes it last 90 days
   * from now (`PUT /api/apps/:appId/artifacts/:id`): the link as it stands.
   */
  readonly updateArtifact: (
    appId: string,
    artifactId: string,
    upload: HqArtifactUpload,
  ) => Promise<HqArtifact>;
  /** Turns a link off (`DELETE /api/apps/:appId/artifacts/:id`): it no longer opens. */
  readonly withdrawArtifact: (appId: string, artifactId: string) => Promise<void>;
  /** An application's schedules (`GET /api/apps/:appId/schedules`). */
  readonly schedules: (appId: string) => Promise<ReadonlyArray<HqScheduleView>>;
  readonly makeSchedule: (appId: string, request: HqScheduleRequest) => Promise<HqScheduleView>;
  readonly adoptSchedule: (
    appId: string,
    scheduleId: string,
    basis: "1",
  ) => Promise<HqScheduleView>;
  readonly deleteSchedule: (appId: string, scheduleId: string) => Promise<void>;
  /**
   * An application's tasks: queued, at work, and the latest that ended
   * (`GET /api/apps/:appId/tasks`).
   */
  readonly appTasks: (appId: string, signal?: AbortSignal) => Promise<HqAppTasksRead>;
  /**
   * One of its tasks by its id, as the Board reads it, the `review` and `approval` states included
   * (`GET /api/apps/:appId/tasks/:taskId?with=review&with=approval`); `null` where HQ answers that the application holds
   * no such task (`not_found/task_not_found`).
   */
  readonly appTask: (
    appId: string,
    taskId: string,
    signal?: AbortSignal,
  ) => Promise<HqAppTask | null>;
  /** Stops one of them (`POST /api/apps/:appId/tasks/:taskId/stop`). */
  readonly stopAppTask: (appId: string, taskId: string) => Promise<void>;
  /** A person's Put on board from a conversation (`POST /api/apps/:appId/tasks`): the task queued. */
  readonly putAppTask: (appId: string, request: HqPutTaskRequest) => Promise<HqAppTask>;
  /**
   * A picture for a brief the person is about to put (`POST /api/apps/:appId/tasks/attachments`,
   * its bytes with their type): where HQ keeps it, for the brief to name (`taskPictureMarkdown`).
   */
  readonly putTaskPicture: (appId: string, picture: Blob) => Promise<TaskPicture>;
  /**
   * A person's plan from a conversation, all or nothing (`POST /api/apps/:appId/tasks/plan`): its
   * tasks as HQ put them, in the plan's order.
   */
  readonly planAppTasks: (
    appId: string,
    request: HqPlanTasksRequest,
  ) => Promise<ReadonlyArray<HqAppTask>>;
  /** One of a held task's needs dropped (`POST …/tasks/:taskId/needs/:neededId/drop`). */
  readonly dropAppTaskNeed: (appId: string, taskId: string, neededId: string) => Promise<HqAppTask>;
  /** A person's put's title or brief changed while no Mate works on it (`PATCH …/tasks/:taskId`). */
  readonly editAppTask: (
    appId: string,
    taskId: string,
    request: HqEditTaskRequest,
  ) => Promise<HqAppTask>;
  /** A queued task taken for one of the person's own Mates (`POST …/tasks/:taskId/take`). */
  readonly takeAppTask: (
    appId: string,
    taskId: string,
    request: HqTakeTaskRequest,
  ) => Promise<HqAppTask>;
  /** A taken task given back to the queue (`POST …/tasks/:taskId/release`). */
  readonly releaseAppTask: (appId: string, taskId: string) => Promise<HqAppTask>;
  /** A taken task marked done by its taker (`POST …/tasks/:taskId/done`). */
  readonly doneAppTask: (appId: string, taskId: string) => Promise<HqAppTask>;
  /**
   * A task held for approval accepted by an Owner or Admin (`POST …/tasks/:taskId/approve`):
   * queued, or refused `ask_changed` where its words are no longer those `wordsMark` marks.
   */
  readonly approveAppTask: (
    appId: string,
    taskId: string,
    wordsMark?: string,
  ) => Promise<HqAppTask>;
  /** A task held for approval dismissed by an Owner or Admin (`POST …/tasks/:taskId/dismiss`): stopped. */
  readonly dismissAppTask: (appId: string, taskId: string) => Promise<HqAppTask>;
  /**
   * A failed standalone task's Mate asked by its putter to try it again (`POST
   * …/tasks/:taskId/retry`): HQ keeps the retry and answers with nothing more.
   */
  readonly retryAppTask: (appId: string, taskId: string) => Promise<void>;
  /** Sends the putter's task message to the automated Mate holding it (`POST …/messages`). */
  readonly messageAppTask: (
    appId: string,
    taskId: string,
    request: HqTaskMessageRequest,
  ) => Promise<void>;
  /** HQ's push key and the devices it rings for the person (`GET /api/me/bell`). */
  readonly bell: () => Promise<HqBellView>;
  /** Has HQ ring this device, seen now; its id (`PUT /api/me/bell/devices`). */
  readonly keepBellDevice: (request: HqBellDeviceRequest) => Promise<string>;
  readonly forgetBellDevice: (id: string) => Promise<void>;
  /** The organization's Mates that are the person's own or ring them (`GET /api/me/bell/mates`). */
  readonly bellMates: () => Promise<ReadonlyArray<HqBellMate>>;
  /** Whether the Mate rings the person, on every device of theirs (`PUT /api/me/bell/mates/:id`). */
  readonly setBellMate: (projectId: string, rings: boolean) => Promise<void>;
  /**
   * Keeps a media key once its provider took it: the person's own (`PUT /api/media/keys/:provider`)
   * or the organization's, for its Owners and Admins (`/api/org/media-keys/:provider`).
   */
  readonly keepMediaKey: (
    whose: MediaKeyWhose,
    provider: MediaProvider,
    request: HqMediaKeyRequest,
  ) => Promise<void>;
  /** What a key pays for and may spend; only who gave it widens what it pays for. */
  readonly changeMediaKey: (
    whose: MediaKeyWhose,
    provider: MediaProvider,
    change: HqMediaKeyChange,
  ) => Promise<void>;
  /** Removes the key set at `setAt`, as `keys` says it; a newer one stays. */
  readonly removeMediaKey: (
    whose: MediaKeyWhose,
    provider: MediaProvider,
    setAt: string,
  ) => Promise<void>;
  /** Asks the provider again about the key that would pay for `use` (free). */
  readonly checkMediaKey: (
    whose: MediaKeyWhose,
    use: "calls" | "pictures" | "videos",
    provider: MediaProvider,
  ) => Promise<void>;
  readonly setVoiceLanguage: (language: VoiceLanguage) => Promise<void>;
  /** Asks the Owners and Admins for a key for `use`, or takes the ask back (`/api/media/ask`). */
  readonly askForMedia: (use: "calls" | "pictures", asks: boolean) => Promise<void>;
  /** Answers everybody who asks for a key (`POST /api/org/media-asks/not-now`). */
  readonly mediaNotNow: () => Promise<void>;
  /** Opens a call with the person's Mate; asked once, for each opening costs (`POST /api/voice/calls`). */
  readonly openVoiceCall: (request: HqVoiceCallRequest) => Promise<HqVoiceCallOpened>;
  /** The call's figures so far; with a trace it is over (`POST /api/voice/calls/:id/report`). */
  readonly reportVoiceCall: (id: string, report: HqVoiceCallReport) => Promise<void>;
  /** The pictures and videos of a UTC month, `YYYY-MM` (`GET /api/made/usage`). */
  readonly madeUsage: (month: string) => Promise<HqMadeUsage>;
  /** The calls of a UTC month, `YYYY-MM` (`GET /api/voice/usage`). */
  readonly voiceUsage: (month: string) => Promise<HqVoiceUsage>;
  /** What an app asks of the person, as its approval page shows it (`POST /api/assistants/requests`). */
  readonly assistantRequest: (request: string) => Promise<HqAssistantRequest>;
  /** The person lets the app in; the answer says where the page goes next (`POST /api/assistants`). */
  readonly connectAssistant: (request: string, mayAsk: boolean) => Promise<HqAssistantConnected>;
  /** The person removes an app they connected; one that ended already answers the same. */
  readonly removeAssistant: (id: string) => Promise<void>;
  /** Whether members may connect apps, for its Owners and Admins (`PUT /api/org/assistants`). */
  readonly setAssistantsAllowed: (allowed: boolean) => Promise<void>;
  /**
   * Whether this organization stays quiet while the person is in another, on every device of theirs
   * (`PUT /api/me/muted`).
   */
  readonly muteOrganization: (muted: boolean) => Promise<void>;
  /** The organization's limits on each task (`GET /api/org/task-limits`). */
  readonly taskLimits: () => Promise<HqTaskLimitsRead>;
  readonly setTaskLimits: (limits: HqTaskLimitsRequest) => Promise<HqTaskLimitsView>;
  /** The organization's GitHub apps, never their keys (`GET /api/org/github`). */
  /** `signal`: the reader left; the read stays bounded by {@link CALL_TIMEOUT_MS} either way. */
  readonly github: (signal?: AbortSignal) => Promise<HqGithubView>;
  /**
   * Whether each of the organization's apps reaches the repository `owner/name` now, as GitHub
   * answers each (`GET /api/org/github/reach`): one bounded read, nothing kept.
   */
  readonly githubReach: (repository: string, signal?: AbortSignal) => Promise<HqGithubReachView>;
  /**
   * The manifest GitHub makes another of the organization's apps from (`POST
   * /api/org/github/manifest`): the browser posts it to `postUrl` as a form, and GitHub's page
   * takes over. It never replaces an app the organization holds.
   */
  readonly githubManifest: (request: HqGithubManifestRequest) => Promise<HqGithubManifestView>;
  /**
   * HQ forgets one of the organization's GitHub apps and its installations (`DELETE
   * /api/org/github/apps/:appId`); it stays on GitHub.
   */
  readonly githubForget: (githubAppId: number) => Promise<void>;
  /**
   * GitHub's page installing one of the organization's apps on another account or more
   * repositories, with a one-time state, so what is installed from it comes back accepted and
   * added by the caller (`POST /api/org/github/apps/:appId/install`).
   */
  readonly githubInstall: (
    githubAppId: number,
    request: HqGithubInstallRequest,
  ) => Promise<HqGithubInstallView>;
  /** HQ acts on a waiting installation's repositories (`POST …/installations/:id/accept`). */
  readonly githubAcceptInstallation: (installationId: string) => Promise<void>;
  /** GitHub suspends an installation of the app (`POST …/installations/:id/suspend`). */
  readonly githubSuspendInstallation: (installationId: string) => Promise<void>;
  /** GitHub resumes an installation the app suspended (`POST …/installations/:id/resume`). */
  readonly githubResumeInstallation: (installationId: string) => Promise<void>;
  /**
   * A repository mirrored to one an organization's GitHub app is installed on, or to an empty
   * private one HQ creates there first, with no token: HQ's operation, carried to its end without
   * this tab (`POST /api/apps/:appId/repos/:repo/connects`).
   */
  readonly startConnect: (
    appId: string,
    repo: string,
    request: StartConnectRequest,
  ) => Promise<void>;
  /**
   * One GitHub repository's code kept in HQ in each named repository, which follows it from then
   * on, with no token: HQ's operation, carried to its end without this tab
   * (`POST /api/apps/:appId/follows`).
   */
  readonly startFollows: (appId: string, request: StartFollowsRequest) => Promise<void>;
  /** Its Mates no longer fetch the GitHub repository `seen` (`DELETE …/upstream`). */
  readonly unfollowRepoUpstream: (appId: string, repo: string, seen: string) => Promise<void>;
  /**
   * HQ asks GitHub again now for a repository mirrored through the app (`POST …/remote/check`,
   * 202), after a person fixed what GitHub refused: it drops the refused pushes of change branches
   * and queues the repository's follow, which pushes a refused `main` again too.
   */
  readonly checkRepoRemote: (appId: string, repo: string, basis?: string) => Promise<void>;
  /** The repository made at `seen` and its code are deleted from Mate (`DELETE /api/apps/:appId/repos/:repo`). */
  readonly deleteRepo: (appId: string, repo: string, seen: string) => Promise<void>;
  /**
   * A repository's Git storage cap set, in whole GiB (`PUT /api/apps/:appId/repos/:repo/storage`):
   * HQ's answer is its storage as it stands after.
   */
  readonly setRepoCap: (appId: string, repo: string, capGiB: number) => Promise<HqRepoStorage>;
  /**
   * Who merges the application's changes (`PUT /api/apps/:appId/mergers`): the organization's Owner
   * and Admins and these people, or — `null` — whoever may push. HQ's answer is the limit as it
   * stands after; `null` where there is none.
   */
  readonly setMergers: (
    appId: string,
    people: ReadonlyArray<string> | null,
  ) => Promise<HqMergers | null>;
  readonly setNewWorkStart: (appId: string, value: HqNewWorkStartValue) => Promise<HqNewWorkStart>;
  /** Whether a person's Drop also deletes the change's GitHub branch (`PUT /api/apps/:appId/drop-deletes-branch`). */
  readonly setDropDeletesBranch: (appId: string, value: boolean) => Promise<HqDropDeletesBranch>;
  /**
   * Says the application's production is deployed outside Mate
   * (`PUT /api/apps/:appId/outside-production`), at `address` or at none given; `null` lifts it.
   * HQ's answer is the outside production's environment target after; `null` where none stands.
   */
  readonly setOutsideProduction: (
    appId: string,
    outside: { readonly address: string | null } | null,
  ) => Promise<HqOutsideTarget | null>;
  /** The person's active Git password metadata; passwords are returned only on issue. */
  /** Reads metadata only; provisioning records authority separately. */
  readonly observeCredential: (
    projectId: string,
    signal?: AbortSignal,
  ) => Promise<ObserveCredential>;
  readonly appRepoGovernance: (
    appId: string,
    signal?: AbortSignal,
  ) => Promise<ReadonlyArray<RepoGovernanceEntry>>;
  readonly accessOffers: (projectId: string, signal?: AbortSignal) => Promise<HqAccessOffers>;
  /** Whether the person may delete a service HQ stopped (mate-hq S16b), asked right before the deletion. */
  readonly serviceDeletion: (projectId: string, serviceId: string) => Promise<HqServiceDeletion>;
  /** Who would reach a new project of the app, read from Zerops on the person's own token. */
  readonly newProjectAccess: (
    appId: string,
    kind: HqNewProjectKind,
    signal?: AbortSignal,
  ) => Promise<HqNewProjectAccess["access"]>;
  readonly gitStageAccess: (
    appId: string,
    stageId: string,
    signal?: AbortSignal,
  ) => Promise<HqGitStageAccess>;
  /** The open requests the reader sees and the answers to their own. */
  readonly readAccessRequests: (signal?: AbortSignal) => Promise<ReadAccessRequests>;
  /** Asks for read access to an environment; asking again answers the request still open. */
  readonly askReadAccess: (projectId: string) => Promise<ReadAccessRequest>;
  /** An Admin or Owner closes an open request; HQ writes nothing at Zerops. */
  readonly closeReadAccess: (id: string, outcome: ReadAccessOutcome) => Promise<void>;
  /** Asks whoever may release to put these merged changes live; asking again adds to the request. */
  readonly askRelease: (
    appId: string,
    changes: ReadonlyArray<number>,
    people: ReadonlyArray<string>,
  ) => Promise<void>;
  /** Takes back the reader's own request made at `at`; a newer one stands. */
  readonly takeBackReleaseAsk: (appId: string, at: string) => Promise<void>;
  /** Says not now to the requests shown, each by who asked and when; a newer one stays open. */
  readonly declineReleaseAsks: (
    appId: string,
    requests: ReadonlyArray<{ readonly by: string; readonly at: string }>,
  ) => Promise<void>;
  /**
   * Binds the verified person establishing the native ZCP key; no hash reconnects an existing Mate.
   * HQ answers the observe metadata as it stands after it (mate-hq spec/protocol.md §S16c).
   */
  readonly establishZcpAuthorization: (
    projectId: string,
    context: { readonly keyHash?: string },
  ) => Promise<ObserveCredential>;
  readonly gitCredentials: (appId: string) => Promise<ReadonlyArray<GitCredentialRecord>>;
  readonly issueGitCredential: (appId: string) => Promise<GitCredential>;
  readonly revokeGitCredential: (appId: string, id: string) => Promise<void>;
  /** One of the Git browser's reads (`zerops/gitBrowse/reads.ts`), after the person's read rule. */
  readonly gitBrowse: <R extends GitBrowseRead>(
    read: R,
    appId: string,
    repo: string,
    params: GitBrowseParams<R>,
    signal?: AbortSignal,
  ) => Promise<GitBrowseValue<R>>;
  /**
   * The bytes of a read that answers bytes (`raw`, `archive`), held as an image, plain text or
   * an octet stream whatever HQ sends, so opening them runs nothing. Past the read's `limit` the
   * read stops, refused `too_large`.
   */
  readonly gitBrowseBytes: <R extends GitBrowseBytesRead>(
    read: R,
    appId: string,
    repo: string,
    params: GitBrowseParams<R>,
    signal?: AbortSignal,
  ) => Promise<Blob>;
  /** Reads database metadata without opening Git. */
  readonly changeMetadata: (
    link: ChangeLink,
    signal?: AbortSignal,
    snapshot?: ChangeMetadataQuery,
  ) => Promise<ChangeMetadataResponse>;
  /** Reads explicitly requested commit history without file patches. */
  readonly changeCommits: (
    link: ChangeLink,
    signal?: AbortSignal,
    snapshot?: ChangeDetailQuery,
  ) => Promise<ChangeCommitsResponse>;
  readonly acceptRevision: (
    link: ChangeLink,
    request: ChangePressRequest<AcceptChangePin>,
  ) => Promise<CommittedAnswer<AcceptChangeReceipt>>;
  readonly stopAutomaticMerge: (
    link: ChangeLink,
    request: ChangePressRequest<ChangeVersionPin>,
  ) => Promise<Partial<HqWriteCommit> | void>;
  readonly resumeDraftRule: (
    link: ChangeLink,
    request: ChangePressRequest,
  ) => Promise<Partial<HqWriteCommit> | void>;
  readonly stopPreviewBuild: (
    link: ChangeLink,
    request: ChangePressRequest<StopBuildPin>,
  ) => Promise<CommittedAnswer<StopBuildReceipt>>;
  readonly rebuildVersion: (
    link: ChangeLink,
    request: ChangePressRequest<RebuildChangePin>,
  ) => Promise<CommittedAnswer<RebuildChangeReceipt>>;
  /**
   * Wakes what a change's `open` is, its asleep previews or its Draft's asleep dev copies
   * (`POST …/changes/:n/wake`), allowed to every reader of the change. HQ answers `202` once it
   * delivered the wake to the change's Mate. Whether they woke is the Mate's runs value to say
   * (`waking`, then `running`), never this answer.
   */
  readonly wakePreviews: (link: ChangeLink) => Promise<void>;
  readonly mergeReviewedChange: (
    link: ChangeLink,
    request: ChangePressRequest<MergeChangePin>,
  ) => Promise<CommittedAnswer<MergeVersionReceipt> | Asked<HqChange>>;
  readonly askVersionMerge: (
    link: ChangeLink,
    request: ChangePressRequest<MergeRecipientsPin>,
  ) => Promise<CommittedAnswer<MergeAsksReceipt>>;
  readonly takeBackVersionMergeAsk: (
    link: ChangeLink,
    request: ChangePressRequest<MergeChangePin>,
  ) => Promise<CommittedAnswer<MergeAsksReceipt>>;
  /** Not now, to the ask to merge made at `askedAt` of the person pressing. */
  readonly declineVersionMergeAsk: (
    link: ChangeLink,
    request: ChangePressRequest<MergeAskPin>,
  ) => Promise<CommittedAnswer<MergeAsksReceipt>>;
  /** Returns a ready Draft to its Mate with the person's note (`POST C/send-back`). */
  readonly sendBack: (
    link: ChangeLink,
    request: ChangePressRequest<SendBackNote>,
  ) => Promise<CommittedAnswer<SendBackReceipt>>;
  readonly closeReviewedChange: (
    link: ChangeLink,
    request: ChangePressRequest<CloseChangePin>,
  ) => Promise<CommittedAnswer<CloseChangeReceipt>>;
  /** A picture of a change or of a task's brief, read as the person (`hqPicturePath`). */
  readonly picture: (link: HqPictureLink, signal?: AbortSignal) => Promise<Blob>;
  /**
   * One page of an application's live work or releases, at the path its family names
   * (`hqLiveWorkFamily`), as HQ answered it: the family reads it.
   */
  readonly liveWorkPage: (path: string, signal?: AbortSignal) => Promise<unknown>;
  /** A release made in HQ as the person, of what its offer showed; HQ tags and deploys it. */
  readonly reviewRelease: (
    appId: string,
    request: CreateReleaseRequest,
    signal?: AbortSignal,
    prepared?: boolean,
  ) => Promise<ReleaseServicePlan>;
  readonly release: (appId: string, request: CreateReleaseRequest) => Promise<Asked<Release>>;
  /** The release its review's `basis` names, answered the same under its id. */
  readonly releaseSeen: (appId: string, press: SeenPress) => Promise<ReleasePressed>;
  /** Production back to `tag` as its plan's `basis` showed it, answered the same under its id. */
  readonly rollbackSeen: (appId: string, tag: string, press: SeenPress) => Promise<ReleasePressed>;
  /**
   * Push tag again: one more create-only push of the release `tag`'s tag in `repo` to GitHub, as
   * the person; HQ answers the tag, now pending.
   */
  readonly pushTagAgain: (
    appId: string,
    tag: string,
    repo: string,
  ) => Promise<CommittedAnswer<PushTagAgainAnswer>>;
  /** What going back to `tag` does to production besides its deploys. */
  readonly rollbackPlan: (
    appId: string,
    tag: string,
    signal?: AbortSignal,
  ) => Promise<RollbackPlan>;
  /** Production back to `tag` as the person: a new release listing its entries. */
  readonly rollback: (
    appId: string,
    tag: string,
    request: RollbackRequest,
  ) => Promise<Asked<Release>>;
}

interface SeenPress {
  readonly requestId: string;
  readonly basis: string;
}

const ReleasePressed = Schema.Struct({ did: Schema.Struct({ tag: ReleaseTag }) });
type ReleasePressed = CommittedAnswer<typeof ReleasePressed.Type>;

/** A socket the structure stream reads, opened by the host (`WebSocket` in a browser). */
export interface HqSocket {
  readonly send: (data: string) => void;
  readonly close: () => void;
  /**
   * The socket asked HQ for the organization's navigation itself, as it opened, from no position
   * and with no keys retained (a reload's stream opened ahead, `hqStreamAhead.ts`): the first
   * subscription a fresh account makes, which its reader then makes no more.
   */
  readonly navigationAsked?: true;
  /** The application whose detail the socket asked the same way: its reader asks it no more. */
  readonly detailAsked?: string;
}

/** Opens `url`, offering `protocols`, and tells `on` what the socket says. */
export type OpenHqSocket = (
  url: string,
  protocols: Array<string>,
  on: StructureSocketHandlers,
) => HqSocket;

/** What a socket opened ahead asked in its address, for the one opened in its place. */
const askedScopes = (socket: HqSocket | null): ReadonlyArray<string> => [
  NAVIGATION_SCOPE,
  ...(socket?.detailAsked === undefined ? [] : [appDetailScope(socket.detailAsked)]),
];

/** The code a browser gives a connection that never opened. */
const NEVER_OPENED_CLOSE = 1006;

/** HQ closed a scope socket because its session ended (`hqStreamCloseFailure`). */
const HQ_SESSION_ENDED_CLOSE = 4401;

/** How long a read waits for HQ's answer: the bound on every screen's *Reading…*. */
const CALL_TIMEOUT_MS = 20_000;
/**
 * How long a Mate's ticket ask waits for HQ. HQ holds the ask while its Mate relinks, up to the
 * relink grace (60 s), then waits for the Mate's acknowledgement (5 s): HQ's answer ends the ask,
 * and this bound only a transport that never answers.
 */
const MATE_TICKET_TIMEOUT_MS = 70_000;
/** A read HQ left unanswered past {@link CALL_TIMEOUT_MS}. */
const HQ_TAKING_LONG = "Mate is taking long to answer.";
/**
 * How long the door and every write wait for HQ's answer. HQ reads the org from Zerops for each,
 * which took tens of seconds on a slow Zerops (measured 2026-10-03): a door given up at 20 s threw
 * HQ's answer away, and the next caller minted another throwaway for a door queued behind the
 * first; a release given up at 20 s told the person "The connection failed." of a release under
 * way (F22).
 */
const WRITE_TIMEOUT_MS = 45_000;

/** A session is renewed once it is this close to its end. */
const RENEW_BEFORE_MS = 15 * 60_000;

interface DoorAnswer {
  readonly browser?: DoorBrowser;
  readonly proofKey?: string | undefined;
  readonly session: string;
  readonly expiresAt: string;
}

/**
 * A lost answer can mean the write landed. Said only once Mate itself could not find out: a request
 * HQ answers again under its id is sent again first (`data/operations/coordinator`).
 */
export const HQ_WRITE_UNCERTAIN =
  "It isn't confirmed whether this finished. Check the project before trying again.";

const uncertain = () =>
  new HqError({ kind: "uncertain", code: "uncertain", message: HQ_WRITE_UNCERTAIN });

/**
 * A call whose answer never arrived whole. A read is one its reader asks again; a write may have
 * landed, so its outcome is uncertain; only its operation sends it again, under the same id.
 */
const lostAnswer = (write: boolean, cause: unknown): HqError => {
  if (write) return uncertain();
  // A read past its deadline is HQ taking long, not HQ gone: a screen still reading says so
  // with its Try again, while the data layer's retry keeps asking.
  const late = cause instanceof DOMException && cause.name === "TimeoutError";
  return new HqError({
    kind: "unavailable",
    code: "network",
    message: late ? HQ_TAKING_LONG : "The connection failed.",
  });
};

/**
 * HQ's answer to one call. `json` and `blob` reject with {@link lostAnswer} for a body that was
 * cut on its way, and `json` also for one that is not JSON.
 */
export interface HqAnswer {
  readonly status: number;
  readonly headers: Headers;
  readonly json: () => Promise<unknown>;
  readonly blob: () => Promise<Blob>;
  /** The body as it arrives, for a reader that bounds it; that reader words a cut itself. */
  readonly body: Response["body"];
}

const answerOf = (response: Response, write: boolean): HqAnswer => {
  const lost = (cause: unknown): never => {
    throw lostAnswer(write, cause);
  };
  return {
    status: response.status,
    headers: response.headers,
    json: () => response.json().catch(lost),
    blob: () => response.blob().catch(lost),
    body: response.body,
  };
};

/** HQ's refusal as its body says it, and the body as JSON; a body that is not HQ's names none. */
function said(text: string): { readonly refusal: HqRefusal | undefined; readonly body: unknown } {
  try {
    const body: unknown = JSON.parse(text);
    return { refusal: Option.getOrUndefined(decodeRefusal(body)), body };
  } catch {
    return { refusal: undefined, body: undefined };
  }
}

/** HQ's code for a write refused because Zerops did not answer its roles: nothing was written. */
const WROTE_NOTHING_ZEROPS = "zerops_unanswered";

/** HQ's reason for an upload the link service did not take, beside its `words`. */
const ARTIFACT_REFUSED = "artifact_refused";

/** HQ's code for a defect of its own (`500 internal`); asking again does not mend it. */
const HQ_INTERNAL = "internal";

const decodeRemoteRefusal = Schema.decodeUnknownOption(HqRemoteRefusal);
const decodeRefusal = Schema.decodeUnknownOption(HqRefusal);

/** What a call asked, where HQ's refusal of it has words of its own. */
interface CallAsk {
  readonly taskLimits: boolean;
  /** A Git target's setup (`/api/git-targets/…`). */
  readonly gitSetup: boolean;
  /** A change's merge (`POST …/changes/:n/merge`). */
  readonly merge: boolean;
}

const askOf = (url: string, init: RequestInit): CallAsk => {
  const path = new URL(url).pathname;
  return {
    taskLimits: path === "/api/org/task-limits" && (init.method ?? "GET") === "GET",
    gitSetup: path.startsWith("/api/git-targets/"),
    merge: init.method === "POST" && /\/changes\/[^/]+\/[^/]+\/merge$/u.test(path),
  };
};

async function errorOf(
  response: Response,
  write: boolean,
  { gitSetup, merge, taskLimits }: CallAsk,
): Promise<HqError> {
  const silent = response.status >= 500 || response.status === 429;
  let text = "";
  try {
    text = await response.text();
  } catch (cause) {
    // A refusal cut on its way names no reason, so what HQ decided is unknown.
    if (!silent) return lostAnswer(write, cause);
  }
  const { refusal, body } = said(text);
  const problems = refusal?.problems;
  const code = refusal?.code ?? `http_${response.status}`;
  // ProbeRefused owns the host-specific remedy; other refusals keep the client's wording.
  const probeMessage =
    code === "git_probe_refused"
      ? refusal?.message !== undefined && refusal.message.trim().length > 0
        ? refusal.message
        : "Mate could not verify repository access; check the repository address and token settings, then try again."
      : undefined;
  if (silent) {
    const box = refusal?.box;
    return new HqError({
      kind: "unavailable",
      code,
      box,
      problems,
      status: response.status,
      message:
        probeMessage ??
        (code === WROTE_NOTHING_ZEROPS
          ? ZEROPS_UNANSWERED
          : code === "zerops_unavailable" && refusal?.reason === "no_credential"
            ? ZEROPS_NO_CREDENTIAL
            : code === "repo_unavailable" && box !== undefined
              ? GIT_BOX_UNAVAILABLE
              : code === HQ_INTERNAL
                ? HQ_DEFECT
                : "No answer right now."),
    });
  }
  // A release 409's code beside HQ's sentence is what the web words. A code this build has no words
  // for (a newer HQ's) is said in HQ's sentence, never as the bare code.
  const reason = refusal?.reasonCode ?? refusal?.reason;
  const hqSentence =
    refusal?.reasonCode !== undefined &&
    refusal.reason !== undefined &&
    refusal.reason.trim().length > 0 &&
    knownRefusalWords({ code, reason: refusal.reasonCode }) === undefined
      ? refusal.reason.trim()
      : undefined;
  // GitHub refused what HQ asked it for the person (resuming an installation its account
  // suspended): its own words say why.
  const githubSaid =
    reason === "github_unavailable" &&
    refusal?.message !== undefined &&
    refusal.message.trim().length > 0
      ? `GitHub refused: ${refusal.message.trim()}`
      : undefined;
  // The link service said what it does not take: its sentence is the reason.
  const linkSaid = reason === ARTIFACT_REFUSED ? artifactRefusedWords(refusal?.words) : undefined;
  // A merge HQ refused for a file above its limit: one sentence the person hands to their Mate.
  const tooLarge =
    merge && code === MERGE_TOO_LARGE
      ? mergeTooLargeWords(
          typeof refusal?.limit === "number" ? refusal.limit : undefined,
          refusal?.size,
        )
      : undefined;
  const change = typeof refusal?.change === "object" ? refusal.change.number : refusal?.change;
  return new HqError({
    kind: "refused",
    code,
    reason,
    problems,
    change,
    taskLimits:
      taskLimits && response.status === 403 && code === "forbidden"
        ? Option.getOrUndefined(Schema.decodeUnknownOption(HqTaskLimitFacts)(body))
        : undefined,
    limit: typeof refusal?.limit === "string" ? refusal.limit : undefined,
    recipe:
      reason === "group_moved"
        ? {
            revision: Schema.is(Sha)(refusal?.revision) ? refusal.revision : undefined,
            importYaml: refusal?.importYaml,
            tierFacts: refusal?.tierFacts,
          }
        : undefined,
    status: response.status,
    message:
      probeMessage ??
      githubSaid ??
      linkSaid ??
      tooLarge ??
      hqSentence ??
      hqRefusalWords({
        code,
        reason,
        gitSetup,
        tag: refusal?.tag,
        services: refusal?.services,
        change,
        repo: refusal?.repo,
        stays: refusal?.stays,
        needs: refusal?.needs,
        ...Option.match(decodeRemoteRefusal(body), {
          onNone: () => ({}),
          onSome: (remote) => ({ remote }),
        }),
        ...(refusal?.zerops !== undefined ? { zerops: refusal.zerops } : {}),
      }),
  });
}

/**
 * HQ's answer as the call's outcome. A write HQ failed on its way (`5xx`) may have landed — but
 * a `503` writes nothing (mate-hq spec/protocol.md), so HQ is simply not answering right now.
 */
async function answered(response: Response, write: boolean, ask: CallAsk): Promise<HqAnswer> {
  if (response.ok) return answerOf(response, write);
  const error = await errorOf(response, write, ask);
  if (write && response.status >= 500 && response.status !== 503) {
    throw uncertain();
  }
  throw error;
}

/**
 * A press HQ carries reaches it although the tab closes with it: the browser finishes a `keepalive`
 * request by itself. It holds 64 KiB of such bodies at once, so a long one goes the ordinary way.
 */
const KEPT_BODY_MAX = 8_000;
const outlivesTab = (body: RequestInit["body"]): boolean =>
  body === undefined || body === null || (typeof body === "string" && body.length <= KEPT_BODY_MAX);

/** One call to HQ, ending with its answer or a visible failure; another call is the caller's ask. */
async function send(
  fetch: FetchImplementation,
  url: string,
  init: RequestInit,
  write = false,
): Promise<HqAnswer> {
  const signal = init.signal ?? AbortSignal.timeout(write ? WRITE_TIMEOUT_MS : CALL_TIMEOUT_MS);
  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (init.body !== undefined && !(init.body instanceof FormData) && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(
      url,
      hqRequest({
        ...init,
        signal,
        headers,
        ...(write && outlivesTab(init.body) ? { keepalive: true } : {}),
      }),
    );
  } catch (cause) {
    throw lostAnswer(write, cause);
  }
  return answered(response, write, askOf(url, init));
}

/** Keep the normal HQ deadline when a held detail has its own cancellation. */
const detailReadInit = (signal: AbortSignal | undefined): RequestInit =>
  signal === undefined
    ? {}
    : { signal: AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]) };

/**
 * A call for an account this tab has closed since (signed out, or signed in as someone else): it
 * never reaches HQ, and the page moves to the sign-in now open.
 */
export const hqAccountChanged = () =>
  new HqError({
    kind: "refused",
    code: "account_changed",
    message: "Your Zerops sign-in changed.",
  });

const json = async <T>(answer: HqAnswer): Promise<T> => (await answer.json()) as T;

/**
 * An answer read through the contract's schema (`@t3tools/shared/hqChanges`): a whole one this
 * version of Mate cannot read is refused, never drawn in part.
 */
const decoded =
  <S extends Schema.Decoder<unknown>>(schema: S, what: string) =>
  async (answer: HqAnswer): Promise<S["Type"]> =>
    Option.getOrThrowWith(
      Schema.decodeUnknownOption(schema)(await answer.json()),
      unreadable(what),
    );

const commitBeside = Schema.decodeUnknownOption(HqWriteCommit);
const commitOf = (body: unknown): Partial<HqWriteCommit> =>
  Option.getOrUndefined(commitBeside(body)) ?? {};

const decodeChangeWrite =
  <S extends Schema.Decoder<object>>(schema: S, what: string) =>
  async (answer: HqAnswer): Promise<CommittedAnswer<S["Type"]>> => {
    const body = await answer.json();
    const result = Option.getOrThrowWith(
      Schema.decodeUnknownOption(schema)(body),
      unreadable(what),
    );
    return { ...result, ...commitOf(body) };
  };

const readWriteCommit = async (answer: HqAnswer): Promise<Partial<HqWriteCommit>> =>
  answer.status === 204 ? {} : commitOf(await answer.json());

/**
 * {@link decoded} for a write that asked for deploys: what it made, and the deploys beside it —
 * none where this version of Mate cannot read them, for HQ's stream brings their jobs.
 */
const readDeploysBeside = Schema.decodeUnknownOption(WithDeploys);

const readOperationBeside = Schema.decodeUnknownOption(Schema.Struct({ operation: HqOperation }));

const decodedAsked =
  <S extends Schema.Decoder<unknown>>(schema: S, what: string) =>
  async (answer: HqAnswer): Promise<Asked<S["Type"]>> => {
    const body = await answer.json();
    return {
      made: Option.getOrThrowWith(Schema.decodeUnknownOption(schema)(body), unreadable(what)),
      deploys: Option.getOrUndefined(readDeploysBeside(body))?.deploys,
      ...commitOf(body),
    };
  };

/** What the organization's structure is called where HQ's answer to it does not decode. */
const STRUCTURE = "the organization's projects";

/** An answer HQ gave about `what` in a shape this Mate does not decode: a version mismatch. */
const unreadable = (what: string) => () =>
  new HqError({ kind: "refused", code: "unreadable", message: hqDisagreesOn(what) });

const readChangeMetadata = decoded(ChangeMetadataResponse, "a change's record");
const readTaskPicture = decoded(
  Schema.Struct({ id: Schema.String, path: Schema.String }),
  "a task's picture",
);
const HqOperatorExchange = Schema.Struct({ exchange: Schema.String });
const readOperatorExchange = decoded(HqOperatorExchange, "an operator exchange");
const readChangeCommits = decoded(ChangeCommitsResponse, "a change's commits");
const readIntakeView = decoded(HqIntakeView, "GitHub issues as tasks");
const readAiKeys = decoded(Schema.Array(HqAiKeyView), "the organization's AI keys");
const readBrowsers = decoded(
  Schema.Struct({ ...HqBrowsers.fields, browsers: Schema.Array(Schema.Unknown) }),
  "the browser list",
);
const readBrowser = Schema.decodeUnknownOption(HqBrowser);
const readMateEntries = decoded(HqMateEntriesPage, "the Mate's entries");
const readActivity = decoded(
  Schema.Struct({ ...HqActivityPage.fields, entries: eachOf("activity", HqActivityEntry) }),
  "the organization's activity",
);
const readAiKey = decoded(HqAiKeyView, "an AI key");
/** What a reviewed deletion's start says where the project is not as it was reviewed. */
const DELETION_CHANGED = {
  heldChanged: "The project changed. Review it again.",
};
const readTierTags = decoded(HqTierTags, "the organization's tier tags");
const readFollow = decoded(HqFollow, "what rebuilds after Accept and after a merge");
const readStageRule = decoded(HqStageFollow, "a Stage's rule");
const readStageUpdate = decoded(
  Schema.Struct({ rollout: Schema.optionalKey(HqDeployAnswer) }),
  "a Stage's Update",
);
const readStageAnswer = decoded(Schema.Struct({ stage: HqStage }), "a Stage's source");
const stagePath = (appId: string, name: string, tail: string) =>
  `/api/apps/${encodeURIComponent(appId)}/environments/${encodeURIComponent(name)}/${tail}`;
const readTakeOverList = decoded(HqTakeOverList, "a member's tokens to take over");
const readTakeOverStarted = decoded(HqTakeOverStarted, "a token's take-over");
const readChatLink = decoded(HqChatLink, "a chat account link");
const readAssistantRequest = decoded(HqAssistantRequest, "an app's request to connect");
const readAssistantConnected = decoded(HqAssistantConnected, "a connected app");
const readSlack = decoded(HqSlackView, "the Slack app");
const readSlackChannels = decoded(HqSlackChannels, "the Slack app's channels");
const readDiscord = decoded(HqDiscordView, "the Discord application");
const readChannel = decoded(HqChannelView, "a project's channel");
const readAppChannel = decoded(Schema.NullOr(HqChannelView), "a project's channel");
const readDiscordChannel = decoded(HqDiscordChannelView, "a project's Discord channel");
const readAppDiscordChannel = decoded(
  Schema.NullOr(HqDiscordChannelView),
  "a project's Discord channel",
);
const readWebhook = decoded(HqWebhookView, "a webhook");
/** HQ answers an application's lists wrapped: `{ webhooks }`, `{ schedules }`. */
const readWebhooks = decoded(
  Schema.Struct({ webhooks: Schema.Array(HqWebhookView) }),
  "a project's webhooks",
);
const readSchedule = decoded(HqScheduleView, "a schedule");
const readArtifacts = decoded(HqArtifactList, "a project's public links");
const readArtifact = decoded(HqArtifactAnswer, "a public link");
/** What a deleting press's page showed: HQ refuses it `409 changed_since_seen` over anything else. */
const seenQuery = (seen: string) => `seen=${encodeURIComponent(seen)}`;
const artifactsPath = (appId: string) => `/api/apps/${encodeURIComponent(appId)}/artifacts`;

/** An upload as HQ reads it: its words first, then each file under its path. */
function artifactForm(upload: HqArtifactUpload): FormData {
  const form = new FormData();
  if (upload.title !== undefined) form.append("title", upload.title);
  if (upload.source !== undefined) form.append("source", upload.source);
  if (upload.version !== undefined) form.append("version", upload.version);
  for (const file of upload.files) form.append("file", file.bytes, file.path);
  return form;
}
const readSchedules = decoded(
  Schema.Struct({ schedules: Schema.Array(HqScheduleView) }),
  "a project's schedules",
);
const readAppTasks = decoded(
  Schema.Struct({ tasks: Schema.Array(Schema.Unknown) }),
  "a project's tasks",
);
const readTasks = entriesOf("tasks", HqAppTask);
const readTaskAnswer = decoded(HqTaskAnswer, "a task");
const readPlanAnswer = decoded(HqPlanAnswer, "a plan's tasks");
const readBell = decoded(HqBellView, "your devices");
const readBellDevice = decoded(HqBellDeviceKept, "this device");
const readBellMates = decoded(HqBellMatesView, "the Mates that ring you");
const readVoiceCall = decoded(HqVoiceCallOpened, "a call");
const readMadeUsage = decoded(HqMadeUsage, "the pictures and videos");

/** Whose a media key is, as its door says it. */
export type MediaKeyWhose = "own" | "organization";
const mediaKeyPath = (whose: MediaKeyWhose) =>
  whose === "own" ? "/api/media/keys" : "/api/org/media-keys";
const readVoiceUsage = decoded(HqVoiceUsage, "the month's calls");

/**
 * The Board's opt-in on a read of an application's tasks: an HQ that knows the Board answers its
 * fields (`HqAppTask.source`, `taker`, `takenAt`, `changes`, the `taken` state) only to a read that
 * asks for them, the tasks put on the Board directly (source `board`) only to one that also asks
 * for those, its needs (`HqAppTask.needs`, the `held` state), its history (`HqAppTask.history`),
 * the `review` state and the tasks held for approval (the `approval` state) only to one that asks
 * for each. The Board asks for all six, each in its own `with` parameter.
 */
const HQ_BOARD_READ =
  "with=board&with=board-source&with=needs&with=history&with=review&with=approval";
/** The Board's opt-in on one task's own record: its `review` and `approval` states. */
const HQ_TASK_READ = "with=review&with=approval";
const readTaskLimits = decoded(HqTaskLimitsView, "the limits per task");
const readCreatedBirth = decoded(
  Schema.Struct({ ...HqRecordedBirth.fields, appId: Schema.String }),
  "a new project’s birth",
);
const readStartedAccessChanges = decoded(HqStartedAccessChanges, "a start of access changes");
const readGithub = decoded(HqGithubView, "the organization's GitHub apps");
const readGithubReach = decoded(HqGithubReachView, "the GitHub apps' reach of a repository");
const readGithubManifest = decoded(HqGithubManifestView, "a GitHub app's manifest");
const readGithubInstall = decoded(HqGithubInstallView, "a GitHub app's install link");
const readRebuiltVersion = decodeChangeWrite(RebuildChangeReceipt, "a Rebuild receipt");
const readMerged = decodedAsked(HqChange, "a merged change");
const readMergeAsks = decodeChangeWrite(MergeAsksReceipt, "a merge ask receipt");

const readGitCredential = decoded(GitCredential, "a Git password");
const readGitCredentialList = decoded(GitCredentialList, "Git passwords");
const readRelease = decodedAsked(Release, "a release");
const readReleasePressed = decodeChangeWrite(ReleasePressed, "a release's receipt");
const readDeploys = decoded(WithDeploys, "deploys");

/** An application's environment, as HQ's paths name it. */
const environmentPath = (appId: string, environment: string) =>
  `/api/apps/${encodeURIComponent(appId)}/environments/${encodeURIComponent(environment)}`;

/** An application's releases' path at HQ's API. */
const releasesPath = (appId: string): string => `/api/apps/${encodeURIComponent(appId)}/releases`;
const webReleasesPath = (appId: string): string =>
  `/api/web/apps/${encodeURIComponent(appId)}/releases`;

/** A change's own path at HQ's API. */
const changePath = ({ appId, number }: ChangeLink): string =>
  `/api/apps/${encodeURIComponent(appId)}/changes/${String(number)}`;

/**
 * How HQ's parts stand while it serves, as its health and its structure stream report them
 * (`mate-hq spec/protocol.md` § Health): `db` its database's answer to a fresh probe, `git` whether
 * its repositories are `open` or still `opening` (its boxes not reached or started yet), `keys`
 * where its key for deploy tokens stands. A part an older Core does not report, or reports in a shape
 * this build cannot read, is absent.
 */
export interface HqParts {
  readonly db?: "up" | "down";
  readonly git?: "open" | "opening";
  readonly keys?: HqKeys;
}

/**
 * HQ's key for deploy tokens (`mate-hq spec/protocol.md` § Health, `keys`): none, one that is no key,
 * the key, or the key beside tokens sealed under another.
 */
export type HqKeys = "ok" | "no_secret" | "bad_secret" | "other_secret";

const HQ_KEYS: ReadonlySet<string> = new Set(["ok", "no_secret", "bad_secret", "other_secret"]);

/**
 * How HQ's parts stand, as its health or its structure stream reports them: a part this build
 * cannot read is absent.
 */
export function readHqParts(body: Record<string, unknown>): HqParts {
  return {
    ...(body.db === "up" || body.db === "down" ? { db: body.db } : {}),
    ...(body.git === "open" || body.git === "opening" ? { git: body.git } : {}),
    ...(typeof body.keys === "string" && HQ_KEYS.has(body.keys)
      ? { keys: body.keys as HqKeys }
      : {}),
  };
}

/** A browse read's address; what HQ refuses as invalid is refused here, as HQ words it, unsent. */
const browsePathOrRefuse = <R extends GitBrowseRead>(
  read: R,
  appId: string,
  repo: string,
  params: GitBrowseParams<R>,
) => {
  const path = gitBrowsePath(read, appId, repo, params);
  if (path === null)
    throw new HqError({
      kind: "refused",
      code: "invalid",
      status: 400,
      message: hqRefusalWords({ code: "invalid", reason: undefined }),
    });
  return path;
};

const DOOR_BUILD_KEY = "clientBuild";

function doorBuildOf(raw: string | undefined): string | undefined {
  const build = raw?.trim();
  return build !== undefined && /^[A-Za-z0-9._+-]{1,64}$/u.test(build) ? build : undefined;
}

export function makeHqApi(input: {
  /** HQ's origin, as its anchor or the build's configuration names it. */
  readonly address: string;
  readonly fetch: FetchImplementation;
  readonly browser?: {
    readonly userId: string;
    readonly key: typeof publicKey;
    readonly prove: (accessToken: string) => Promise<{ key?: string; proof?: unknown }>;
    readonly standing: ReturnType<typeof browserStanding>;
    readonly ended: () => void;
  };
  /**
   * The person's Zerops access token and its expiry. `refused`, the token HQ answered `401
   * zerops_person_required` to, asks Zerops for a new one first unless a renewal has already
   * replaced it, which a sign-in does once; HQ reads the token once at sign-in and at each renewal
   * and keeps nothing of it. `operationAtMs`, an operation's press, asks for a token that outlives
   * the session's next renewal: the operation runs on it after the request ends.
   */
  readonly accessToken: (ask?: ZeropsAccessAsk) => Promise<ZeropsAccess>;
  /** The organisation this client signs in to. */
  readonly orgId: string;
  /** The build this client names itself by to HQ's door; none: the door is told none. */
  readonly [DOOR_BUILD_KEY]?: string;
  /** The instant, for a session's renewal and an operation's press; the wall clock where absent. */
  readonly now?: () => number;
  readonly openSocket: OpenHqSocket;
  /**
   * HQ closed a structure socket `reload required` (`HQ_STREAM_RELOAD_CLOSE`): it serves this
   * client's wire generation no more. The client loads the build HQ serves; the stream refuses
   * meanwhile and never reconnects (`classifyHqClose`).
   */
  readonly reloadRequired: () => void;
  /**
   * A stream the page opened for this organization's HQ before this client existed (its boot
   * entry): the first `openScopeSocket` takes it in place of its own, if it was opened with the
   * session this client holds.
   */
  readonly openedAhead?: {
    /**
     * The session HQ's door answered that stream, for the first sign-in to take in place of its own;
     * `null` where the door did not open this organization. Absent on a stream of a kept session.
     */
    readonly enter?: (
      orgId: string,
    ) => Promise<(DoorAnswer & { readonly withdrawn?: boolean }) | null>;
    readonly take: (session: string, on: StructureSocketHandlers) => HqSocket | null;
    /** Closes it untaken; nothing once it was asked for. */
    readonly release: () => void;
  };
  /**
   * A Mate's ticket the page asked for before this client existed (a reload's boot entry): the
   * first `mateTicket` for its project takes HQ's answer in place of its own request, if it was
   * asked with the session this client holds.
   */
  readonly mateTicketAhead?: {
    readonly take: (projectId: string, session: string) => Promise<Response | null>;
    /** Gives it up untaken; nothing once it was taken. */
    readonly release: () => void;
  };
  /** The account the client was made for is still open; checked immediately before each protected fetch. */
  readonly isCurrent?: () => boolean;
  /** HQ's session as the account keeps it for this organization and HQ across loads. */
  readonly kept?: {
    /** The kept session; null when none is kept, or it ends too soon to present. */
    readonly read: () => {
      readonly token: string;
      readonly expiresAtMs: number;
      readonly browserId?: string;
    } | null;
    readonly keep: (session: {
      readonly token: string;
      readonly expiresAt: string;
      readonly browserId?: string;
    }) => void;
    readonly forget: (token: string) => void;
  };
}): HqApi {
  const origin = input.address.replace(/\/+$/u, "");
  const build = doorBuildOf(input[DOOR_BUILD_KEY]);
  /** The stream opened ahead, until the first open has asked for it. */
  let openedAhead = input.openedAhead;
  /** The door passed ahead, until the first sign-in has asked for its session. */
  let doorAhead = input.openedAhead?.enter;
  /** The Mate's ticket asked ahead, until the first ticket's request has asked for it. */
  let ticketAhead = input.mateTicketAhead;
  /** The session HQ issued, or the door exchange under way that will issue it. */
  let session: Promise<string> | null = null;

  /** When the session in hand ends; null where it is not known. */
  let expiresAtMs: number | null = null;
  const now = input.now ?? Date.now;
  const { browser } = input;
  const standing = () =>
    input.isCurrent?.() === false ? null : (browser?.standing.read() ?? null);
  let visible: ReturnType<HqApi["thisBrowser"]> = null;
  const thisBrowser = () => (input.isCurrent?.() === false ? null : visible);
  const listeners = new Set<() => void>();
  const show = (next: BrowserStanding | null) => {
    const changed = visible?.id !== next?.id || visible?.known !== next?.known;
    visible = next && {
      id: next.id,
      known: next.known,
      ...(next.doubted ? { doubted: true } : {}),
    };
    if (changed) for (const listener of listeners) listener();
  };
  let needsProof = false;
  let restored: { readonly id: string; readonly key: Promise<string | null> } | undefined;

  /** The session the account kept, presented before any sign-in; null when it keeps none. */
  const restore = (): Promise<string> | null => {
    const kept = input.kept?.read() ?? null;
    if (kept === null) return null;
    expiresAtMs = kept.expiresAtMs;
    needsProof = browser !== undefined;
    session = Promise.resolve(kept.token);
    const id = kept.browserId;
    restored = browser && id && id === standing()?.id ? { id, key: browser.key() } : undefined;
    return session;
  };

  /** HQ no longer takes this session: it is dropped here, and forgotten where it was kept. */
  const drop = (held: Promise<string> | null, token: string) => {
    if (session === held) {
      if (browser && input.isCurrent?.() !== false && expiresAtMs !== null && now() < expiresAtMs)
        browser.standing.doubt();
      visible = null;
      session = null;
      needsProof = false;
      expiresAtMs = null;
    }
    input.kept?.forget(token);
  };

  /** HQ must accept a new session before the client renews it. */
  const unproven = new WeakSet<Promise<string>>();

  const enterDoor = async (renewing?: string, unnamed = false): Promise<DoorAnswer> => {
    const attempt = async (access: ZeropsAccess) => {
      const proof = browser && !unnamed ? await browser.prove(access.token) : undefined;
      const answer = await json<DoorAnswer>(
        await send(input.fetch, `${origin}/api/door`, {
          method: "POST",
          ...(renewing === undefined ? {} : { headers: { Authorization: `Bearer ${renewing}` } }),
          body: JSON.stringify({
            accessToken: access.token,
            ...(browser === undefined ? {} : { browser: proof ?? {} }),
            expiresAt: access.expiresAt,
            orgId: input.orgId,
            ...(build === undefined ? {} : { [DOOR_BUILD_KEY]: build }),
          }),
          signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
        }),
      );
      return { ...answer, proofKey: proof?.key };
    };
    const access = await input.accessToken();
    try {
      return await attempt(access);
    } catch (cause) {
      if (!(cause instanceof HqError && cause.code === "zerops_person_required")) throw cause;
      return attempt(await input.accessToken({ refused: access.token }));
    }
  };

  const signedOut = (): never => {
    if (input.isCurrent?.() === false) throw hqAccountChanged();
    visible = null;
    browser?.standing.forget();
    browser?.ended();
    throw new HqError({ kind: "refused", code: "browser_signed_out", message: BROWSER_SIGNED_OUT });
  };

  const remember = (answer: DoorAnswer) => {
    const said = answer.browser;
    const key = answer.proofKey;
    const at = now();
    const withdrawal = replacementWithdrawal(standing(), answer, key, at, origin);
    if (withdrawal) {
      void send(input.fetch, withdrawal.url, withdrawal.init).catch(() => undefined);
      signedOut();
    }
    const next =
      said?.id && key
        ? { id: said.id, known: said.known, key, at, signedOutAt: said.signedOutAt ?? "" }
        : null;
    if (next && input.isCurrent?.() !== false) browser?.standing.keep(next);
    input.kept?.keep({
      token: answer.session,
      expiresAt: answer.expiresAt,
      ...(next ? { browserId: next.id } : {}),
    });
    const ends = Date.parse(answer.expiresAt);
    expiresAtMs = Number.isFinite(ends) ? ends : null;
    needsProof = false;
    show(next);
  };

  const checked = async (answer: DoorAnswer, check: BrowserStanding): Promise<DoorAnswer> => {
    const bearer = "Bearer " + answer.session;
    const end = () =>
      void send(input.fetch, origin + "/api/session", {
        method: "DELETE",
        headers: { Authorization: bearer },
        keepalive: true,
      }).catch(() => undefined);
    const signal = AbortSignal.timeout(5_000);
    const timeout = new Promise<"unread">((resolve) =>
      signal.addEventListener("abort", () => resolve("unread"), { once: true }),
    );
    const key = browser?.key();
    const list = await Promise.race([
      timeout,
      send(input.fetch, origin + "/api/me/browsers", {
        headers: { Authorization: bearer },
        signal,
      })
        .then(readBrowsers)
        .catch(() => "unread" as const),
    ]);
    const heldKey = await key;
    if (input.isCurrent?.() === false) {
      end();
      throw hqAccountChanged();
    }
    // Without its key in time the page knows no verdict: it stays in unnamed and asks again on the next load.
    if (list === "unread" || !heldKey) return answer;
    const verdict = missingBrowser(check, list.browsers, heldKey, now());
    if (verdict === "ended") {
      end();
      return signedOut();
    }
    if (verdict === "unknown") browser?.standing.forget();
    try {
      return await enterDoor(answer.session);
    } catch {
      return answer;
    }
  };

  const enter = () => {
    const ahead = doorAhead?.(input.orgId);
    doorAhead = undefined;
    const entering = (async () => {
      const check = browserToCheck(standing());
      const early = await ahead;
      if (early?.withdrawn) return signedOut();
      const opened = early ?? (await enterDoor(undefined, check !== null));
      const answer = check === null ? opened : await checked(opened, check);
      remember(answer);
      return answer.session;
    })();
    // Once HQ confirms sign-out, no call on this client may open another session.
    entering.catch((cause: unknown) => {
      if (cause instanceof HqError && cause.code === "browser_signed_out") return;
      if (session === entering) session = null;
    });
    unproven.add(entering);
    session = entering;
    return entering;
  };

  /** The session an opening ahead may have been made with; null when there is none to hold. */
  const holdAhead = () => session ?? restore() ?? (doorAhead === undefined ? null : enter());

  const renewals = new WeakMap<Promise<string>, Promise<void>>();
  const renew = (held: Promise<string>, token: string, heldKey?: string | null) => {
    const pending = renewals.get(held);
    if (pending) return pending;
    needsProof = false;
    // An unnamed session shows no key before HQ's list says this browser was not signed out.
    const before = standing();
    const check = visible ? null : browserToCheck(before, heldKey);
    const renewing = enterDoor(token, check !== null)
      .then((answer) => (check === null ? answer : checked(answer, check)))
      .then((answer) => {
        if (session !== held) {
          const late = replacementWithdrawal(before, answer, answer.proofKey, now(), origin);
          if (late) void send(input.fetch, late.url, late.init).catch(() => undefined);
          return;
        }
        remember(answer);
        if (answer.session !== token) {
          session = Promise.resolve(answer.session);
          unproven.add(session);
        }
      })
      .catch((cause: unknown) => {
        if (session !== held || !(cause instanceof HqError) || cause.code !== "browser_signed_out")
          return;
        input.kept?.forget(token);
        session = Promise.reject(cause);
        session.catch(() => undefined);
      })
      .finally(() => renewals.delete(held));
    renewals.set(held, renewing);
    return renewing;
  };

  const accepted = (held: Promise<string>, token: string) => {
    unproven.delete(held);
    if (session !== held || !needsProof) return;
    needsProof = false;
    if (!restored) return void renew(held, token);
    const { id } = restored;
    void restored.key.then((key) => {
      if (session !== held || visible || renewals.has(held)) return;
      const saved = standing();
      if (saved && saved.id === id && key === saved.key) {
        show(saved);
      } else void renew(held, token, key);
    });
  };

  const due = (held: Promise<string>) =>
    !unproven.has(held) && expiresAtMs !== null && now() >= expiresAtMs - RENEW_BEFORE_MS;

  /**
   * A call as the session's holder. A session HQ no longer takes is forgotten and renewed once —
   * another tab's kept one, else through the door — and the call made again; HQ refusing the
   * renewal too, or a session from its door it never took, ends the call with that refusal. A call
   * HQ refused for its session wrote nothing, so a write is made again as safely as a read. A
   * best-effort report uses only an existing session and never renews or replays the call.
   */
  const authorized = async (
    path: string,
    init: RequestInit = {},
    write = false,
    browse = false,
    sessionPolicy: "normal" | "no-retry" | "existing-once" | "browser" = "normal",
  ): Promise<HqAnswer> => {
    let renewed = false;
    for (;;) {
      init.signal?.throwIfAborted();
      const held = session ?? restore() ?? (sessionPolicy === "existing-once" ? null : enter());
      if (held === null)
        throw new HqError({
          kind: "refused",
          code: "no_session",
          message: "You aren't signed in.",
        });
      const token = await held;
      init.signal?.throwIfAborted();
      if (sessionPolicy !== "existing-once" && session === held && due(held))
        await renew(held, token);
      if (session !== held) continue;
      try {
        init.signal?.throwIfAborted();
        // The HQ session alone: Git browsing names it in its own header.
        const auth: Record<string, string> = browse
          ? { "X-HQ-Session": token }
          : { Authorization: `Bearer ${token}` };
        const headers = new Headers(init.headers);
        for (const [key, value] of Object.entries(auth)) headers.set(key, value);
        if ((write || browse) && input.isCurrent?.() === false) throw hqAccountChanged();
        const response = await send(input.fetch, `${origin}${path}`, { ...init, headers }, write);
        if (sessionPolicy !== "existing-once") accepted(held, token);
        else unproven.delete(held);
        return response;
      } catch (cause) {
        if (sessionPolicy === "existing-once") throw cause;
        if (
          sessionPolicy === "browser" &&
          !renewed &&
          cause instanceof HqError &&
          cause.status === 403 &&
          cause.code === "browser_unproven"
        ) {
          renewed = true;
          if (session === held) await renew(held, token);
          continue;
        }
        if (!(cause instanceof HqError && accessEnded(cause) === "session-ended")) throw cause;
        drop(held, token);
        if (sessionPolicy === "no-retry" || renewed || unproven.has(held)) throw cause;
        renewed = true;
      }
    }
  };

  const changePress = async <Answer, Pin>(
    link: ChangeLink,
    action:
      | "accept"
      | "not-now"
      | "try-again"
      | "stop"
      | "rebuild"
      | "merge"
      | "merge-ask"
      | "merge-ask/not-now"
      | "send-back"
      | "close",
    request: ChangePressRequest<Pin>,
    readReceipt: (answer: HqAnswer) => Promise<Answer>,
    method: "POST" | "DELETE" = "POST",
  ): Promise<Answer> => keptPress(`${changePath(link)}/${action}`, request, readReceipt, method);

  const keptPress = async <Answer>(
    path: string,
    request: object,
    readReceipt: (answer: HqAnswer) => Promise<Answer>,
    method: "POST" | "DELETE" = "POST",
  ): Promise<Answer> => {
    const response = await authorized(
      path,
      { method, body: JSON.stringify(request) },
      true,
      false,
      "no-retry",
    );
    // A success status without a readable receipt leaves the press's outcome unknown.
    return readReceipt(response).catch(() => {
      throw uncertain();
    });
  };

  const putAppMode = (
    appId: string,
    key: "new-work-start" | "drop-deletes-branch",
    body: { readonly value: HqNewWorkStartValue | boolean },
  ) =>
    authorized(
      `/api/apps/${encodeURIComponent(appId)}/${key}`,
      { method: "PUT", body: JSON.stringify(body) },
      true,
    );

  /**
   * Create, Continue, an access change's start, a hand-over, a take-over replace and a deletion,
   * removal, move or rename start need a token that outlives the session's next renewal, and its
   * expiry: the operation runs on it after the request ends. The take-over list and the door finish
   * within the request and carry just the current token.
   */
  const withAccess = async <T extends object>(body: T, needsExpiry = false) => {
    const access = await input.accessToken(needsExpiry ? { operationAtMs: now() } : undefined);
    return {
      ...body,
      accessToken: access.token,
      ...(needsExpiry ? { expiresAt: access.expiresAt } : {}),
    };
  };

  /**
   * Starts an operation HQ runs on the person's token: HQ's refusal that one already runs on its
   * target (`operation_in_flight`), that it took no Zerops person from the token, or that what was
   * reviewed differs from what it holds (`held_changed`), each said in the person's words, HQ's
   * codes kept.
   */
  const sendOperationStart = async (
    path: string,
    start: object,
    words: {
      readonly signIn: string;
      readonly inFlight: string;
      readonly heldChanged?: string;
      /** The words of a refusal only this start meets, by HQ's reason. */
      readonly refused?: Readonly<Record<string, string>>;
    },
    /** A start HQ runs without a Zerops call carries no token (an approved message). */
    carriesAccess = true,
  ) => {
    try {
      return await authorized(
        path,
        {
          method: "POST",
          body: JSON.stringify(carriesAccess ? await withAccess(start, true) : start),
        },
        true,
      );
    } catch (cause) {
      if (!(cause instanceof HqError)) throw cause;
      const said =
        cause.reason === "operation_in_flight"
          ? words.inFlight
          : cause.reason === "held_changed"
            ? words.heldChanged
            : cause.code === "zerops_person_required"
              ? words.signIn
              : cause.reason === undefined
                ? undefined
                : words.refused?.[cause.reason];
      if (said === undefined) throw cause;
      throw new HqError({
        kind: cause.kind,
        code: cause.code,
        reason: cause.reason,
        status: cause.status,
        message: said,
      });
    }
  };

  const startOperation = async (...args: Parameters<typeof sendOperationStart>): Promise<void> => {
    await sendOperationStart(...args);
  };
  const startWithCommit = (...args: Parameters<typeof sendOperationStart>) =>
    sendOperationStart(...args).then(readWriteCommit);
  const structureOf = async (signal?: AbortSignal) =>
    Option.getOrThrowWith(
      Option.fromUndefinedOr(
        hqStructureOf(
          await (await authorized("/api/structure", signal === undefined ? {} : { signal })).json(),
        ),
      ),
      unreadable(STRUCTURE),
    );
  /**
   * HQ's answer to the Mate's ticket the boot entry asked for `projectId` with this very session,
   * taken once by the first request for a ticket; `null` for another project, another session or
   * none asked, and the client asks for its own. Whatever the first request finds, it is given up.
   */
  const takeTicketAhead = async (projectId: string): Promise<HqAnswer | null> => {
    const ahead = ticketAhead;
    ticketAhead = undefined;
    if (ahead === undefined) return null;
    let taken: Response | null = null;
    try {
      const held = holdAhead();
      const token = await held;
      if (held === session && token !== null) taken = await ahead.take(projectId, token);
      if (held !== session) taken = null;
      else if (held && token && taken?.ok) accepted(held, token);
    } finally {
      if (taken === null) ahead.release();
    }
    return taken === null ? null : answerOf(taken, false);
  };
  return {
    ...makeChiefCalls({ authorized, decoded }),
    settlePress: async (requestId, signal) => {
      const response = await authorized("/api/presses/settle", {
        method: "POST",
        body: JSON.stringify({ requestId }),
        ...detailReadInit(signal),
      });
      const what = "the answer to this press";
      if (response.status !== 200) throw unreadable(what)();
      return decoded(HqPressSettlement, what)(response);
    },
    recordAddressChange: async (change) => {
      await authorized(
        "/api/addresses/changes",
        { method: "POST", body: JSON.stringify(await withAccess(change)) },
        true,
        false,
        "no-retry",
      );
    },
    thisBrowser,
    onBrowserChange: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    browsers: async (signal) => {
      const list = await readBrowsers(await authorized("/api/me/browsers", detailReadInit(signal)));
      return {
        ...list,
        browsers: list.browsers.flatMap((row) => Option.toArray(readBrowser(row))),
      };
    },
    confirmBrowser: async (id, { id: drawn, key, number, code }) => {
      const unproven = () =>
        new HqError({
          kind: "refused",
          code: "browser_unproven",
          message: hqRefusalWords({ code: "browser_unproven", reason: undefined }),
        });
      const expected = await browserCode(key, number).catch(() => {
        throw unproven();
      });
      if (id !== drawn || expected !== code)
        throw new HqError({
          kind: "refused",
          code: "browser_code_changed",
          message: "The code changed. Compare it again.",
        });
      const own = await publicKey();
      const signature =
        browser &&
        own &&
        (await signText(`mate-browser-yes-v1|${browser.userId}|${own}|${key}|${number}`));
      if (!signature) throw unproven();
      await authorized(
        `/api/me/browsers/${encodeURIComponent(id)}/confirm`,
        { method: "POST", body: JSON.stringify({ signature }) },
        true,
        false,
        "browser",
      );
    },
    endBrowser: async (id) => {
      const answer = await authorized(
        `/api/me/browsers/${encodeURIComponent(id)}`,
        { method: "DELETE" },
        true,
        false,
        "browser",
      );
      if (answer.status !== 204) throw uncertain();
    },
    structure: structureOf,
    mateTicket: async (projectId, signal, options) =>
      json<HqMateTicket>(
        (options?.extend === true ? null : await takeTicketAhead(projectId)) ??
          (await authorized(`/api/mates/${encodeURIComponent(projectId)}/ticket`, {
            method: "POST",
            signal:
              signal === undefined
                ? AbortSignal.timeout(MATE_TICKET_TIMEOUT_MS)
                : AbortSignal.any([signal, AbortSignal.timeout(MATE_TICKET_TIMEOUT_MS)]),
            ...(options?.extend === true ? { body: JSON.stringify({ extend: true }) } : {}),
          })),
      ),
    openScopeSocket: async (on, signal) => {
      const closed = new AbortController();
      let socket: HqSocket | null = null;
      let opened = false;
      /** What a socket says, for the session it was opened with; `never` hears one that never opened. */
      const heard = (
        held: Promise<string>,
        token: string,
        never: () => void,
      ): StructureSocketHandlers => ({
        open: () => {
          opened = true;
          on.open();
        },
        message: (data) => {
          accepted(held, token);
          on.message(data);
        },
        close: (code) => {
          if (!opened) return never();
          if (code === HQ_SESSION_ENDED_CLOSE) drop(held, token);
          if (code === HQ_STREAM_RELOAD_CLOSE.code) input.reloadRequired();
          on.close(code);
        },
      });
      /** The way left when an opening by session never opened: a network may refuse the protocol list. */
      const byTicket = async (scopes: () => ReadonlyArray<string>) => {
        const { ticket } = await json<{ readonly ticket: string }>(
          await authorized("/api/stream-ticket", { method: "POST", signal: closed.signal }),
        );
        /** The session the ticket was minted for. */
        const held = session ?? enter();
        const token = await held;
        closed.signal.throwIfAborted();
        const { url, protocols } = openingByTicket(origin, ticket, scopes());
        socket = input.openSocket(
          url,
          protocols,
          heard(held, token, () => on.close(NEVER_OPENED_CLOSE)),
        );
      };
      const insteadByTicket = (scopes: () => ReadonlyArray<string>) => () => {
        if (closed.signal.aborted) return;
        byTicket(scopes).catch(() => {
          if (!closed.signal.aborted) on.close(NEVER_OPENED_CLOSE);
        });
      };
      const ahead = openedAhead;
      openedAhead = undefined;
      if (ahead !== undefined) {
        try {
          const held = holdAhead();
          const token = await held;
          // Another session's, or one that lost its connection, is not taken, and this open makes its own.
          if (held !== null && held === session && token !== null && !signal.aborted)
            socket = ahead.take(
              token,
              heard(
                held,
                token,
                insteadByTicket(() => askedScopes(socket)),
              ),
            );
        } finally {
          // Nobody else asks for it: with no session kept, the account changed or the door
          // failing, it is closed now, not left signed in and unowned until it gives up.
          if (socket === null) ahead.release();
        }
        signal.throwIfAborted();
      }
      const askedAhead = socket;
      while (socket === null) {
        const held = session ?? restore() ?? enter();
        const token = await held;
        signal.throwIfAborted();
        if (session === held && due(held)) await renew(held, token);
        if (session !== held) continue;
        signal.throwIfAborted();
        const { url, protocols } = openingBySession(origin, token);
        socket = input.openSocket(
          url,
          protocols,
          heard(
            held,
            token,
            insteadByTicket(() => []),
          ),
        );
      }
      return {
        send: (data) => socket?.send(data),
        close: () => {
          closed.abort();
          socket?.close();
        },
        ...(askedAhead === null ? {} : { navigationAsked: true as const }),
        ...(askedAhead?.detailAsked === undefined ? {} : { detailAsked: askedAhead.detailAsked }),
      };
    },
    createBirth: async (birth) =>
      readCreatedBirth(
        await authorized(
          "/api/births",
          { method: "POST", body: JSON.stringify(await withAccess(birth, true)) },
          true,
        ),
      ),
    continueOperation: async (id) => {
      const signIn = "Sign in with your Zerops account to continue.";
      try {
        await authorized(
          `/api/operations/${encodeURIComponent(id)}/continue`,
          { method: "POST", body: JSON.stringify(await withAccess({}, true)) },
          true,
        );
      } catch (cause) {
        // HQ took no Zerops person from the token it was given: the person signs in again.
        if (!(cause instanceof HqError && cause.code === "zerops_person_required")) throw cause;
        throw new HqError({
          kind: cause.kind,
          code: cause.code,
          reason: cause.reason,
          status: cause.status,
          message: signIn,
        });
      }
    },
    endOperation: async (id) => {
      await authorized(
        `/api/operations/${encodeURIComponent(id)}/end`,
        { method: "POST", body: JSON.stringify({}) },
        true,
      );
    },
    startMateDeletion: (projectId, start) =>
      startWithCommit(`/api/projects/${encodeURIComponent(projectId)}/deletion`, start, {
        signIn: "Sign in with your Zerops account to delete this Mate.",
        // HQ's refusal names no kind: the web words it from the operation it reads.
        inFlight: "Another change to this Mate is still under way. Delete it once that ends.",
        ...DELETION_CHANGED,
      }),
    approveProposal: (proposalId, approval) =>
      startOperation(
        `/api/proposals/${encodeURIComponent(proposalId)}/approval`,
        approval,
        {
          signIn: "Sign in with your Zerops account to approve this.",
          inFlight: "Another change on this project is running. Approve this once it ends.",
          refused: {
            hq_project:
              "This value is read in Mate's own project, whose services aren't restarted from here.",
            // The approver is the one behind an approved ask: their own access decides.
            project_not_reached:
              "You can't open the asked Mate's project in Zerops, so your approval can't send this ask. Ask someone with access to that project to approve it, or to give you access.",
          },
        },
        approval.effect.kind !== "mate.message",
      ),
    startVaultRestarts: (projectId, start) =>
      startOperation(`/api/projects/${encodeURIComponent(projectId)}/restarts`, start, {
        signIn: "Sign in with your Zerops account to save and restart.",
        inFlight:
          "Another change on this project is still running, a save's restarts among them. Save once it ends.",
        refused: {
          hq_project: "Mate's own project is not changed from here.",
        },
      }),
    markRestartsWritten: async (projectId, id) => {
      const answer = await authorized(
        `/api/projects/${encodeURIComponent(projectId)}/restarts/${encodeURIComponent(id)}/written`,
        { method: "POST", body: JSON.stringify({}) },
        true,
      );
      if (answer.status === 204) return undefined;
      return Option.getOrUndefined(readOperationBeside(await answer.json()))?.operation;
    },
    markRestartsUnwritten: async (projectId, id) => {
      await authorized(
        `/api/projects/${encodeURIComponent(projectId)}/restarts/${encodeURIComponent(id)}/unwritten`,
        { method: "POST" },
        true,
      );
    },
    startMateRestart: (projectId, start) =>
      startOperation(`/api/projects/${encodeURIComponent(projectId)}/restart`, start, {
        signIn: "Sign in with your Zerops account to restart this Mate.",
        inFlight: "The last change to this Mate is still finishing. Restart it once that ends.",
      }),
    startMatePower: (projectId, verb, start) =>
      startOperation(`/api/projects/${encodeURIComponent(projectId)}/${verb}`, start, {
        signIn: `Sign in with your Zerops account to ${verb} this Mate.`,
        inFlight: "The last change to this Mate is still finishing. Try again once that ends.",
      }),
    startMateRename: (projectId, start) =>
      startOperation(`/api/projects/${encodeURIComponent(projectId)}/rename`, start, {
        signIn: "Sign in with your Zerops account to rename this Mate.",
        inFlight: "The last change to this Mate is still finishing. Rename it once that ends.",
      }),
    startProductionRemoval: (appId, projectId, start) =>
      startOperation(
        `/api/apps/${encodeURIComponent(appId)}/productions/${encodeURIComponent(projectId)}/removal`,
        start,
        {
          signIn: "Sign in with your Zerops account to remove this production.",
          inFlight: "Another change on this project is running. Remove Production once it ends.",
        },
      ),
    startStageRemoval: (appId, name, start) =>
      startOperation(
        `/api/apps/${encodeURIComponent(appId)}/environments/${encodeURIComponent(name)}/removal`,
        start,
        {
          signIn: "Sign in with your Zerops account to remove this Stage.",
          inFlight: "Another change on this project is running. Remove the Stage once it ends.",
          heldChanged:
            "This Stage changed since you opened it. Read what goes again, then remove it.",
        },
      ),
    deletionPlan: async (appId, choices, signal) =>
      Option.getOrThrowWith(
        readDeletionPlan(
          await (
            await authorized(`/api/apps/${encodeURIComponent(appId)}/deletion/plan`, {
              method: "POST",
              body: JSON.stringify({ choices }),
              ...(signal === undefined ? {} : { signal }),
            })
          ).json(),
          appId,
        ),
        unreadable("what this deletion would do"),
      ),
    startAppDeletion: (appId, start) =>
      startWithCommit(`/api/apps/${encodeURIComponent(appId)}/deletion`, start, {
        signIn: "Sign in with your Zerops account to delete this project.",
        inFlight: "Another change on this project is running. Delete the project once it ends.",
        ...DELETION_CHANGED,
      }),
    startEnvironment: (appId, start) =>
      startOperation(`/api/apps/${encodeURIComponent(appId)}/environments`, start, {
        signIn: "Sign in with your Zerops account to set this up.",
        inFlight: ENVIRONMENT_IN_FLIGHT,
      }),
    startDeployKey: (appId, name, start) =>
      startOperation(
        `/api/apps/${encodeURIComponent(appId)}/environments/${encodeURIComponent(name)}/deploy-key`,
        start,
        {
          signIn: "Sign in with your Zerops account to set up its deploy key.",
          inFlight: ENVIRONMENT_IN_FLIGHT,
        },
      ),
    startPutLive: (appId, start) =>
      startOperation(`/api/apps/${encodeURIComponent(appId)}/put-live`, start, {
        signIn: "Sign in with your Zerops account to put it live.",
        inFlight: ENVIRONMENT_IN_FLIGHT,
        refused: {
          production_exists: "This project has a production already.",
          nothing_merged: "Merge a code change before putting this project live.",
          setup_not_merged: "Waits for this project's setup to be merged into main.",
        },
      }),
    startProjectMove: (projectId, start) =>
      startOperation(`/api/projects/${encodeURIComponent(projectId)}/move`, start, {
        signIn: "Sign in with your Zerops account to move this.",
        inFlight: "The last change here is still finishing. Move it once that ends.",
        heldChanged:
          "It was moved elsewhere since you opened this. Close this and open Move again to see where it is now.",
        refused: {
          production_effect_approval_required:
            "A project becomes a production only through an approved release, never by a move.",
        },
      }),
    startAppRename: (appId, start) =>
      startOperation(`/api/apps/${encodeURIComponent(appId)}/rename`, start, {
        signIn: "Sign in with your Zerops account to rename this project.",
        inFlight: "The last change to this project is still finishing. Rename it once that ends.",
      }),
    startAccessChanges: async (changes) =>
      readStartedAccessChanges(
        await authorized(
          "/api/access-changes",
          { method: "POST", body: JSON.stringify(await withAccess({ changes }, true)) },
          true,
        ),
      ),
    deleteAccessChange: async (id) => {
      await authorized(`/api/access-changes/${encodeURIComponent(id)}`, { method: "DELETE" }, true);
    },
    deleteBirth: async (birthId, start) => {
      await authorized(
        `/api/births/${encodeURIComponent(birthId)}`,
        { method: "DELETE", body: JSON.stringify(await withAccess(start, true)) },
        true,
      );
    },
    acknowledgeBirthDeletion: async (id) => {
      await authorized(
        `/api/birth-deletions/${encodeURIComponent(id)}`,
        { method: "DELETE" },
        true,
      );
    },
    handOver: (projectId, start) =>
      startOperation(`/api/mates/${encodeURIComponent(projectId)}/hand-over`, start, {
        signIn: "Sign in with your Zerops account to hand this Mate over.",
        inFlight: "The last change to this Mate is still finishing. Hand it over once that ends.",
      }),
    redeploy: async (appId, environment, deploy) =>
      (
        await readDeploys(
          await authorized(
            `${environmentPath(appId, environment)}/redeploy`,
            { method: "POST", body: JSON.stringify(deploy) },
            true,
          ),
        )
      ).deploys,
    addService: async (appId, environment, added) =>
      (
        await readDeploys(
          await authorized(
            `${environmentPath(appId, environment)}/services`,
            { method: "POST", body: JSON.stringify(added) },
            true,
          ),
        )
      ).deploys,
    savePersonaTemplate: async (id, template) => {
      try {
        return await decoded(
          PersonaTemplate,
          "a persona template",
        )(
          await authorized(
            `/api/persona-templates/${encodeURIComponent(id)}`,
            { method: "PUT", body: JSON.stringify(template) },
            true,
          ),
        );
      } catch (cause) {
        // An answer this version cannot read still followed a write HQ made.
        if (cause instanceof HqError && cause.code === "unreadable") throw uncertain();
        throw cause;
      }
    },
    deletePersonaTemplate: async (id, revision) => {
      await authorized(
        `/api/persona-templates/${encodeURIComponent(id)}?revision=${revision}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    setAutoUpdatePolicy: async (enabled) => {
      // Neither a matching boolean nor a later revision identifies a lost PUT as ours.
      try {
        return await decoded(
          HqAutoUpdatePolicy,
          "automatic Mate updates",
        )(
          await authorized(
            "/api/auto-update",
            { method: "PUT", body: JSON.stringify({ enabled }) },
            true,
          ),
        );
      } catch (cause) {
        if (cause instanceof HqError && cause.code === "unreadable") throw uncertain();
        throw cause;
      }
    },
    gitTargetWrite: async (requestId, intent, candidate) =>
      decoded(
        HqGitOperationReceipt,
        "a Git operation",
      )(
        await authorized(
          `/api/git-targets/${encodeURIComponent(requestId)}`,
          {
            method: "POST",
            body: JSON.stringify({ intent, ...(candidate === undefined ? {} : { candidate }) }),
          },
          true,
        ),
      ),
    gitTargetReceipt: async (requestId, intent) =>
      (
        await decoded(
          Schema.Struct({ receipt: Schema.NullOr(HqGitOperationReceipt) }),
          "a Git operation",
        )(
          await authorized(`/api/git-targets/${encodeURIComponent(requestId)}/receipt`, {
            method: "POST",
            body: JSON.stringify({ intent }),
          }),
        )
      ).receipt,
    updateMate: async (projectId, change) => {
      await authorized(
        `/api/mates/${encodeURIComponent(projectId)}`,
        { method: "PATCH", body: JSON.stringify(change) },
        true,
      );
    },
    setMateAsks: async (projectId, asks) => {
      await authorized(
        `/api/mates/${encodeURIComponent(projectId)}/asks`,
        { method: "PUT", body: JSON.stringify({ asks }) },
        true,
      );
    },
    answerMateServices: async (projectId, answer, asks) => {
      await authorized(
        `/api/mates/${encodeURIComponent(projectId)}/services`,
        { method: "POST", body: JSON.stringify({ answer, asks }) },
        true,
      );
    },
    updateMateStage: async (projectId) => {
      await authorized(
        `/api/mates/${encodeURIComponent(projectId)}/stage-update`,
        { method: "POST", body: "{}" },
        true,
      );
    },
    // A session refusal is the page's answer; never ask for a second exchange.
    operatorExchange: async () =>
      readOperatorExchange(
        await authorized("/api/operator/exchanges", { method: "POST" }, true, false, "no-retry"),
      ),
    webFailure: async (report) => {
      await authorized(
        "/api/web-failure",
        {
          method: "POST",
          body: JSON.stringify({
            kind: report.kind,
            ...(build === undefined ? {} : { build }),
            ...(report.kind === "browser-error"
              ? {
                  source: report.source,
                  name: report.name,
                  place: report.place,
                  route: report.route,
                }
              : { projectId: report.projectId }),
          }),
        },
        true,
        false,
        "existing-once",
      );
    },
    answerKeptGit: async (appId, answer, seen, deletes) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/kept-git`,
        {
          method: "POST",
          body: JSON.stringify(answer === "delete" ? { answer, seen, deletes } : { answer, seen }),
        },
        true,
      );
    },
    changeMetadata: async (link, signal, snapshot = {}) =>
      readChangeMetadata(
        await authorized(
          `${changePath(link)}/metadata${changeQuerySuffix(snapshot)}`,
          signal === undefined ? {} : { signal },
        ),
      ),
    liveWorkPage: async (path, signal) =>
      (await authorized(path, signal === undefined ? {} : { signal })).json(),
    changeCommits: async (link, signal, snapshot = {}) =>
      readChangeCommits(
        await authorized(
          `${changePath(link)}/commits${changeQuerySuffix(snapshot)}`,
          signal === undefined ? {} : { signal },
        ),
      ),
    acceptRevision: (link, request) =>
      changePress(
        link,
        "accept",
        request,
        decodeChangeWrite(AcceptChangeReceipt, "an Acceptance receipt"),
      ),
    stopAutomaticMerge: (link, request) => changePress(link, "not-now", request, readWriteCommit),
    resumeDraftRule: (link, request) => changePress(link, "try-again", request, readWriteCommit),
    stopPreviewBuild: (link, request) =>
      changePress(link, "stop", request, decodeChangeWrite(StopBuildReceipt, "a Stop receipt")),
    rebuildVersion: (link, request) => changePress(link, "rebuild", request, readRebuiltVersion),
    wakePreviews: async (link) => {
      await authorized(`${changePath(link)}/wake`, { method: "POST" }, true, false, "no-retry");
    },
    mergeReviewedChange: (link, request) =>
      "expectedVersion" in request
        ? changePress(
            link,
            "merge",
            request,
            decodeChangeWrite(MergeVersionReceipt, "a Merge receipt"),
          )
        : changePress(link, "merge", request, readMerged),
    askVersionMerge: (link, request) => changePress(link, "merge-ask", request, readMergeAsks),
    takeBackVersionMergeAsk: (link, request) =>
      changePress(link, "merge-ask", request, readMergeAsks, "DELETE"),
    declineVersionMergeAsk: (link, request) =>
      changePress(link, "merge-ask/not-now", request, readMergeAsks),
    sendBack: (link, request) =>
      changePress(
        link,
        "send-back",
        request,
        decodeChangeWrite(SendBackReceipt, "a Send back receipt"),
      ),
    closeReviewedChange: (link, request) =>
      changePress(link, "close", request, decodeChangeWrite(CloseChangeReceipt, "a Drop receipt")),
    picture: async (link, signal) =>
      (
        await authorized(hqPicturePath(link), {
          headers: { Accept: RASTER_CONTENT_TYPES.join(", ") },
          ...(signal === undefined ? {} : { signal }),
        })
      ).blob(),
    setIntake: async (appId, request) =>
      readIntakeView(
        await authorized(
          `/api/apps/${encodeURIComponent(appId)}/intake`,
          { method: "PUT", body: JSON.stringify(request) },
          true,
        ),
      ),
    stopIntake: async (appId, seen) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/intake?${seenQuery(seen)}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    aiKeys: async () => readAiKeys(await authorized("/api/org/ai-keys")),
    tierTags: async (signal) =>
      readTierTags(await authorized("/api/org/tier-tags", signal === undefined ? {} : { signal })),
    setTierTags: async (request) => {
      const response = await authorized(
        "/api/org/tier-tags",
        { method: "PUT", body: JSON.stringify(request) },
        true,
      );
      try {
        return await readTierTags(response);
      } catch {
        // An answer this version cannot read still followed a write HQ made.
        throw uncertain();
      }
    },
    follow: async (level, signal) =>
      readFollow(await authorized(followPath(level), signal === undefined ? {} : { signal })),
    setFollow: async (level, request) => {
      const response = await authorized(
        followPath(level),
        { method: "PUT", body: JSON.stringify(request) },
        true,
      );
      try {
        return await readFollow(response);
      } catch {
        // An answer this version cannot read still followed a write HQ made.
        throw uncertain();
      }
    },
    setStageRule: async (appId, name, value) => {
      const response = await authorized(
        stagePath(appId, name, "follow"),
        { method: "PUT", body: JSON.stringify({ setting: "afterMerge", value }) },
        true,
      );
      try {
        return await readStageRule(response);
      } catch {
        // An answer this version cannot read still followed a write HQ made.
        throw uncertain();
      }
    },
    setStageSource: async (appId, name, branch) => {
      const response = await authorized(
        stagePath(appId, name, "source"),
        { method: "PUT", body: JSON.stringify({ branch }) },
        true,
      );
      try {
        return (await readStageAnswer(response)).stage;
      } catch {
        throw uncertain();
      }
    },
    updateStage: async (appId, name) => {
      const response = await authorized(
        stagePath(appId, name, "stage-update"),
        { method: "POST", body: "{}" },
        true,
      );
      // An answer this version cannot read still followed an Update HQ made.
      return readStageUpdate(response).then(
        ({ rollout }) => rollout,
        () => undefined,
      );
    },
    mateEntries: async (projectId, before, signal) => {
      const query = before === null ? "" : `?before=${encodeURIComponent(before)}`;
      return readMateEntries(
        await authorized(
          `/api/mates/${encodeURIComponent(projectId)}/entries${query}`,
          detailReadInit(signal),
        ),
      );
    },
    activity: async (show, before) => {
      const query = new URLSearchParams({
        ...(show === "people" ? { by: "people" } : {}),
        ...(before === null ? {} : { before }),
      }).toString();
      return readActivity(
        await authorized(query === "" ? "/api/activity" : `/api/activity?${query}`),
      );
    },
    setAiKey: async (provider, request) =>
      readAiKey(
        await authorized(
          `/api/org/ai-keys/${encodeURIComponent(provider)}`,
          {
            method: "PUT",
            body: JSON.stringify(request satisfies HqAiKeyRequest),
          },
          true,
        ),
      ),
    removeAiKey: async (provider, seen) => {
      await authorized(
        `/api/org/ai-keys/${encodeURIComponent(provider)}?${seenQuery(seen)}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    takeOverList: async (userId) => {
      return readTakeOverList(
        await authorized(`/api/members/${encodeURIComponent(userId)}/take-over`, {
          method: "POST",
          body: JSON.stringify(await withAccess({})),
        }),
      );
    },
    takeOver: async (userId, tokenId, start) => {
      const response = await authorized(
        `/api/members/${encodeURIComponent(userId)}/take-over/${encodeURIComponent(tokenId)}`,
        { method: "POST", body: JSON.stringify(await withAccess(start, true)) },
        true,
      );
      // `204`: a token HQ no longer used, deleted; `202`: the operation that replaces one in use.
      return response.status === 204 ? null : readTakeOverStarted(response);
    },
    takeChatLink: async (code) => {
      try {
        return await readChatLink(
          await authorized(
            "/api/chat-links",
            { method: "POST", body: JSON.stringify({ code }) },
            true,
          ),
        );
      } catch (cause) {
        // An answer this version cannot read still followed a link HQ made.
        if (cause instanceof HqError && cause.code === "unreadable") throw uncertain();
        throw cause;
      }
    },
    claimMate: async (projectId) => {
      const answer = await json<{ readonly ownerUserId?: unknown }>(
        await authorized(
          `/api/mates/${encodeURIComponent(projectId)}/owner`,
          { method: "POST", signal: AbortSignal.timeout(MATE_TICKET_TIMEOUT_MS) },
          true,
        ),
      );
      if (typeof answer.ownerUserId !== "string") throw uncertain();
      return { ownerUserId: answer.ownerUserId };
    },
    slack: async () => readSlack(await authorized("/api/org/slack")),
    slackManifest: async () => (await authorized("/api/org/slack/manifest")).json(),
    connectSlack: async (request) =>
      readSlack(
        await authorized(
          "/api/org/slack",
          {
            method: "PUT",
            body: JSON.stringify(request satisfies HqSlackConnectRequest),
          },
          true,
        ),
      ),
    disconnectSlack: async (seen) => {
      await authorized(
        `/api/org/slack?${seenQuery(seen)}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    slackChannels: async () => readSlackChannels(await authorized("/api/org/slack/channels")),
    discord: async () => readDiscord(await authorized("/api/org/discord")),
    connectDiscord: async (request) =>
      readDiscord(
        await authorized(
          "/api/org/discord",
          {
            method: "PUT",
            body: JSON.stringify(request satisfies HqDiscordConnectRequest),
          },
          true,
        ),
      ),
    disconnectDiscord: async (seen) => {
      await authorized(
        `/api/org/discord?${seenQuery(seen)}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    appSlackChannel: async (appId) =>
      readAppChannel(await authorized(`/api/apps/${encodeURIComponent(appId)}/slack`)),
    setAppSlackChannel: async (appId, request) =>
      readChannel(
        await authorized(
          `/api/apps/${encodeURIComponent(appId)}/slack`,
          {
            method: "PUT",
            body: JSON.stringify(request satisfies HqChannelRequest),
          },
          true,
        ),
      ),
    appDiscordChannel: async (appId) =>
      readAppDiscordChannel(await authorized(`/api/apps/${encodeURIComponent(appId)}/discord`)),
    setAppDiscordChannel: async (appId, request) =>
      readDiscordChannel(
        await authorized(
          `/api/apps/${encodeURIComponent(appId)}/discord`,
          {
            method: "PUT",
            body: JSON.stringify(request satisfies HqDiscordChannelRequest),
          },
          true,
        ),
      ),
    stopAppChannel: async (appId, source, seen) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/${source}?${seenQuery(seen)}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    webhooks: async (appId) =>
      (await readWebhooks(await authorized(`/api/apps/${encodeURIComponent(appId)}/webhooks`)))
        .webhooks,
    makeWebhook: async (appId, request) =>
      readWebhook(
        await authorized(
          `/api/apps/${encodeURIComponent(appId)}/webhooks`,
          {
            method: "POST",
            body: JSON.stringify(request satisfies HqWebhookRequest),
          },
          true,
        ),
      ),
    deleteWebhook: async (appId, webhookId) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/webhooks/${encodeURIComponent(webhookId)}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    artifacts: async (appId, signal) =>
      (await readArtifacts(await authorized(artifactsPath(appId), detailReadInit(signal))))
        .artifacts,
    publishArtifact: async (appId, upload) =>
      (
        await readArtifact(
          await authorized(
            artifactsPath(appId),
            { method: "POST", body: artifactForm(upload) },
            true,
          ),
        )
      ).artifact,
    updateArtifact: async (appId, artifactId, upload) =>
      (
        await readArtifact(
          await authorized(
            `${artifactsPath(appId)}/${encodeURIComponent(artifactId)}`,
            { method: "PUT", body: artifactForm(upload) },
            true,
          ),
        )
      ).artifact,
    withdrawArtifact: async (appId, artifactId) => {
      await authorized(
        `${artifactsPath(appId)}/${encodeURIComponent(artifactId)}`,
        { method: "DELETE" },
        true,
      );
    },
    schedules: async (appId) =>
      (await readSchedules(await authorized(`/api/apps/${encodeURIComponent(appId)}/schedules`)))
        .schedules,
    makeSchedule: async (appId, request) =>
      readSchedule(
        await authorized(
          `/api/apps/${encodeURIComponent(appId)}/schedules`,
          {
            method: "POST",
            body: JSON.stringify(request satisfies HqScheduleRequest),
          },
          true,
        ),
      ),
    adoptSchedule: async (appId, scheduleId, basis) =>
      readSchedule(
        await authorized(
          `/api/apps/${encodeURIComponent(appId)}/schedules/${encodeURIComponent(scheduleId)}/adopt`,
          { method: "POST", body: JSON.stringify({ basis }) },
          true,
        ),
      ),
    deleteSchedule: async (appId, scheduleId) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/schedules/${encodeURIComponent(scheduleId)}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    appTasks: async (appId, signal) => {
      const sent = await readAppTasks(
        await authorized(
          `/api/apps/${encodeURIComponent(appId)}/tasks?${HQ_BOARD_READ}`,
          detailReadInit(signal),
        ),
      );
      const { entries, unread } = readTasks(sent.tasks);
      return { tasks: entries, ...(unread.length === 0 ? {} : { unread: unread.length }) };
    },
    appTask: (appId, taskId, signal) =>
      authorized(
        `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}?${HQ_TASK_READ}`,
        detailReadInit(signal),
      )
        .then(readTaskAnswer)
        .then(
          ({ task }) => task,
          (cause: unknown) => {
            // HQ's answer that the application holds no such task, not a failed read.
            if (cause instanceof HqError && cause.reason === "task_not_found") return null;
            throw cause;
          },
        ),
    stopAppTask: async (appId, taskId) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}/stop`,
        { method: "POST", body: JSON.stringify({}) },
        true,
      );
    },
    putTaskPicture: async (appId, picture) => {
      const kept = await readTaskPicture(
        await authorized(
          `/api/apps/${encodeURIComponent(appId)}/tasks/attachments`,
          { method: "POST", body: picture, headers: { "Content-Type": picture.type } },
          true,
        ),
      );
      // The brief names it by HQ's own path, as it answered it; one the spec's pattern does not
      // read would never show.
      const [named] = briefPictures(taskPictureMarkdown(1, kept.path));
      if (named?.path !== kept.path || named.id !== kept.id) throw unreadable("a task's picture")();
      return named;
    },
    putAppTask: async (appId, request) =>
      (
        await readTaskAnswer(
          await authorized(
            `/api/apps/${encodeURIComponent(appId)}/tasks`,
            { method: "POST", body: JSON.stringify(request satisfies HqPutTaskRequest) },
            true,
          ),
        )
      ).task,
    planAppTasks: async (appId, request) =>
      (
        await readPlanAnswer(
          await authorized(
            `/api/apps/${encodeURIComponent(appId)}/tasks/plan`,
            { method: "POST", body: JSON.stringify(request satisfies HqPlanTasksRequest) },
            true,
          ),
        )
      ).tasks,
    dropAppTaskNeed: async (appId, taskId, neededId) =>
      (
        await readTaskAnswer(
          await authorized(
            `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}/needs/${encodeURIComponent(neededId)}/drop`,
            { method: "POST", body: JSON.stringify({}) },
            true,
          ),
        )
      ).task,
    editAppTask: async (appId, taskId, request) =>
      (
        await readTaskAnswer(
          await authorized(
            `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}`,
            { method: "PATCH", body: JSON.stringify(request satisfies HqEditTaskRequest) },
            true,
          ),
        )
      ).task,
    takeAppTask: async (appId, taskId, request) =>
      (
        await readTaskAnswer(
          await authorized(
            `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}/take`,
            { method: "POST", body: JSON.stringify(request satisfies HqTakeTaskRequest) },
            true,
          ),
        )
      ).task,
    releaseAppTask: async (appId, taskId) =>
      (
        await readTaskAnswer(
          await authorized(
            `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}/release`,
            { method: "POST", body: JSON.stringify({}) },
            true,
          ),
        )
      ).task,
    doneAppTask: async (appId, taskId) =>
      (
        await readTaskAnswer(
          await authorized(
            `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}/done`,
            { method: "POST", body: JSON.stringify({}) },
            true,
          ),
        )
      ).task,
    approveAppTask: async (appId, taskId, wordsMark) =>
      (
        await readTaskAnswer(
          await authorized(
            `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}/approve`,
            { method: "POST", body: JSON.stringify({ wordsMark }) },
            true,
          ),
        )
      ).task,
    dismissAppTask: async (appId, taskId) =>
      (
        await readTaskAnswer(
          await authorized(
            `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}/dismiss`,
            { method: "POST", body: JSON.stringify({}) },
            true,
          ),
        )
      ).task,
    retryAppTask: async (appId, taskId) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}/retry`,
        { method: "POST", body: JSON.stringify({}) },
        true,
      );
    },
    messageAppTask: async (appId, taskId, request) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/tasks/${encodeURIComponent(taskId)}/messages`,
        { method: "POST", body: JSON.stringify(request satisfies HqTaskMessageRequest) },
        true,
        false,
        "no-retry",
      );
    },
    bell: async () => readBell(await authorized("/api/me/bell")),
    keepBellDevice: async (request) =>
      (
        await readBellDevice(
          await authorized(
            "/api/me/bell/devices",
            { method: "PUT", body: JSON.stringify(request satisfies HqBellDeviceRequest) },
            true,
          ),
        )
      ).id,
    forgetBellDevice: async (id) => {
      await authorized(
        `/api/me/bell/devices?id=${encodeURIComponent(id)}`,
        { method: "DELETE" },
        true,
      );
    },
    bellMates: async () => (await readBellMates(await authorized("/api/me/bell/mates"))).mates,
    setBellMate: async (projectId, rings) => {
      await authorized(
        `/api/me/bell/mates/${encodeURIComponent(projectId)}`,
        { method: "PUT", body: JSON.stringify({ rings }) },
        true,
      );
    },
    keepMediaKey: async (whose, provider, request) => {
      await authorized(
        `${mediaKeyPath(whose)}/${provider}`,
        { method: "PUT", body: JSON.stringify(request satisfies HqMediaKeyRequest) },
        true,
      );
    },
    changeMediaKey: async (whose, provider, change) => {
      await authorized(
        `${mediaKeyPath(whose)}/${provider}`,
        { method: "PATCH", body: JSON.stringify(change satisfies HqMediaKeyChange) },
        true,
      );
    },
    removeMediaKey: async (whose, provider, setAt) => {
      await authorized(
        `${mediaKeyPath(whose)}/${provider}?setAt=${encodeURIComponent(setAt)}`,
        { method: "DELETE" },
        true,
      );
    },
    checkMediaKey: async (whose, use, provider) => {
      await authorized(
        whose === "own" ? `/api/media/check?use=${use}` : `/api/org/media-keys/${provider}/check`,
        { method: "POST" },
        true,
      );
    },
    setVoiceLanguage: async (language) => {
      await authorized(
        "/api/voice/language",
        { method: "PUT", body: JSON.stringify({ language }) },
        true,
      );
    },
    askForMedia: async (use, asks) => {
      await authorized(`/api/media/ask?use=${use}`, { method: asks ? "PUT" : "DELETE" }, true);
    },
    mediaNotNow: async () => {
      await authorized("/api/org/media-asks/not-now", { method: "POST" }, true);
    },
    openVoiceCall: async (request) =>
      readVoiceCall(
        await authorized(
          "/api/voice/calls",
          { method: "POST", body: JSON.stringify(request satisfies HqVoiceCallRequest) },
          true,
        ),
      ),
    reportVoiceCall: async (id, report) => {
      await authorized(
        `/api/voice/calls/${encodeURIComponent(id)}/report`,
        // The last one often leaves with its page.
        {
          method: "POST",
          body: JSON.stringify(report satisfies HqVoiceCallReport),
          keepalive: true,
        },
        true,
      );
    },
    madeUsage: async (month) =>
      readMadeUsage(await authorized(`/api/made/usage?month=${encodeURIComponent(month)}`)),
    voiceUsage: async (month) =>
      readVoiceUsage(await authorized(`/api/voice/usage?month=${encodeURIComponent(month)}`)),
    assistantRequest: async (request) =>
      readAssistantRequest(
        await authorized("/api/assistants/requests", {
          method: "POST",
          body: JSON.stringify({ request }),
        }),
      ),
    connectAssistant: async (request, mayAsk) => {
      try {
        return await readAssistantConnected(
          await authorized(
            "/api/assistants",
            { method: "POST", body: JSON.stringify({ request, mayAsk }) },
            true,
          ),
        );
      } catch (cause) {
        // An answer this version cannot read still followed a connection HQ made.
        if (cause instanceof HqError && cause.code === "unreadable") throw uncertain();
        throw cause;
      }
    },
    removeAssistant: async (id) => {
      await authorized(`/api/assistants/${encodeURIComponent(id)}`, { method: "DELETE" }, true);
    },
    setAssistantsAllowed: async (allowed) => {
      await authorized(
        "/api/org/assistants",
        { method: "PUT", body: JSON.stringify({ allowed }) },
        true,
      );
    },
    muteOrganization: async (muted) => {
      await authorized("/api/me/muted", { method: "PUT", body: JSON.stringify({ muted }) }, true);
    },
    taskLimits: async () => {
      try {
        return await readTaskLimits(await authorized("/api/org/task-limits"));
      } catch (cause) {
        if (cause instanceof HqError && cause.taskLimits !== undefined) return cause.taskLimits;
        throw cause;
      }
    },
    setTaskLimits: async (limits) =>
      readTaskLimits(
        await authorized(
          "/api/org/task-limits",
          {
            method: "PUT",
            body: JSON.stringify(limits satisfies HqTaskLimitsRequest),
          },
          true,
        ),
      ),
    github: async (signal) =>
      readGithub(await authorized("/api/org/github", detailReadInit(signal))),
    githubReach: async (repository, signal) =>
      readGithubReach(
        await authorized(
          `/api/org/github/reach?repository=${encodeURIComponent(repository)}`,
          detailReadInit(signal),
        ),
      ),
    githubManifest: async (request) =>
      readGithubManifest(
        await authorized(
          "/api/org/github/manifest",
          {
            method: "POST",
            body: JSON.stringify(request satisfies HqGithubManifestRequest),
          },
          true,
        ),
      ),
    githubForget: async (githubAppId) => {
      await authorized(
        `/api/org/github/apps/${String(githubAppId)}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    githubInstall: async (githubAppId, request) =>
      readGithubInstall(
        await authorized(
          `/api/org/github/apps/${String(githubAppId)}/install`,
          {
            method: "POST",
            body: JSON.stringify(request satisfies HqGithubInstallRequest),
          },
          true,
        ),
      ),
    githubAcceptInstallation: async (installationId) => {
      await authorized(
        `/api/org/github/installations/${encodeURIComponent(installationId)}/accept`,
        { method: "POST", body: JSON.stringify({}) },
        true,
      );
    },
    githubSuspendInstallation: async (installationId) => {
      await authorized(
        `/api/org/github/installations/${encodeURIComponent(installationId)}/suspend`,
        { method: "POST", body: JSON.stringify({}) },
        true,
      );
    },
    githubResumeInstallation: async (installationId) => {
      await authorized(
        `/api/org/github/installations/${encodeURIComponent(installationId)}/resume`,
        { method: "POST", body: JSON.stringify({}) },
        true,
      );
    },
    startConnect: async (appId, repo, request) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/repos/${encodeURIComponent(repo)}/connects`,
        { method: "POST", body: JSON.stringify(request satisfies StartConnectRequest) },
        true,
      );
    },
    startFollows: async (appId, request) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/follows`,
        { method: "POST", body: JSON.stringify(request satisfies StartFollowsRequest) },
        true,
      );
    },
    unfollowRepoUpstream: async (appId, repo, seen) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/repos/${encodeURIComponent(repo)}/upstream?${seenQuery(seen)}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    checkRepoRemote: async (appId, repo, basis) => {
      const query = basis === undefined ? "" : `?basis=${encodeURIComponent(basis)}`;
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/repos/${encodeURIComponent(repo)}/remote/check${query}`,
        { method: "POST", body: JSON.stringify({}) },
        true,
      );
    },
    deleteRepo: async (appId, repo, seen) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/repos/${encodeURIComponent(repo)}?${seenQuery(seen)}`,
        { method: "DELETE", body: JSON.stringify({}) },
        true,
      );
    },
    setRepoCap: async (appId, repo, capGiB) => {
      const response = await authorized(
        `/api/apps/${encodeURIComponent(appId)}/repos/${encodeURIComponent(repo)}/storage`,
        {
          method: "PUT",
          body: JSON.stringify({ capGiB } satisfies HqRepoCapRequest),
        },
        true,
      );
      // HQ took it: an answer this build cannot read leaves where the cap stands unknown.
      try {
        return await decoded(HqRepoStorage, "a repository's storage")(response);
      } catch {
        throw uncertain();
      }
    },
    setMergers: async (appId, people) => {
      const response = await authorized(
        `/api/apps/${encodeURIComponent(appId)}/mergers`,
        {
          method: "PUT",
          body: JSON.stringify({ people } satisfies HqMergersRequest),
        },
        true,
      );
      // HQ took it: an answer this build cannot read leaves who merges unknown.
      try {
        return (await decoded(HqMergersAnswer, "who can merge")(response)).mergers;
      } catch {
        throw uncertain();
      }
    },
    setDropDeletesBranch: async (appId, value) => {
      const response = await putAppMode(appId, "drop-deletes-branch", { value });
      try {
        return (
          await decoded(HqDropDeletesBranchAnswer, "what Drop does to the GitHub branch")(response)
        ).dropDeletesBranch;
      } catch {
        throw uncertain();
      }
    },
    setNewWorkStart: async (appId, value) => {
      const response = await putAppMode(appId, "new-work-start", { value });
      try {
        return (await decoded(HqNewWorkStartAnswer, "where new work starts")(response))
          .newWorkStart;
      } catch {
        throw uncertain();
      }
    },
    setOutsideProduction: async (appId, outside) => {
      const request: HqOutsideProductionRequest =
        outside === null ? { outside: false } : { outside: true, address: outside.address };
      const response = await authorized(
        `/api/apps/${encodeURIComponent(appId)}/outside-production`,
        { method: "PUT", body: JSON.stringify(request) },
        true,
      );
      // HQ took it: an answer this build cannot read leaves how production stands unknown.
      try {
        return (await decoded(HqOutsideProductionAnswer, "where production is deployed")(response))
          .outside;
      } catch {
        throw uncertain();
      }
    },
    observeCredential: async (projectId, signal) =>
      decoded(
        ObserveCredential,
        "observe authorization",
      )(
        await authorized(
          `/api/mates/${encodeURIComponent(projectId)}/observe-credential`,
          detailReadInit(signal),
        ),
      ),
    appRepoGovernance: async (appId, signal) => {
      const path = `/api/apps/${encodeURIComponent(appId)}/repos`;
      const entries: RepoGovernanceEntry[] = [];
      let after: string | undefined;
      do {
        const query = after === undefined ? "" : `?after=${encodeURIComponent(after)}`;
        const page = await decoded(
          AppReposGovernance,
          "repository rules",
        )(await authorized(path + query, detailReadInit(signal)));
        for (const { name, remote, mirror } of page.repos) {
          if (remote?.via === "app")
            entries.push({
              name,
              url: remote.url,
              synced: mirror?.syncedAt != null,
              governance: remote.governance ?? null,
            });
        }
        after = page.next;
      } while (after !== undefined);
      return entries;
    },
    serviceDeletion: async (projectId, serviceId) =>
      decoded(
        HqServiceDeletion,
        "whether the service may be deleted",
      )(
        await authorized(
          `/api/projects/${encodeURIComponent(projectId)}/services/${encodeURIComponent(serviceId)}/deletion`,
        ),
      ),
    accessOffers: async (projectId, signal) =>
      decoded(
        HqAccessOffers,
        "access offers",
      )(
        await authorized("/api/access/offers", {
          ...detailReadInit(signal),
          method: "POST",
          body: JSON.stringify(await withAccess({ projectId })),
        }),
      ),
    newProjectAccess: async (appId, kind, signal) =>
      (
        await decoded(
          HqNewProjectAccess,
          "new project access",
        )(
          await authorized(`/api/apps/${encodeURIComponent(appId)}/new-project-access`, {
            ...detailReadInit(signal),
            method: "POST",
            body: JSON.stringify(await withAccess({ kind })),
          }),
        )
      ).access,
    gitStageAccess: async (appId, stageId, signal) =>
      decoded(
        HqGitStageAccess,
        "Git Stage access",
      )(
        await authorized(
          `/api/apps/${encodeURIComponent(appId)}/git-stages/${encodeURIComponent(stageId)}/access`,
          detailReadInit(signal),
        ),
      ),
    readAccessRequests: async (signal) =>
      decoded(
        ReadAccessRequests,
        "read access requests",
      )(await authorized("/api/read-access-requests", detailReadInit(signal))),
    askReadAccess: async (projectId) =>
      decoded(
        ReadAccessRequest,
        "read access request",
      )(
        await authorized(
          "/api/read-access-requests",
          { method: "POST", body: JSON.stringify({ projectId }) },
          true,
        ),
      ),
    askRelease: async (appId, changes, people) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/release/request`,
        { method: "POST", body: JSON.stringify({ changes, people }) },
        true,
      );
    },
    takeBackReleaseAsk: async (appId, at) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/release/request?at=${encodeURIComponent(at)}`,
        { method: "DELETE" },
        true,
      );
    },
    declineReleaseAsks: async (appId, requests) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/release/not-now`,
        { method: "POST", body: JSON.stringify({ requests }) },
        true,
      );
    },
    closeReadAccess: async (id, outcome) => {
      await authorized(
        `/api/read-access-requests/${encodeURIComponent(id)}/close`,
        { method: "POST", body: JSON.stringify({ outcome }) },
        true,
      );
    },
    establishZcpAuthorization: async (projectId, context) =>
      decoded(
        ObserveCredential,
        "observe authorization",
      )(
        await authorized(
          `/api/mates/${encodeURIComponent(projectId)}/zcp-authorization`,
          {
            method: "POST",
            body: JSON.stringify(context.keyHash === undefined ? {} : { keyHash: context.keyHash }),
          },
          true,
        ),
      ),
    gitCredentials: async (appId) =>
      (
        await readGitCredentialList(
          await authorized(`/api/apps/${encodeURIComponent(appId)}/git-credentials`),
        )
      ).credentials,
    issueGitCredential: async (appId) =>
      readGitCredential(
        await authorized(
          `/api/apps/${encodeURIComponent(appId)}/git-credentials`,
          { method: "POST", body: JSON.stringify({}) },
          true,
        ),
      ),
    revokeGitCredential: async (appId, id) => {
      await authorized(
        `/api/apps/${encodeURIComponent(appId)}/git-credentials/${encodeURIComponent(id)}`,
        { method: "DELETE" },
        true,
      );
    },
    gitBrowse: async <R extends GitBrowseRead>(
      read: R,
      appId: string,
      repo: string,
      params: GitBrowseParams<R>,
      signal?: AbortSignal,
    ) =>
      decoded(
        GIT_BROWSE_READS[read].value as Schema.Decoder<GitBrowseValue<R>>,
        "a repository's code",
      )(
        await authorized(
          browsePathOrRefuse(read, appId, repo, params),
          {
            ...(signal === undefined ? {} : { signal }),
            ...(read === "blob" &&
            repo === RECIPE_REPO &&
            "path" in params &&
            params.path === RECIPE_TIER_PATHS.stage
              ? { cache: "no-cache" as const }
              : {}),
          },
          false,
          // A read at its own path is HQ's structure, signed in as any person's read.
          !("path" in GIT_BROWSE_READS[read]),
        ),
      ),
    gitBrowseBytes: async (read, appId, repo, params, signal) => {
      // @effect-diagnostics-next-line globalDate:off -- plain promises: a byte read's age against HQ's deadline.
      const asked = Date.now();
      const response = await authorized(
        browsePathOrRefuse(read, appId, repo, params),
        signal === undefined ? {} : { signal },
        false,
        true,
      );
      const { limit, deadline }: { readonly limit: number; readonly deadline?: number } =
        GIT_BROWSE_READS[read].bytes;
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      const reader = response.body?.getReader();
      try {
        for (;;) {
          const next = await reader?.read();
          if (next === undefined || next.done) break;
          size += next.value.byteLength;
          if (size > limit) {
            // Nothing past the limit is read: letting the body go stops HQ's stream with it.
            void reader?.cancel().catch(() => {});
            throw new HqError({
              kind: "refused",
              code: "too_large",
              status: 413,
              message: `It is larger than ${fileSize(limit)}. Clone the repository instead.`,
            });
          }
          chunks.push(next.value);
        }
      } catch (error) {
        if (error instanceof HqError) throw error;
        // HQ cuts a read at its deadline; a cut past it is that answer, never HQ out of reach.
        // @effect-diagnostics-next-line globalDate:off -- plain promises: a byte read's age against HQ's deadline.
        if (deadline !== undefined && Date.now() - asked >= deadline)
          throw new HqError({
            kind: "refused",
            code: "too_slow",
            message: `It took more than ${String(deadline / 60_000)} minutes. Clone the repository instead.`,
          });
        throw lostAnswer(false, error);
      }
      return new Blob(chunks, { type: heldType(response.headers.get("content-type")) });
    },
    reviewRelease: async (appId, request, signal, prepared) =>
      decoded(
        ReleaseServicePlan,
        "a release's plan",
      )(
        await authorized(`${releasesPath(appId)}/review?${prepared ? "prepared=1&" : ""}basis=1`, {
          ...(signal === undefined ? {} : { signal }),
          method: "POST",
          body: JSON.stringify(request),
        }),
      ),
    // A colleague's release can hold the same tag and commits: a lost answer stays uncertain, and
    // the press sends it again under its request id, which HQ replays.
    release: async (appId, request) =>
      readRelease(
        await authorized(
          releasesPath(appId),
          { method: "POST", body: JSON.stringify(request) },
          true,
        ),
      ),
    releaseSeen: (appId, press) => keptPress(webReleasesPath(appId), press, readReleasePressed),
    rollbackSeen: (appId, tag, press) =>
      keptPress(
        `${webReleasesPath(appId)}/${encodeURIComponent(tag)}/rollback`,
        press,
        readReleasePressed,
      ),
    // HQ makes the tag pending once; a repeat while it is pending is refused `tag_not_refused`.
    pushTagAgain: async (appId, tag, repo) => {
      const response = await authorized(
        `${releasesPath(appId)}/${encodeURIComponent(tag)}/tags/${encodeURIComponent(repo)}/push`,
        { method: "POST" },
        true,
      );
      return decodeChangeWrite(
        PushTagAgainAnswer,
        "a tag pushed again",
      )(response).catch(() => {
        throw uncertain();
      });
    },
    rollbackPlan: async (appId, tag, signal) =>
      decoded(
        RollbackPlan,
        "a rollback's plan",
      )(
        await authorized(
          `${releasesPath(appId)}/${encodeURIComponent(tag)}/rollback`,
          signal === undefined ? {} : { signal },
        ),
      ),
    // A roll back is a new release HQ names, so another roll back to `tag` looks the same: its lost
    // answer stays uncertain, and the press sends it again under its request id, which HQ replays.
    rollback: async (appId, tag, request) =>
      readRelease(
        await authorized(
          `${releasesPath(appId)}/${encodeURIComponent(tag)}/rollback`,
          { method: "POST", body: JSON.stringify(request) },
          true,
        ),
      ),
  };
}
