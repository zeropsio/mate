/**
 * The crew on the Mate engine, wired: what the engine runs for the crew (its owner kind, the
 * handlers of its effects, its crewmates' workspaces) and what the server serves from it (the
 * crew feed and its presses, the crewmates' tools and their thread policy).
 *
 * - **Two halves, one link.** The engine is built first and needs the crew's hooks; the crew's
 *   front needs the running engine. {@link CrewEngineLink} joins them: the hooks wait (briefly,
 *   and only for a crewmate's conversation) for the front the crew completes once it is built.
 * - **A press** is judged at the door first (D6: admission over the logins it reaches, as the
 *   presser), then decided by the crew owner, one writer; its home is read and checked here,
 *   because the decider is pure.
 * - **The feed** is a pure projection of the crew owner's state, a frame per crew commit.
 *
 * @module crew/engine/CrewEngineLayer
 */
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Random from "effect/Random";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Scope from "effect/Scope";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as PubSub from "effect/PubSub";
import * as SubscriptionRef from "effect/SubscriptionRef";
import {
  type ChatAttachment,
  CommandId,
  ConversationId,
  CREW_HOME_PRESSES,
  CrewCommandError,
  agentIdForDriverKind,
  crewIdOfOwner,
  crewOwnerId,
  type CrewCommand,
  type CrewCommandResult,
  type CrewFiles,
  type CrewFilesPut,
  type CrewFilesSaved,
  type CrewLogin,
  type CrewRefusalAbout,
  type CrewRefusalReason,
  type CrewRunFrom,
  type CrewSnapshot,
  type CrewTaskPage,
  type CrewTaskPageInput,
  type Principal,
  type RecordedCrewSeam,
  ThreadId,
  type ZeropsLogin,
} from "@t3tools/contracts";
import { crewLacks, picturesOfCrewCard } from "@t3tools/shared/agentCards";
import type { MateTintId } from "@t3tools/shared/brand";
import { KEPT_PICTURE_ID } from "@t3tools/shared/filePreview";
import { resolvePrimaryConversation } from "@t3tools/shared/primaryConversation";
import { zeropsLoginTitle } from "@t3tools/shared/zeropsAgentAuth";
import {
  CREW_HOME_FILE,
  CREWMATES_FILE,
  crewTints,
  parseCrewHome,
  renderCrewHome,
  validateCrewTopology,
  type CrewDefinition,
  type CrewHomeFile,
  type CrewMemberSpec,
} from "@t3tools/shared/crewHome";

import { ServerConfig } from "../../../config.ts";
import {
  claimMessageAttachments,
  pendingUploadOf,
  releaseClaimedAttachments,
  resolveAttachmentPath,
} from "../../../orchestration/Services/MessageAttachments.ts";
import type { Conversations } from "../../../engine/Conversations.ts";
import { EngineEffectExtensions } from "../../../engine/effects/index.ts";
import { conversationOfThread, MateEngine } from "../../../engine/MateEngine.ts";
import {
  OpenCrewRuns,
  WindowPins,
  WorkspaceUnavailable,
  type WorkspaceSetup,
} from "../../../engine/ports.ts";
import { ProviderInstances } from "../../../spi/providerInstances.ts";
import { ThreadToolPolicyRegistry } from "../../../spi/threadToolPolicy.ts";
import { leaseBranch, unseatedLeases, type CrewSeat } from "../crewLanes.ts";
import { ZeropsCli } from "../../ZeropsCli.ts";
import { engineShellOf } from "../../engineOverview.ts";
import { openDraftOf, ZeropsMateState } from "../../ZeropsMateState.ts";
import { ZeropsAgentAuth } from "../../ZeropsAgentAuth.ts";
import { withLogins, ZeropsLogins } from "../../ZeropsLogins.ts";
import {
  isLeaseRepository,
  ZeropsRepositorySource,
  type ZeropsRepositories,
} from "../../ZeropsRepositorySource.ts";
import {
  turnPrincipalOf,
  ZeropsTurnAdmission,
  type TurnPrincipal,
} from "../../ZeropsTurnAdmission.ts";
import { keptPictureFile } from "../../zcpPictures.ts";
import { crewLane } from "../CrewDefinition.ts";
import { portsLeftFor, readDeclaredPorts } from "../crewPorts.ts";
import { CrewWorkspace } from "../CrewWorkspace.ts";
import { subscribeUpdateChanges } from "../../../update/subscribeChanges.ts";
import { CrewEngine, type CrewEngineService } from "../CrewEngine.ts";
import { CrewHome, homeWritten, nextCrewId, refusalOf } from "../CrewHome.ts";
import { onChatAccount, plansHeldAsRunBegins } from "./chatAccount.ts";
import { crewActivation } from "./crewActivation.ts";
import { copyHeldOnlyAcquired } from "./copyHeld.ts";
import {
  crewOfVerb,
  crewIdsToRecover,
  recordedCrewIds,
  shownCrewOf,
  takenCrewIds,
  type ShownCrewChoice,
  type VerbCrew,
} from "./crewIds.ts";
import { makeCrewTakenGive } from "./crewTakenGive.ts";
import { crewHomeAccess, writeThenPress } from "./crewWriteApply.ts";
import { parsePieceDiff } from "../crewPieceDiff.ts";
import { CrewIntegration } from "../CrewIntegration.ts";
import { makeOver, type CrewMemoryRecords } from "../CrewMemory.ts";
import { CrewReads } from "../CrewReads.ts";
import { crewCardTool, type CrewStartReads } from "../crewCard.ts";
import { changedCrew, type CrewMateChange } from "../crewMateChange.ts";
import { makeRefusedStarts, startGivenIn } from "../crewRefusedStart.ts";
import {
  type CrewPressPrincipal,
  crewPrincipal,
  crewMatePress,
  crewOpenRunLines,
  crewPlanWords,
} from "../crewMateVerbs.ts";
import {
  CrewPictureUnread,
  readCrewPictures,
  BROUGHT_PICTURES,
  ownPicturesIn,
  type CrewPictureFile,
} from "../crewPictures.ts";
import {
  CrewMateHost,
  CrewThreadDirectory,
  CrewToolHost,
  type CrewThreadMember,
  type CrewToolText,
} from "../crewSeams.ts";
import { CrewShell } from "../CrewShell.ts";
import { CrewStoreError, type CrewMemoryRow } from "../CrewStore.ts";
import { CLOSED_SEAM_WORDS, landedSeamWords, sweptSeamWords } from "../crewCards.ts";
import { decideDraft, isStartRefusal, startRefusalAbout, startRefusalWords } from "../crewDraft.ts";
import type { CrewEffectValues, CrewInput, CrewPieceHead, HostRead, LandTree } from "./command.ts";
import { CrewDeliveryContext, type CrewDeliveryContextShape } from "./CrewDeliveryContext.ts";
import { CrewPlatformProcesses } from "../crewDeployState.ts";
import { CrewInputUnrecorded, observeCrew } from "./CrewObserver.ts";
import { endedCopiesOf, isRemoval, makeCopyHolds, removalAsk } from "./copyHolds.ts";
import { lookAtUnreadCopies } from "./copyLook.ts";
import { copyReads, sweepHostGone } from "./effects/sweep.ts";
import { crewDomain, crewRefusalOf, type CrewAccepted } from "./CrewOwner.ts";
import { makeEngineCrewDirectory } from "./crewEngineDirectory.ts";
import { crewMoves, landsMoves } from "./crewFeed.ts";
import { CrewWorkspaceDirectory } from "./CrewWorkspaceDirectory.ts";
import { retainedCopy, wrongCaller, removedCrew } from "./decide.copies.ts";
import { crewPressKey, pressOnce, type CrewPressKey } from "./crewPressOnce.ts";
import { crewmatesMoved, doorLogins, filesDoorLogins } from "./decide.home.ts";
import {
  handOver,
  heldBoardTasks,
  isDraftRow,
  pieceLandings,
  pieceTasks,
  treeOffMain,
  type LandsRead,
} from "./decide.run.ts";
import { makeCrewEngineEffectHandlers } from "./CrewEffectBridge.ts";
import { planUsageReadings } from "./planUsage.ts";
import { type BoardGiving, placedFrom } from "./placedFrom.ts";
import {
  crewFrameContent,
  crewSnapshotOf,
  crewTaskPage,
  nextCrewFrame,
  type CrewView,
} from "./project.ts";
import { landingsToRead } from "./shipReads.ts";
import { crewEngineUpdateFacts } from "./updateIdle.ts";
import {
  upNextKey,
  crewOfConversation,
  DEFAULT_CREW_TIMING,
  holdsAsk,
  isAtWork,
  runningRun,
  isOpenTask,
  mateAsksOf,
  crewmateConversationId,
  leadOf,
  membersInOrder,
  refusalsOf,
  runOn,
  seatOf,
  diffSourceOf,
  type CrewState,
  type MemberRecord,
  copyBeingRemoved,
  isCopyUnread,
  keepsCopy,
} from "./state.ts";

/** A press the Mate's own tool made: the conversation it came from, and the pictures kept with its words. */
interface MateSays {
  readonly from: ConversationId;
  readonly shown?: ReadonlyArray<ChatAttachment>;
}

/** The press starts a run now, or waits for its turn: a start, and a new crew's first run. */
const startsRun = (press: CrewCommand): boolean =>
  press._tag === "start" || (press._tag === "apply" && press.start !== undefined);

/** The crew-run card a start comes from: its key; none for a start no card made. */
const startAsk = (press: CrewCommand): string | undefined =>
  press._tag === "start" ? press.ask : press._tag === "apply" ? press.start?.ask : undefined;

/** The conversation a start's goal goes to: the lead's, or the one a crew made now gives it. */
const leadConversation = (
  state: CrewState,
  crewId: string,
  made: CrewDefinition | undefined,
): ConversationId | undefined => {
  const lead = made?.members.find((member) => member.kind === "lead");
  return (
    leadOf(state)?.conversationId ??
    (lead === undefined
      ? undefined
      : ConversationId.make(crewmateConversationId(crewId, lead.handle, 1)))
  );
};

/** A record's words: a long answer's whole text as it is, any other in its item's JSON. */
const wordsOfRecord = (record: { readonly text: string; readonly plain?: true }): string => {
  if (record.plain === true) return record.text;
  return Option.match(decodeSaid(record.text), { onNone: () => "", onSome: ({ text }) => text });
};
const decodeSaid = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ text: Schema.String })),
);

/* ------------------------------------------------------------ the link */

/**
 * A crew's epoch: when its log's first event was written. Clients order revisions by it first, so
 * a failed read fails: a stand-in 0 would rank every newer revision below one a client holds.
 */
export const crewEpochOf = (sql: SqlClient.SqlClient, ownerId: string) =>
  sql<{ readonly at: number }>`
    SELECT at FROM engine_event WHERE conversation_id = ${ownerId} AND seq = 1
  `.pipe(Effect.map((rows) => rows[0]?.at ?? 0));

/**
 * The epoch a crew's frames carry at its log's head: none (0) while the log is empty, else its
 * first event's time, read again until it is written. A crew born while the Mate runs has its
 * front made before its first event, and keeps no stand-in 0 once it has one.
 */
export const crewEpochReader = (sql: SqlClient.SqlClient, ownerId: string) =>
  Effect.map(
    Effect.flatMap(crewEpochOf(sql, ownerId), (first) => Ref.make(first)),
    (known) => (headSeq: number) =>
      Effect.gen(function* () {
        if (headSeq === 0) return 0;
        const epoch = yield* Ref.get(known);
        if (epoch !== 0) return epoch;
        const read = yield* crewEpochOf(sql, ownerId);
        yield* Ref.set(known, read);
        return read;
      }),
  );

/** What the crew's front answers the engine's hooks once it runs. */
export interface CrewFront {
  /** A crewmate's conversation's workspace; none for any other. */
  readonly workspaceOf: (
    conversationId: ConversationId,
  ) => Effect.Effect<Option.Option<WorkspaceSetup>>;
  readonly seed: CrewDeliveryContextShape["seed"];
  readonly agentOf: CrewDeliveryContextShape["agentOf"];
  readonly acquireCopy: CrewDeliveryContextShape["acquireCopy"];
  readonly mateCopies: CrewDeliveryContextShape["mateCopies"];
  /** The cards in a conversation that live runs of the Mate's crews were started from. */
  readonly cardItemsIn: (conversationId: ConversationId) => Effect.Effect<ReadonlyArray<string>>;
  /** The Mate's crews' open runs as a run of a conversation hears them (`OpenCrewRuns`). */
  readonly openRunsFor: (conversationId: ConversationId) => Effect.Effect<ReadonlyArray<string>>;
}

/** The engine's hooks and the crew's front, joined once the front is built. */
export class CrewEngineLink extends Context.Service<CrewEngineLink, Deferred.Deferred<CrewFront>>()(
  "t3/zerops/crew/engine/CrewEngineLayer/CrewEngineLink",
) {}

export const crewEngineLinkLayer = Layer.effect(CrewEngineLink, Deferred.make<CrewFront>());

/** A crewmate's conversation is named by its crew: `crew-<crew>-<handle>-<n>`. */
const isCrewmateConversation = (conversationId: string): boolean =>
  conversationId.startsWith("crew-");

/** How long a crewmate's session waits for the crew's front at boot. */
const FRONT_WAIT = "30 seconds";

/** A seam's words, where the seam alone says them; a save's are the client's. */
const seamWordsOf = (seam: RecordedCrewSeam): string | null => {
  switch (seam.seam) {
    case "landed":
      return landedSeamWords(seam.commit);
    case "closed":
      return CLOSED_SEAM_WORDS;
    case "swept":
      return sweptSeamWords(seam.branch, seam.commit, seam.paths);
    default:
      return null;
  }
};

/**
 * Where a conversation works, as the crew tells it: none for a conversation not a crewmate's; a
 * crewmate's in the workspace its crew names. A crewmate's that its crew cannot place now (its copy
 * unread, its crewmate unknown, the crew not started) fails, so its session opens nowhere else.
 */
export const crewWorkspaceOf =
  (
    front: Effect.Effect<
      Option.Option<{
        readonly workspaceOf: (
          conversationId: ConversationId,
        ) => Effect.Effect<Option.Option<WorkspaceSetup>>;
      }>
    >,
  ) =>
  (
    conversationId: ConversationId,
  ): Effect.Effect<Option.Option<WorkspaceSetup>, WorkspaceUnavailable> =>
    isCrewmateConversation(conversationId)
      ? Effect.flatMap(front, (found) =>
          Option.isSome(found)
            ? found.value.workspaceOf(conversationId)
            : Effect.succeed(Option.none<WorkspaceSetup>()),
        ).pipe(
          Effect.flatMap((workspace) =>
            Option.isSome(workspace)
              ? Effect.succeed(workspace)
              : Effect.fail(
                  new WorkspaceUnavailable({
                    message: "The crewmate's copy cannot be read now.",
                  }),
                ),
          ),
        )
      : Effect.succeed(Option.none());

/**
 * The crew's hooks under the engine: its owner kind, its effects' handlers (with deliveries told
 * to the engine's own conversations) and its crewmates' workspaces.
 */
export const crewEngineHooksLayer = Layer.effectContext(
  Effect.gen(function* () {
    const link = yield* CrewEngineLink;
    const services =
      yield* Effect.context<
        Exclude<
          Effect.Services<typeof makeCrewEngineEffectHandlers>,
          Conversations | CrewDeliveryContext
        >
      >();
    const front = Deferred.await(link).pipe(Effect.timeoutOption(FRONT_WAIT));
    const hqState = yield* ZeropsMateState;
    const frontNow = Effect.flatMap(Deferred.isDone(link), (done) =>
      done
        ? Effect.map(Deferred.await(link), Option.some)
        : Effect.succeed(Option.none<CrewFront>()),
    );
    const context: CrewDeliveryContextShape = {
      seed: (input) =>
        Effect.flatMap(front, (found) =>
          Option.isSome(found) ? found.value.seed(input) : Effect.succeed(null),
        ),
      agentOf: (ask) =>
        Effect.flatMap(front, (found) =>
          Option.isSome(found) ? found.value.agentOf(ask) : Effect.succeed(undefined),
        ),
      // A copy asked before the front is up is not had: its row says so, and Rebuild asks again.
      acquireCopy: (input) =>
        Effect.flatMap(front, (found) =>
          Option.isSome(found)
            ? found.value.acquireCopy(input)
            : Effect.succeed<CrewEffectValues["crew.copy.acquire"]>({
                _tag: "failed",
                detail: "the crew was not up yet",
              }),
        ),
      // Copies asked before the front is up are none: the next landing asks again.
      mateCopies: (branch) =>
        Effect.flatMap(front, (found) =>
          Option.isSome(found) ? found.value.mateCopies(branch) : Effect.succeed([]),
        ),
      draftOf: (number) => Effect.map(hqState.current, (state) => openDraftOf(state, number)),
      seamWords: seamWordsOf,
    };
    const extensions = makeCrewEngineEffectHandlers.pipe(
      Effect.provideService(CrewDeliveryContext, context),
      Effect.provide(services),
    );
    // Its owner kind is registered beside the work owner's (`zeropsFeedsLayer.ts`).
    return Context.make(EngineEffectExtensions, extensions).pipe(
      // Read without waiting: a front not up yet fails the open, which the worker tries again
      // later rather than holding its fiber.
      Context.add(CrewWorkspaceDirectory, { workspaceOf: crewWorkspaceOf(frontNow) }),
      // A window read before the front is up pins nothing: the next read does.
      Context.add(WindowPins, {
        itemsIn: (conversationId) =>
          Effect.flatMap(frontNow, (found) =>
            Option.isSome(found) ? found.value.cardItemsIn(conversationId) : Effect.succeed([]),
          ),
      }),
      // A run prepared before the front is up hears no crew: the next one does.
      Context.add(OpenCrewRuns, {
        read: (conversationId) =>
          Effect.flatMap(frontNow, (found) =>
            Option.isSome(found) ? found.value.openRunsFor(conversationId) : Effect.succeed([]),
          ),
      }),
    );
  }),
);

/* ------------------------------------------------------------ the front */

const refuse = (
  reason: CrewRefusalReason,
  detail: string | null = null,
  what?: CrewRefusalAbout["what"],
) => new CrewCommandError({ reason, detail, ...(what === undefined ? {} : { about: { what } }) });

/** A pool writer's copy refused: in the crew's words, or none, a failure's own kept for diagnosis. */
const copyRefused = (error: {
  readonly _tag: string;
  readonly message: string;
  readonly detail?: string | null | undefined;
}): Extract<CrewEffectValues["crew.copy.acquire"], { readonly _tag: "failed" }> =>
  error._tag === "CrewCommandError" && typeof error.detail === "string"
    ? { _tag: "failed", detail: error.detail }
    : { _tag: "failed", detail: "", reason: error.message };

/**
 * Each crewmate's tint at Apply (`crewTints`): its own, else the one it wore, else the first a
 * crewmate of this crew does not wear, never its Mate's.
 */
/** A dev service that answered nothing of what shipped. */
const NOTHING_READ = { read: new Set<string>(), shipped: new Map<string, string>() } as const;

const withTints = (
  members: ReadonlyArray<CrewMemberSpec>,
  previous: CrewState,
  mateTint: MateTintId | undefined,
): ReadonlyArray<CrewMemberSpec> => {
  const tints = crewTints(
    members.map((member) => ({
      handle: member.handle,
      tint: member.tint ?? previous.members[member.handle]?.tint,
    })),
    mateTint,
  );
  return members.map((member) => ({ ...member, tint: tints.get(member.handle)! }));
};

/** What installs the crew's thread policies for the scope it runs in (`installCrewThreadPolicy`). */
export type EngineCrewPolicyInstaller = Effect.Effect<
  void,
  never,
  Scope.Scope | CrewThreadDirectory | CrewToolHost | CrewMateHost | ThreadToolPolicyRegistry
>;

/** The Draft a start names. */
const draftOf = (press: CrewCommand) =>
  press._tag === "start" ? press.draft : press._tag === "apply" ? press.start?.draft : undefined;

const PRESS_READS: ReadonlySet<CrewCommand["_tag"]> = new Set([]);

/** The crew's front on the engine: the feed, the presses, the tools and the policy. */
const makeEngineCrew = (installer: EngineCrewPolicyInstaller) =>
  Effect.gen(function* () {
    const engine = yield* MateEngine;
    const link = yield* CrewEngineLink;
    const found = engine.owner(crewDomain);
    if (Option.isNone(found)) {
      return yield* Effect.die(new Error("the Mate engine hosts no crew on this Mate"));
    }
    const door = found.value;
    const sql = yield* SqlClient.SqlClient;
    const config = yield* ServerConfig;
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const home = yield* CrewHome;
    const shell = yield* CrewShell;
    const workspace = yield* CrewWorkspace;
    const reads = yield* CrewReads;
    const integration = yield* CrewIntegration;
    const cli = yield* ZeropsCli;
    const copyHolds = yield* makeCopyHolds;
    const hqState = yield* ZeropsMateState;
    // The crew's words for HQ's silence are `null`: HQ unreachable.
    const mateChanges = Effect.map(hqState.current, (state) => state?.changes ?? null);
    const repositories = yield* ZeropsRepositorySource;
    const instances = yield* ProviderInstances;
    const admission = yield* ZeropsTurnAdmission;
    const logins = yield* ZeropsLogins;
    const agentAuth = yield* ZeropsAgentAuth;
    const policies = yield* ThreadToolPolicyRegistry;
    const platform = yield* CrewPlatformProcesses;
    const scope = yield* Effect.scope;

    /* ------------------------------------------------------- the Mate's crews */

    /** Membership changes share the crews' homes and `crewmates.yaml`; other presses still run. */
    const homeWrites = yield* Semaphore.make(1);
    /** A start and a crew's turn coming are judged one at a time: a Mate's crews work in turn. */
    const startGate = yield* Semaphore.make(1);
    /** The crews the engine has a record of (`recordedCrewIds`): applied once, removed or not. */
    const recordedIds = recordedCrewIds.pipe(
      Effect.provideService(SqlClient.SqlClient, sql),
      Effect.orDie,
    );
    const recoverIds = crewIdsToRecover.pipe(
      Effect.provideService(SqlClient.SqlClient, sql),
      Effect.orDie,
    );
    /** Every crew id the Mate has used, by the same rule (`takenCrewIds`). */
    const usedCrewIds = Effect.flatMap(home.list, (homes) =>
      takenCrewIds(homes).pipe(Effect.provideService(SqlClient.SqlClient, sql), Effect.orDie),
    );
    /** The Mate's crews in their order, each feed naming them all. */
    const crewList = yield* SubscriptionRef.make<ReadonlyArray<string>>([]);
    const fronts = new Map<string, FrontOfOne>();
    /** A crewmate sits in several crews: a change one crew saves reaches the others at rest. */
    const tellOtherCrews = (crewId: string, principal: CrewPressPrincipal): Effect.Effect<void> =>
      Effect.suspend(() =>
        Effect.forEach(
          [...fronts].filter(([id]) => id !== crewId),
          ([, front]) => front.service.takeCrewmates(principal),
          { discard: true },
        ),
      );
    /** The removed crews that still keep a copy, which every crew's frame names. */
    const keptList = yield* SubscriptionRef.make<ReadonlyArray<string>>([]);
    const listKept: Effect.Effect<void> = Effect.gen(function* () {
      const kept: Array<string> = [];
      for (const [id, front] of fronts) if (keepsCopy(yield* front.state)) kept.push(id);
      const now = yield* SubscriptionRef.get(keptList);
      if (now.join() !== kept.join()) yield* SubscriptionRef.set(keptList, kept);
    });
    /** The starts refused on the screen that pressed them, until the Mate's next turn hears them. */
    const refusedStarts = makeRefusedStarts();
    /** How presses for the crew so named ended, which the Mate hears where one is a refused start. */
    const startEnded =
      (presses: ReadonlyArray<CrewCommand>, crew: Effect.Effect<string | null>, taken = false) =>
      (refused: CrewCommandError | null): Effect.Effect<void> => {
        const from = startGivenIn(presses);
        return from === undefined
          ? Effect.void
          : Effect.map(crew, (name) => refusedStarts.ended(from, name, refused, taken));
      };
    const nameOf = (front: FrontOfOne) =>
      Effect.map(front.service.latest, (snapshot) => snapshot.crew?.name ?? null);
    /** The name of the crew whose turn the crews up next wait out (`turnHolder`), for their frames. */
    const turnHeldBy = yield* SubscriptionRef.make<string | undefined>(undefined);
    /** The crewmates' turns the Mate's update holds back, which their frames say. */
    const updateHeld = engine.updateDrain?.held;
    /** Each commit a crew's frame was refreshed for: an update's drain reads its facts again. */
    const updateChanged = yield* PubSub.sliding<void>(1);
    const inventoryChanged = yield* PubSub.unbounded<"refresh" | "writers">();

    const withFiles = <A, E>(
      effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | ServerConfig>,
    ) =>
      effect.pipe(
        Effect.provideService(FileSystem.FileSystem, fileSystem),
        Effect.provideService(Path.Path, path),
        Effect.provideService(ServerConfig, config),
      );

    /** Pictures named by their files, kept for the conversation that reads them. */
    const keepPictures = (
      conversationId: ConversationId,
      named: ReadonlyArray<string>,
      fileOf: (name: string) => CrewPictureFile,
    ) =>
      withFiles(
        readCrewPictures(named, fileOf).pipe(
          Effect.flatMap((pictures) =>
            claimMessageAttachments(conversationId, pictures).pipe(
              Effect.mapError(({ message }) => new CrewPictureUnread({ message })),
            ),
          ),
        ),
      );
    /** A picture the Mate names: a shot zcp keeps for it, or any file of its machine's. */
    const matePicture = (name: string): CrewPictureFile => ({
      path: keptPictureFile(config.cwd, name) ?? path.resolve(config.cwd, name),
    });

    /** Why the pictures a card names can't go with its run, for the Mate that drafts it; none: they can. */
    const unreadPictures = (named: ReadonlyArray<string>) =>
      withFiles(readCrewPictures(named, matePicture)).pipe(
        Effect.match({ onFailure: ({ message }) => message, onSuccess: () => undefined }),
      );

    /**
     * The pictures the card a start was pressed on names, kept for the lead they go to. One gone
     * since the card was drawn holds nobody's start: the run begins without them, and says so in
     * the log.
     */
    const cardPictures = (
      start: { readonly ask?: string; readonly from?: CrewRunFrom },
      lead: ConversationId,
    ) =>
      Effect.gen(function* () {
        const { ask, from } = start;
        if (ask === undefined || from === undefined) return undefined;
        const context = yield* engine.assetContext(ThreadId.make(from.conversationId));
        const records = context === undefined ? [] : yield* context.recordTexts(['"pictures"']);
        const named = records.flatMap((record) =>
          record.words ? picturesOfCrewCard(wordsOfRecord(record), ask) : [],
        );
        return named.length === 0 ? undefined : yield* keepPictures(lead, named, matePicture);
      }).pipe(
        Effect.catch((error) =>
          Effect.logWarning("crew: a card's pictures did not go with its start", {
            error: error.message,
          }).pipe(Effect.as(undefined)),
        ),
      );

    /** One crew's front: its feed, its presses, its tools, its crewmates' workspaces. */
    const makeFront = (crewId: string) =>
      Effect.gen(function* () {
        const ownerId = crewOwnerId(crewId);
        const state = door.state(ownerId).pipe(Effect.orDie);

        const commandId = (kind: string) =>
          Effect.gen(function* () {
            const now = yield* Clock.currentTimeMillis;
            const nonce = yield* Random.nextIntBetween(0, 1_000_000_000);
            return CommandId.make(`crew-${kind}:${now}:${nonce}`);
          });

        const askAs = (input: CrewInput, principal: Principal, id?: string, requestKey?: string) =>
          Effect.gen(function* () {
            let command = input;
            if (input._tag === "Press" && draftOf(input.press) !== undefined) {
              command = { ...input, changes: yield* mateChanges };
            }
            if (
              (input._tag === "Press" && input.press._tag === "finish") ||
              (input._tag === "Tool" && input.call.tool === "finish")
            ) {
              const current = yield* state;
              const run = current.run;
              const tasks =
                run !== null &&
                runningRun(current) !== undefined &&
                (input._tag === "Tool" ||
                  (input.press._tag === "finish" && input.press.runId === run.id))
                  ? pieceTasks(current, run)
                  : [];
              const integrations: CrewPieceHead[] = [];
              for (const [host, landed] of pieceLandings(tasks)) {
                if (host === null) continue;
                const commits = [...landed];
                const head = yield* integration.pieceHead(host, commits);
                if (head !== null) integrations.push({ draft: { host, ...head }, commits });
              }
              command = {
                ...input,
                // The owner matches the run and each host's receipts again when it takes this input.
                finishRead: {
                  runId: run?.id ?? null,
                  integrations,
                },
                ...(run?.draft === undefined ? {} : { changes: yield* mateChanges }),
              };
            }
            const accepted = yield* door.ask({
              commandId: id === undefined ? yield* commandId(input._tag) : CommandId.make(id),
              conversationId: ownerId,
              principal,
              command,
              ...(requestKey === undefined ? {} : { requestKey }),
            });
            return accepted as unknown as CrewAccepted & { readonly duplicate: boolean };
          }).pipe(
            Effect.catchTags({
              CommandRejected: (rejected) => Effect.fail(crewRefusalOf(rejected.rejection)),
            }),
            Effect.catch((failure) =>
              Effect.fail(
                failure._tag === "CrewCommandError" ? failure : refuse("io", failure.message),
              ),
            ),
          );

        const tell = (input: CrewInput, id: string) =>
          door
            .tell({
              commandId: CommandId.make(id),
              conversationId: ownerId,
              principal: { kind: "engine" },
              command: input,
            })
            .pipe(
              Effect.asVoid,
              Effect.catchCause((cause) =>
                Effect.logWarning("crew: an input was not recorded", cause),
              ),
            );

        /** The observer's tell: an input the crew did not take in fails, so its reader stops there. */
        const tellObserved = (input: CrewInput, id: string) =>
          door
            .tell({
              commandId: CommandId.make(id),
              conversationId: ownerId,
              principal: { kind: "engine" },
              command: input,
            })
            .pipe(
              Effect.catchCause((cause) =>
                Effect.fail(new CrewInputUnrecorded({ detail: Cause.pretty(cause) })),
              ),
              Effect.flatMap((result) =>
                result._tag === "Rejected"
                  ? Effect.fail(
                      new CrewInputUnrecorded({
                        detail: result.rejection.detail ?? result.rejection.reason,
                      }),
                    )
                  : Effect.void,
              ),
            );

        /* ------------------------------------------------------- agents and logins */

        const agentOf = (login: string) => instances.agentOf(login);

        const loginOf = (login: string) =>
          Effect.gen(function* () {
            const mateLogin = yield* logins.resolve(login);
            const agent = yield* agentOf(login);
            const agentId = mateLogin?.agent ?? agentIdForDriverKind(agent?.driver);
            return {
              id: login,
              // A Mate login its person gave no name goes by its agent's.
              label:
                mateLogin === undefined
                  ? (agent?.displayName ?? login)
                  : mateLogin.label || zeropsLoginTitle(mateLogin),
              ...(agentId === undefined ? {} : { agent: agentId }),
            } satisfies CrewLogin;
          });

        /* ------------------------------------------------------- hosts */

        /** A host's verified repository: bound by an observation, which a restart forgets. */
        const repositoryOf = (host: string) => Effect.option(shell.repository(host));

        /** Service mounts and only the leases held for recorded crew writers. */
        const devServicesOf = (
          listed: ZeropsRepositories,
          current: CrewState,
        ): ZeropsRepositories =>
          listed._tag === "available"
            ? {
                ...listed,
                repositories: listed.repositories.filter(
                  (repo) =>
                    !isLeaseRepository(repo) ||
                    current.order.some((handle) => {
                      const member = current.members[handle];
                      return member?.pool != null && member.host === repo.host;
                    }),
                ),
              }
            : listed;
        const listServices = Effect.map(
          Effect.all([repositories.list, state]),
          ([listed, current]) => devServicesOf(listed, current),
        );
        const refreshServices = Effect.map(
          Effect.all([repositories.refresh, state]),
          ([listed, current]) => devServicesOf(listed, current),
        );

        const devHosts = yield* SubscriptionRef.make<Readonly<Record<string, boolean | null>>>({});

        const recordDevHosts = (
          mounted: ReadonlyArray<string>,
          databases: ReadonlyMap<string, boolean>,
        ) =>
          SubscriptionRef.update(devHosts, (known) =>
            Object.fromEntries(
              mounted.map((host) => [host, databases.get(host) ?? known[host] ?? null]),
            ),
          );

        const verify = (writers: ReadonlyArray<{ readonly host?: string | null }>) =>
          Effect.gen(function* () {
            const problems: string[] = [];
            for (const writer of writers) {
              const { host } = writer;
              if (host == null) continue;
              const refused = yield* shell.repository(host).pipe(
                Effect.match({
                  onFailure: (error) => error.detail,
                  onSuccess: () => undefined,
                }),
              );
              if (refused === undefined) continue;
              // The person reads what didn't happen; why is the observer's, for diagnosis.
              yield* Effect.logWarning("Mate crew: a writer's service could not be verified", {
                host,
                reason: refused,
              });
              problems.push(`Mate can't reach ${host}'s code right now. Try again in a moment.`);
            }
            return problems;
          });

        const listDevHosts = Effect.gen(function* () {
          const listed = yield* listServices;
          if (listed._tag === "available") {
            yield* recordDevHosts(
              listed.repositories.map((repository) => repository.host),
              new Map(),
            );
          }
        });

        /** Each mounted dev service asked, through the shell that verifies it, whether it reaches a database. */
        const probeDevHosts = Effect.gen(function* () {
          const listed = yield* refreshServices;
          if (listed._tag !== "available") return;
          const databases = new Map<string, boolean>();
          for (const repository of listed.repositories) {
            const reaches = yield* Effect.option(reads.reachesDatabase(repository.host));
            if (Option.isSome(reaches)) databases.set(repository.host, reaches.value);
          }
          yield* recordDevHosts(
            listed.repositories.map((repository) => repository.host),
            databases,
          );
        });

        /* ------------------------------------------------------- memory */

        const storeError = (operation: string) => (cause: unknown) =>
          new CrewStoreError({ operation, kind: "sql", cause });

        const memoryRecords: CrewMemoryRecords = {
          entries: (_crew, handle) =>
            sql<{
              readonly entry_id: string;
              readonly kind: string;
              readonly topic: string | null;
              readonly text: string;
              readonly paths_json: string;
              readonly verified_at: string | null;
              readonly from_assignment: string | null;
              readonly updated_at: string;
            }>`
          SELECT entry_id, kind, topic, text, paths_json, verified_at, from_assignment, updated_at
          FROM engine_crew_memory WHERE owner_id = ${ownerId} AND handle = ${handle}
          ORDER BY CAST(substr(entry_id, 2) AS INTEGER), entry_id
        `.pipe(
              Effect.map((rows) =>
                rows.map((row): CrewMemoryRow => ({
                  crew: crewId,
                  member: handle,
                  id: row.entry_id,
                  kind: row.kind as CrewMemoryRow["kind"],
                  topic: row.topic,
                  text: row.text,
                  paths: JSON.parse(row.paths_json) as ReadonlyArray<string>,
                  verifiedAt: row.verified_at,
                  fromAssignment: row.from_assignment,
                  updatedAt: row.updated_at,
                })),
              ),
              Effect.mapError(storeError("crewMemory")),
            ),
          write: (member, change) =>
            change.kind === "none"
              ? Effect.void
              : askAs(
                  {
                    _tag: "Tool",
                    handle: member.handle,
                    runId: null,
                    call: { tool: "memory", op: change },
                  },
                  { kind: "engine" },
                ).pipe(Effect.asVoid, Effect.mapError(storeError("crewMemoryWrite"))),
          seq: () => Effect.map(state, (current) => current.headSeq),
        };
        const memory = yield* makeOver(memoryRecords);

        const memoryCounts = Effect.gen(function* () {
          const rows = yield* sql<{ readonly handle: string; readonly kind: string }>`
        SELECT handle, kind FROM engine_crew_memory WHERE owner_id = ${ownerId}
      `.pipe(Effect.orElseSucceed(() => []));
          const counts: Record<string, { entries: number; unfiled: number }> = {};
          for (const row of rows) {
            const count = (counts[row.handle] ??= { entries: 0, unfiled: 0 });
            if (row.kind === "unfiled") count.unfiled += 1;
            else count.entries += 1;
          }
          return counts;
        });

        /* ------------------------------------------------------- directory and tools */

        /** The conversation's own pictures: the shots of these it took, and all it was given. */
        const ownPictures = (conversationId: ConversationId, named: ReadonlyArray<string>) =>
          Effect.gen(function* () {
            const shots = named.filter((name) => KEPT_PICTURE_ID.test(name));
            const context = yield* engine.assetContext(ThreadId.make(conversationId));
            const records =
              context === undefined ? [] : yield* context.recordTexts([...shots, BROUGHT_PICTURES]);
            return ownPicturesIn(records, shots, (attachment) =>
              resolveAttachmentPath({ attachmentsDir: config.attachmentsDir, attachment }),
            );
          }).pipe(
            Effect.mapError(
              () =>
                new CrewPictureUnread({
                  message:
                    "your pictures can't be read right now. Try again in a moment, or name a picture by its file.",
                }),
            ),
          );
        const { directory, toolHost, memberOfConversation, sessionPacket } =
          makeEngineCrewDirectory({
            state,
            generation: engine.generation,
            repositoryOf,
            agentOf,
            mateCopies,
            mateOrigin: config.zerops?.publicOrigin,
            workspaceRoot: config.cwd,
            ask: askAs,
            memory,
            reads,
            keepPictures,
            ownPictures,
          });

        /* ------------------------------------------------------- the feed */

        const landsRead = yield* SubscriptionRef.make(Option.none<LandsRead>());
        // Unread, refused as the crew's state is: never a stand-in epoch.
        const epochOf = yield* crewEpochReader(sql, ownerId).pipe(Effect.orDie);

        /**
         * The trees the writers' dev services hold and the Mate's changes, read now
         * and kept as the crew's last read: its snapshot says where a start would land
         * (`landsVerdict`) by them, as the start press does. Read at each start, as a feed opens,
         * as each run of the Mate's own ends (`landsMoves`) and when a surface saying a dev service
         * is off main asks (`landing`). A dev service whose tree could not be read now is judged by
         * its last read (Apply's).
         */
        const readLands = (
          writers: ReadonlyArray<{
            readonly kind: string;
            readonly host: string | null;
            readonly pool: string | null;
          }>,
        ) =>
          Effect.gen(function* () {
            const trees: Record<string, LandTree> = {};
            for (const { kind, host, pool } of writers) {
              if (kind !== "writer" || host === null || pool !== null || host in trees) continue;
              const read = yield* Effect.option(reads.integration(host));
              if (Option.isSome(read)) {
                trees[host] = { branch: read.value.branch, settled: read.value.settled };
              }
            }
            const read = { trees, changes: yield* mateChanges };
            yield* SubscriptionRef.set(landsRead, Option.some(read));
            return read;
          });

        const viewOf = (current: CrewState) =>
          Effect.gen(function* () {
            const loginsByHandle: Record<string, CrewLogin> = {};
            for (const member of membersInOrder(current)) {
              loginsByHandle[member.handle] = yield* loginOf(member.login);
            }
            return {
              crews: yield* SubscriptionRef.get(crewList),
              crewsKept: yield* SubscriptionRef.get(keptList),
              nowMs: yield* Clock.currentTimeMillis,
              epoch: yield* epochOf(current.headSeq).pipe(Effect.orDie),
              logins: loginsByHandle,
              devHosts: yield* SubscriptionRef.get(devHosts),
              memory: yield* memoryCounts,
              context: {},
              ...Option.match(yield* SubscriptionRef.get(landsRead), {
                onNone: () => ({}),
                onSome: (lands) => ({ lands }),
              }),
              ...Option.match(
                current.upNext === null
                  ? Option.none<string>()
                  : Option.fromUndefinedOr(yield* SubscriptionRef.get(turnHeldBy)),
                { onNone: () => ({}), onSome: (behind) => ({ behind }) },
              ),
              ...(updateHeld === undefined ? {} : { heldForUpdate: yield* updateHeld.effects }),
            } satisfies CrewView;
          });

        const frameOf = (current: CrewState) =>
          Effect.map(viewOf(current), (view) => crewSnapshotOf(current, view));
        const first = yield* frameOf(yield* state);
        const hub = yield* SubscriptionRef.make<CrewSnapshot>(first);
        /** The frame of the crew's latest commit, its revision too, published or not. */
        const latest = yield* Ref.make<CrewSnapshot>(first);
        /** What in the crew's record still holds an update back; an unreadable record holds it. */
        const updateFacts = Effect.flatMap(state, frameOf).pipe(
          Effect.map(crewEngineUpdateFacts),
          Effect.catchCause(() =>
            Effect.succeed({ idle: false, blockers: ["crew state unreadable"] }),
          ),
        );
        const refresh = Effect.flatMap(state, frameOf).pipe(
          Effect.flatMap((frame) =>
            Effect.flatMap(
              Effect.all([SubscriptionRef.get(hub), Ref.get(latest)]),
              ([current, last]) => {
                const next = nextCrewFrame(current, frame, last);
                return Ref.set(latest, next ?? frame).pipe(
                  Effect.andThen(next === null ? Effect.void : SubscriptionRef.set(hub, next)),
                );
              },
            ),
          ),
        );
        /** The latest frame at once (its revision current), then one per change of what it shows. */
        const frames = Stream.concat(
          Stream.fromEffect(Ref.get(latest)),
          SubscriptionRef.changes(hub),
        ).pipe(Stream.changesWith((a, b) => crewFrameContent(a) === crewFrameContent(b)));
        yield* Stream.mergeAll(
          [
            crewMoves((afterSeq) => door.subscribe(ownerId, afterSeq), (yield* state).headSeq),
            Stream.map(SubscriptionRef.changes(devHosts), () => undefined),
            Stream.map(SubscriptionRef.changes(crewList), () => undefined),
            Stream.map(SubscriptionRef.changes(keptList), () => undefined),
            Stream.map(SubscriptionRef.changes(landsRead), () => undefined),
            Stream.map(SubscriptionRef.changes(turnHeldBy), () => undefined),
            // A crewmate's turn the update holds back, or lets go: its frame says so.
            ...(updateHeld === undefined ? [] : [Stream.map(updateHeld.changes, () => undefined)]),
          ],
          { concurrency: "unbounded" },
        ).pipe(
          Stream.runForEach((moved) =>
            refresh.pipe(
              Effect.andThen(state),
              Effect.flatMap((current) => (current.applied === null ? listKept : Effect.void)),
              Effect.andThen(PubSub.publish(updateChanged, undefined)),
              Effect.andThen(
                moved === undefined || moved === "turn"
                  ? Effect.void
                  : PubSub.publish(inventoryChanged, moved === "writers+turn" ? "writers" : moved),
              ),
              Effect.andThen(
                moved === "turn" || moved === "writers+turn" ? nextCrewsTurn : Effect.void,
              ),
            ),
          ),
          Effect.forkIn(scope),
        );

        /* ------------------------------------------------------- the door */

        const defaultLogin = "claudeAgent";

        const mountedServices = repositories.refresh.pipe(
          Effect.filterOrFail(
            (listed) => listed._tag === "available",
            () => refuse("io", "This Mate's dev services cannot be listed right now."),
          ),
        );

        /** A literal host names a service. Only a writer assigned by its pool may use a lease alias. */
        const checkHosts = (
          definition: CrewDefinition,
          listed: Extract<ZeropsRepositories, { _tag: "available" }>,
        ) =>
          Effect.gen(function* () {
            const hosts = new Set<string>();
            const databaseHosts: string[] = [];
            for (const member of definition.members) {
              if (member.host === undefined) continue;
              const repo = listed.repositories.find((repo) => repo.host === member.host);
              if (repo && isLeaseRepository(repo) && member.pool === undefined) {
                return yield* refuse(
                  "invalid-definition",
                  `${member.handle}'s host ${member.host} is a lease. Name a dev service or a pool for its own copy.`,
                );
              }
              hosts.add(member.host);
            }
            const problems = yield* verify(definition.members);
            if (problems.length > 0)
              return yield* refuse("invalid-definition", problems.join("\n"));
            for (const host of hosts) {
              // Not known now refuses the definition: a guess would judge its topology wrongly.
              const reaches = yield* reads
                .reachesDatabase(host)
                .pipe(
                  Effect.mapError(() =>
                    refuse(
                      "io",
                      `Mate cannot read now whether ${host} reaches a database. Try again.`,
                    ),
                  ),
                );
              if (reaches) databaseHosts.push(host);
            }
            const topology = validateCrewTopology(definition, {
              devHosts: listed.repositories.map((repo) => repo.host),
              databaseHosts,
            });
            if (topology.length > 0) return yield* refusalOf(topology);
            return new Map([...hosts].map((host) => [host, databaseHosts.includes(host)]));
          });

        /** The crew home as saved, with existing writers' recorded leases resolved before admission. */
        const loadHome = (
          current: CrewState,
          applying: boolean,
          mateTint: MateTintId | undefined,
        ) =>
          Effect.gen(function* () {
            const parsed = yield* home.load(crewId);
            if (parsed.definition === undefined || parsed.issues.length > 0) {
              return yield* refusalOf(parsed.issues);
            }
            const listed = yield* mountedServices;
            const members: CrewMemberSpec[] = [];
            for (const spec of parsed.definition.members) {
              const old = current.members[spec.handle];
              if (old === undefined && copyBeingRemoved(current, spec.handle)) {
                return yield* refuse(
                  "wrong-state",
                  `@${spec.handle}'s previous copy is still being removed.`,
                  "copies",
                );
              }
              if (old && (old.pool ?? null) !== (spec.pool ?? null)) {
                return yield* refuse(
                  "invalid-definition",
                  `Remove ${old.displayName} from the crew and add them again to change their copy's service or pool.`,
                );
              }
              if (spec.pool !== undefined && old?.host != null) {
                if (!listed.repositories.some((repo) => repo.host === old.host)) {
                  if (listed.limitations?.length)
                    return yield* refuse("io", listed.limitations.join(" "));
                  return yield* refuse(
                    "invalid-definition",
                    `@${spec.handle}'s copy on ${old.host} is gone (its lease ended): remove ${old.displayName} from the crew and add ${old.displayName} again.`,
                  );
                }
                members.push({ ...spec, host: old.host, leaseId: old.leaseId! });
              } else {
                // A crewmate holding no copy (between runs, still coming, refused) keeps its row.
                if (spec.pool !== undefined && old === undefined && !applying)
                  return yield* refuse(
                    "invalid-definition",
                    `Apply the crew to add @${spec.handle}.`,
                  );
                if (
                  spec.pool !== undefined &&
                  Object.values(current.effects).some(
                    (effect) => effect.handle === spec.handle && effect.kind === "crew.lane.remove",
                  )
                ) {
                  return yield* refuse(
                    "wrong-state",
                    `@${spec.handle}'s previous copy is still being removed.`,
                    "copies",
                  );
                }
                members.push(spec);
              }
            }
            const definition = { ...parsed.definition, members };
            const databases = yield* checkHosts(definition, listed);
            const services = devServicesOf(listed, current);
            if (services._tag === "available")
              yield* recordDevHosts(
                services.repositories.map((repo) => repo.host),
                databases,
              );
            for (const member of definition.members) {
              const login = member.login ?? defaultLogin;
              const agent = yield* agentOf(login);
              if (agent === undefined) {
                return yield* refuse(
                  "invalid-definition",
                  `@${member.handle} runs on ${login}, which isn't a login on this Mate: give it another login.`,
                );
              }
              if (agent.threadProfile === undefined) {
                return yield* refuse(
                  "invalid-definition",
                  `@${member.handle} runs on ${agent.displayName}, which can't run a crewmate: it would work without the crew's rules. Give it another login.`,
                );
              }
              if (member.kind === "lead" && !agent.threadProfile.tools) {
                return yield* refuse(
                  "invalid-definition",
                  `@${member.handle} leads the crew, and a lead needs the crew tools, which ${agent.displayName} cannot host: give the lead another login.`,
                );
              }
            }
            const filled: CrewDefinition = {
              ...definition,
              members: withTints(
                definition.members.map((member) => ({
                  ...member,
                  login: member.login ?? defaultLogin,
                })),
                current,
                mateTint,
              ),
            };
            return filled;
          });

        /**
         * A pool writer's own copy, after Apply answered: zcp's lease on the writer's branch, then the
         * fresh kernel table (zcp can hold a reservation whose mount failed) and the copy's service read
         * as Apply reads a dev service. A full pool is the copy's wait, in zcp's words of who has the
         * copies; another refusal is the copy's, in zcp's or the crew's words; a failure has none (its
         * row says the copy isn't set up), its own words kept for diagnosis.
         */
        const acquireCopy: CrewFront["acquireCopy"] = ({ handle, pool }) =>
          Effect.gen(function* (): Effect.fn.Return<CrewEffectValues["crew.copy.acquire"]> {
            const lease = yield* cli.leaseAcquire({
              pool,
              branch: leaseBranch({ crew: crewId, handle }),
            });
            if (lease.outcome !== "acquired") {
              return lease.outcome === "failed"
                ? ({ _tag: "failed", detail: "", reason: lease.detail } as const)
                : lease.full === true
                  ? ({ _tag: "full", detail: lease.detail } as const)
                  : ({ _tag: "failed", detail: lease.detail } as const);
            }
            const placedCopy = Effect.gen(function* () {
              const current = yield* state;
              const member = current.members[handle];
              const definition = current.applied?.definition;
              const spec = definition?.members.find((entry) => entry.handle === handle);
              if (member === undefined || definition === undefined || spec === undefined)
                return { _tag: "failed", detail: `@${handle} left the crew` } as const;
              const placed = { ...spec, host: lease.alias, leaseId: lease.leaseId };
              yield* checkHosts({ ...definition, members: [placed] }, yield* mountedServices);
              const read = (yield* hostReads({ ...definition, members: [placed] }))[lease.alias];
              return {
                _tag: "acquired",
                host: lease.alias,
                leaseId: lease.leaseId,
                container: lease.container,
                read: read ?? { crewPorts: [], integration: null },
              } as const;
            }).pipe(Effect.match({ onFailure: copyRefused, onSuccess: (placed) => placed }));
            return yield* copyHeldOnlyAcquired(
              placedCopy,
              cli.leaseReleaseCopy({ leaseId: lease.leaseId }),
            );
          });

        const admitAt = (logins: ReadonlyArray<string>, principal: TurnPrincipal) =>
          logins.length === 0
            ? Effect.succeed<string | null>(null)
            : admission.admitOperator({ instanceIds: logins, principal }).pipe(
                Effect.as<string | null>(null),
                Effect.catch((error) => Effect.succeed<string | null>(error.message)),
              );

        /**
         * A press waits its turn while its crewmate's copy is being brought back (the boot sweep, a
         * redeploy's recovery), as V1's copy lock held it; a turn's own save refuses it at once.
         */
        const copyHeld = (current: CrewState, press: CrewCommand): boolean => {
          const handle =
            "handle" in press && typeof press.handle === "string"
              ? press.handle
              : "taskId" in press && typeof press.taskId === "string"
                ? current.tasks[press.taskId]?.owner
                : undefined;
          const members =
            press._tag === "removeCrew"
              ? membersInOrder(current)
              : handle === undefined
                ? []
                : [current.members[handle]];
          const effects = Object.values(current.effects);
          return members.some(
            (member) =>
              member !== undefined &&
              effects.some(
                (effect) =>
                  (effect.kind === "crew.sweep" && effect.handle === member.handle) ||
                  (effect.kind === "crew.recover" &&
                    member.host !== null &&
                    effect.host === member.host),
              ),
          );
        };
        /** Reread the owner's state after durable commits; the cursor closes the read/subscribe gap. */
        const stateWhere = (ready: (current: CrewState) => boolean) =>
          Effect.gen(function* () {
            const current = yield* state;
            if (ready(current)) return current;
            return yield* door.subscribe(ownerId, current.headSeq).pipe(
              Stream.mapEffect(() => state),
              Stream.filter(ready),
              Stream.runHead,
              Effect.map(Option.getOrThrow),
              Effect.orDie,
            );
          });
        const waitsItsTurn = (press: CrewCommand) =>
          stateWhere((current) => !copyHeld(current, press));

        /**
         * A crew message's attachments, as a thread message's: each must be a
         * pending upload, never another message's stored attachment, and is claimed under the
         * crewmate's conversation as the press goes.
         */
        const claimAttachments = (current: CrewState, press: CrewCommand) =>
          Effect.gen(function* () {
            if (press._tag !== "message" || press.attachments.length === 0) return undefined;
            for (const attachment of press.attachments) {
              const pending = pendingUploadOf({
                attachmentsDir: config.attachmentsDir,
                attachmentId: attachment.id,
              });
              if (!pending.ok) {
                return yield* refuse(
                  "not-allowed",
                  `Attachment '${attachment.name}' cannot be sent: ${pending.reason}.`,
                );
              }
            }
            const member = current.members[press.handle];
            if (member === undefined) return undefined;
            return yield* withFiles(
              claimMessageAttachments(member.conversationId, press.attachments),
            ).pipe(Effect.mapError((error) => refuse("not-allowed", error.message)));
          });

        /**
         * The Mate's main conversation, as every surface opens it: a builder's own piece hands its
         * Draft there once it lands. None while the engine cannot read every conversation.
         */
        const mainConversation = Effect.map(engine.conversations, (list) => {
          if (!list.complete) return {};
          const main = resolvePrimaryConversation(list.views.map(engineShellOf)).primary?.id;
          return main === undefined ? {} : { mate: ConversationId.make(main) };
        });

        /**
         * A discard keeps the task's work aside before it lets the task go; as V1's press did, it
         * answers once that is done, refused in the copy's own words when it could not be.
         */
        const discardSettled = (taskId: string, again = false) =>
          Effect.gen(function* () {
            const keeping = (current: CrewState) =>
              (current.tasks[taskId]?.leaving === true &&
                isOpenTask(current.tasks[taskId].state)) ||
              Object.values(current.effects).some(
                (effect) => effect.kind === "crew.lane.keep" && effect.taskId === taskId,
              );
            const after = yield* stateWhere((current) => !keeping(current));
            const task = after.tasks[taskId];
            if (task === undefined || task.state === "discarded") return;
            const words = after.lastError?.text.startsWith(`Piece ${task.number} was not discarded`)
              ? after.lastError.text
              : null;
            if (words !== null) return yield* refuse("io", words);
            // Its words may be gone by the time the press comes again.
            if (again) return yield* refuse("io", `Piece ${task.number} was not discarded.`);
          });

        const writeHome = (files: ReadonlyArray<CrewHomeFile>, principal: CrewPressPrincipal) =>
          home
            .write(crewId, files)
            .pipe(
              Effect.andThen(
                files.some((file) => file.path === CREWMATES_FILE)
                  ? tellOtherCrews(crewId, principal)
                  : Effect.void,
              ),
            );

        const removeFromHome = (handle: string) =>
          Effect.gen(function* () {
            const parsed = yield* home.load(crewId);
            if (parsed.definition === undefined) return yield* refusalOf(parsed.issues);
            const rendered = renderCrewHome({
              ...parsed.definition,
              members: parsed.definition.members.filter((spec) => spec.handle !== handle),
            }).find((file) => file.path === CREW_HOME_FILE);
            if (rendered !== undefined) yield* home.write(crewId, [rendered]);
          });

        const io = (error: { readonly message: string }) => refuse("io", error.message);

        /**
         * Read what shipped at boot, when a feed opens, on *Ask to ship* and after a Draft handover.
         * If a host cannot answer, the crew still records the other hosts' answers.
         */
        const readShipped = (landings: ReturnType<typeof landingsToRead>) =>
          Effect.gen(function* () {
            const read: Array<{ taskId: string; commit: string; shipped: boolean; on?: string }> =
              [];
            for (const [host, tasks] of landings) {
              const out = yield* reads
                .shipped(
                  host,
                  tasks.map((task) => task.landedCommit!),
                )
                .pipe(
                  Effect.catch((failure) =>
                    Effect.logWarning("crew: a dev service did not say what shipped", {
                      host,
                      failure: failure.message,
                    }).pipe(Effect.as(NOTHING_READ)),
                  ),
                );
              for (const task of tasks) {
                const commit = task.landedCommit!;
                if (out.read.has(commit)) {
                  const on = out.shipped.get(commit);
                  read.push({
                    taskId: task.id,
                    commit,
                    shipped: on !== undefined,
                    ...(on === undefined ? {} : { on }),
                  });
                }
              }
            }
            if (read.length > 0) {
              yield* tell(
                { _tag: "ShippedRead", read },
                `shipped:${yield* Clock.currentTimeMillis}`,
              );
            }
            return read;
          });
        /** One read at a time; a feed opened while one runs takes that one's answer. */
        const shippedGate = yield* Semaphore.make(1);
        /** Where a start would land is read one read at a time. */
        const landsGate = yield* Semaphore.make(1);
        const readLandsNow = Effect.flatMap(state, (current) =>
          readLands(membersInOrder(current)),
        ).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("crew: where a start would land was not read", cause),
          ),
        );
        /** A feed opened: read for it beside the feed; a read under way answers it. */
        const readLandsOnce = Effect.forkIn(
          Semaphore.withPermitsIfAvailable(landsGate, 1)(readLandsNow),
          scope,
        );
        const readShippedNow = (selection: "all" | "handover") =>
          Effect.gen(function* () {
            const now = yield* Clock.currentTimeMillis;
            yield* readShipped(landingsToRead(yield* state, now, selection));
          }).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("crew: what shipped was not read", cause),
            ),
          );
        // A run of the Mate's own ended: read after any read under way, which may predate its move.
        yield* landsMoves(engine.runEnds).pipe(
          Stream.runForEach(() =>
            Effect.all(
              [
                Semaphore.withPermits(landsGate, 1)(readLandsNow),
                Semaphore.withPermits(shippedGate, 1)(readShippedNow("handover")),
              ],
              { concurrency: "unbounded", discard: true },
            ),
          ),
          Effect.forkIn(scope),
        );

        const readShippedOnce = Effect.forkIn(
          Semaphore.withPermitsIfAvailable(shippedGate, 1)(readShippedNow("all")),
          scope,
        );
        const writerHosts = (current: CrewState) => [
          ...new Set(
            membersInOrder(current).flatMap((member) =>
              member.kind === "writer" && member.host !== null ? [member.host] : [],
            ),
          ),
        ];

        /**
         * The presses that only read (V1's): *Deliver*'s draft (your tree's uncommitted paths, and
         * which landed tasks went out), the lost-branch scan, and the crew ports to add.
         */
        const readPress = (current: CrewState, press: CrewCommand) =>
          Effect.gen(function* () {
            switch (press._tag) {
              case "deliverDraft": {
                if (current.applied === null) return yield* refuse("no-crew");
                const landings = landingsToRead(current, yield* Clock.currentTimeMillis);
                const verdicts = new Map(
                  (yield* Semaphore.withPermits(shippedGate, 1)(readShipped(landings))).map(
                    (read) => [read.taskId, read.shipped],
                  ),
                );
                if (
                  [...landings.values()].some((tasks) =>
                    tasks.some((task) => !verdicts.has(task.id)),
                  )
                ) {
                  return yield* refuse(
                    "wrong-state",
                    "Could not check which Crew pieces were already shipped.",
                  );
                }
                const dirtyPaths: Array<string> = [];
                const targets = [];
                for (const [host, tasks] of landings) {
                  const pieces = tasks
                    .filter((task) => verdicts.get(task.id) === false)
                    .map((task) => ({ title: task.title, commit: task.landedCommit! }));
                  const [first, ...rest] = pieces;
                  if (first === undefined) continue;
                  const pin = yield* integration
                    .pieceHead(
                      host,
                      pieces.map(({ commit }) => commit),
                    )
                    .pipe(Effect.mapError(io));
                  if (pin === null) {
                    return yield* refuse(
                      "wrong-state",
                      `The branch on ${host} no longer contains all of the Crew work.`,
                    );
                  }
                  targets.push({ host, ...pin, pieces: [first, ...rest] as const });
                  const repository = yield* shell.repository(host).pipe(Effect.mapError(io));
                  for (const path of yield* reads.dirtyPaths(host).pipe(Effect.mapError(io))) {
                    dirtyPaths.push(`${repository.mountPath}/${path}`);
                  }
                }
                const [first, ...rest] = targets;
                if (first === undefined)
                  return yield* refuse("wrong-state", "There is no accepted Crew work to ship.");
                return {
                  _tag: "deliverDraft",
                  dirtyPaths,
                  targets: [first, ...rest],
                } satisfies CrewCommandResult;
              }
              case "pieceDiff": {
                const task = current.tasks[press.taskId];
                if (task === undefined) return yield* refuse("unknown-task", press.taskId);
                const source = diffSourceOf(current, task.owner);
                if (source.kind === "refusal") return yield* refuse("wrong-state", source.refusal);
                if (source.kind === "changes-nothing")
                  return yield* refuse("wrong-state", `@${task.owner} changes no files`);
                // Its version against the branch it lands into: the same files its landing carries.
                const { version } = task;
                const read = yield* reads
                  .patch(source.host, seatOf(current, task.owner), {
                    base: task.base ?? undefined,
                    tip: version?.tip ?? undefined,
                  })
                  .pipe(Effect.mapError(io));
                return {
                  _tag: "pieceDiff",
                  taskId: task.id,
                  version: version?.number ?? 0,
                  diff: parsePieceDiff(read.patch, read.cut),
                } satisfies CrewCommandResult;
              }
              case "landing": {
                // A read under way answers it: its verdict reaches the feed as this one's would.
                yield* Semaphore.withPermitsIfAvailable(landsGate, 1)(readLandsNow);
                return { _tag: "done" } satisfies CrewCommandResult;
              }
              case "orphanScan": {
                if (current.applied === null) return yield* refuse("no-crew");
                const orphans: Array<{ host: string; branch: string; ahead: number }> = [];
                for (const host of writerHosts(current)) {
                  for (const orphan of yield* workspace
                    .orphanScan(host)
                    .pipe(Effect.mapError(io))) {
                    orphans.push({ host, branch: `crew/${orphan.lane}`, ahead: orphan.unlanded });
                  }
                }
                return { _tag: "orphans", orphans } satisfies CrewCommandResult;
              }
              default:
                return undefined;
            }
          });

        /**
         * A start in no Draft, a crew's first run included: each builder's dev service's tree now,
         * and HQ's link state, which the crew judges where the run lands by.
         */
        const startReads = (
          current: CrewState,
          press: CrewCommand,
          definition: CrewDefinition | undefined,
        ) =>
          Effect.gen(function* () {
            // A start takes its writers' crew ports again from those left to this crew.
            const hosts =
              press._tag === "start" && current.applied !== null
                ? { hosts: yield* hostReads(current.applied.definition) }
                : {};
            const inNoDraft =
              (press._tag === "start" && press.draft === undefined) ||
              (press._tag === "apply" &&
                press.start !== undefined &&
                press.start.draft === undefined);
            if (!inNoDraft) return hosts;
            const writers =
              press._tag === "apply"
                ? (definition?.members ?? []).map((spec) => ({
                    kind: spec.kind,
                    host: spec.host ?? null,
                    pool: spec.pool ?? null,
                  }))
                : membersInOrder(current);
            return { ...hosts, ...(yield* readLands(writers)) };
          });

        /**
         * Each writer's service as *Apply* reads it: the crew ports it declares that no other crew
         * of the Mate holds there (`portsLeftFor`), your tree there.
         */
        const hostReads = (definition: CrewDefinition) =>
          Effect.gen(function* () {
            const hosts: Record<string, HostRead> = {};
            // A port is held by a crew at work; a stopped crew's apps are stopped with it.
            const otherCrews: Array<MemberRecord> = [];
            for (const [id, front] of fronts) {
              const other = yield* front.state;
              if (id !== crewId && isAtWork(other)) otherCrews.push(...membersInOrder(other));
            }
            for (const member of definition.members) {
              if (
                member.kind !== "writer" ||
                member.host == null ||
                hosts[member.host] !== undefined
              ) {
                continue;
              }
              const host = member.host;
              const yaml = yield* reads
                .zeropsYaml(host)
                .pipe(Effect.orElseSucceed(() => undefined));
              const integration = yield* reads.integration(host).pipe(
                Effect.map((read) => ({ branch: read.branch, head: read.head })),
                Effect.orElseSucceed(() => null),
              );
              hosts[host] = {
                crewPorts: portsLeftFor(
                  yaml === undefined ? [] : (readDeclaredPorts(yaml, host)?.crew ?? []),
                  host,
                  otherCrews,
                ),
                integration,
              };
            }
            return hosts;
          });

        const draftRows = (current: CrewState) =>
          current.attention.filter((row) => isDraftRow(row.id)).map((row) => row.text);

        /** A finish that hands its head to its Draft answers its press once the Draft has it. */
        const finishSettled = (runId: string) =>
          Effect.gen(function* () {
            const current = yield* stateWhere(
              (state) => state.run?.id !== runId || state.run.handBack == null,
            );
            if (runningRun(current)?.id === runId)
              return yield* refuse(
                "wrong-state",
                draftRows(current).join(" ") || "The crew has more work to finish.",
              );
          });

        const runCommand = (
          press: CrewCommand,
          principal: CrewPressPrincipal,
          mate?: MateSays,
          giving?: BoardGiving,
          key?: CrewPressKey,
          pressId?: string,
        ) =>
          Effect.gen(function* () {
            if (PRESS_READS.has(press._tag)) {
              return yield* refuse("unavailable", "This crew can't do that on the new engine yet.");
            }
            yield* waitsItsTurn(press);
            const current = yield* state;
            const read = yield* readPress(current, press);
            if (read !== undefined) return read;
            // *Continue on* another login makes it the crewmate's own, as a saved *Runs on* does:
            // for each crewmate the press moves, the one it names and those beside it.
            const moves =
              press._tag === "continueOn"
                ? [{ handle: press.handle, login: press.login }, ...(press.alongside ?? [])]
                : [];
            const switchesLogin = moves.some(
              (move) => current.members[move.handle]?.login !== move.login,
            );
            const needsHome =
              press._tag === "apply" ||
              press._tag === "briefSave" ||
              press._tag === "jobSave" ||
              switchesLogin;
            let definition = needsHome
              ? yield* loadHome(
                  current,
                  press._tag === "apply",
                  press._tag === "apply" ? press.mateTint : undefined,
                )
              : undefined;
            if (switchesLogin && definition !== undefined) {
              definition = {
                ...definition,
                // The old agent's model and effort are no other's: the new login's defaults stand.
                members: yield* Effect.forEach(definition.members, (spec) =>
                  Effect.gen(function* () {
                    const move = moves.find((each) => each.handle === spec.handle);
                    const was = current.members[spec.handle]?.login;
                    if (move === undefined || was === undefined || was === move.login) return spec;
                    const [from, to] = [yield* agentOf(was), yield* agentOf(move.login)];
                    if (from !== undefined && from.driver === to?.driver)
                      return { ...spec, login: move.login };
                    const { model: _model, effort: _effort, ...rest } = spec;
                    return { ...rest, login: move.login };
                  }),
                ),
              };
              for (const login of new Set(moves.map((move) => move.login))) {
                if ((yield* agentOf(login)) === undefined)
                  return yield* refuse("invalid-definition", `${login} is no agent here`);
              }
            }
            const refusal = yield* admitAt(doorLogins(current, press, definition), principal);
            if (refusal !== null) return yield* refuse("not-allowed", refusal);
            if (switchesLogin && definition !== undefined) {
              const crewmates = renderCrewHome(definition).find(
                (file) => file.path === CREWMATES_FILE,
              );
              if (crewmates !== undefined) yield* writeHome([crewmates], principal);
            }
            const draft = draftOf(press);
            if (draft !== undefined) {
              // Judged at the door; the owner judges it again as it takes the press.
              const answer = decideDraft("start", { draft, changes: yield* mateChanges });
              if (isStartRefusal(answer))
                return yield* refuse(
                  "wrong-state",
                  startRefusalWords(answer),
                  startRefusalAbout(answer),
                );
            }
            const seen = press._tag === "taskEdit" ? press.seen : undefined;
            // A stale ahead count says nothing about a copy whose lease has already ended (`endedCopiesOf`).
            const checkGone = membersInOrder(current).filter(
              (member) =>
                member.pool !== null &&
                (member.lane?.stats?.ahead ?? 0) > 0 &&
                // A copy whose service is only unmounted looks the same from here: a person decides.
                !isCopyUnread(current, member.handle) &&
                ((press._tag === "removeCrew" &&
                  !press.drops?.some(({ handle }) => handle === member.handle)) ||
                  (press._tag === "removeCrewmate"
                    ? press.handle === member.handle && !press.discardUnlanded
                    : definition !== undefined &&
                      !definition.members.some((spec) => spec.handle === member.handle))),
            );
            let endedCopies: ReadonlyArray<string> = [];
            if (checkGone.length > 0) {
              const mounts = yield* mountedServices;
              const unmounted = checkGone.filter(
                (member) => !mounts.repositories.some((repo) => repo.host === member.host),
              );
              if (unmounted.length > 0)
                endedCopies = endedCopiesOf({
                  leaving: unmounted,
                  mounts,
                  inventory: yield* cli.inventory,
                });
            }
            if (isRemoval(press)) {
              const ask = yield* removalAsk({
                state: current,
                press,
                ended: endedCopies,
                read: (member) =>
                  copyHolds(
                    { crew: crewId, handle: member.handle },
                    { leased: member.pool !== null },
                  ).pipe(
                    Effect.map((read) => read.files),
                    // It holds the crews' homes: a host its checks keep busy counts as unread.
                    Effect.timeout("30 seconds"),
                    Effect.catch((error) =>
                      Effect.logWarning("a crew copy could not be read before its removal", {
                        handle: member.handle,
                        error: error.message,
                      }).pipe(Effect.as(null)),
                    ),
                  ),
              });
              if (ask !== undefined) return yield* ask;
            }
            // One card is one run: a card another crew of the Mate took is not started again here.
            const ask = startAsk(press);
            if (ask !== undefined && (yield* askHolder(crewId, ask)) !== undefined)
              return yield* refuse(
                "wrong-state",
                "Another crew of this Mate already took this task.",
              );
            const claimed = yield* claimAttachments(current, press);
            // Apply from a card can queue the lead's first turn in the same decision.
            if (press._tag === "apply") yield* activation.atApply;
            const start =
              press._tag === "apply" ? press.start : press._tag === "start" ? press : null;
            const starts =
              start == null ? undefined : leadConversation(current, crewId, definition);
            const carried =
              start == null || starts === undefined
                ? mate?.shown
                : yield* cardPictures(start, starts);
            const id = key?.commandId ?? (yield* commandId("Press"));
            const release = Effect.forEach(
              [claimed, start == null ? undefined : carried],
              (files) =>
                files === undefined
                  ? Effect.void
                  : withFiles(releaseClaimedAttachments(files)).pipe(Effect.ignore),
            );
            const placed = yield* placedFrom(
              press,
              engine.lastDrawn,
              (task, conversationId) =>
                engine
                  .taskTake(task, conversationId)
                  .pipe(Effect.mapError((error) => refuse("io", error.message))),
              giving,
            );
            const { duplicate } = yield* askAs(
              {
                _tag: "Press",
                press:
                  claimed === undefined || placed._tag !== "message"
                    ? placed
                    : { ...placed, attachments: claimed },
                ...(pressId === undefined ? {} : { pressId }),
                door: { refusal: null, ...(endedCopies.length ? { endedCopies } : {}) },
                ...(definition === undefined ? {} : { home: definition }),
                ...(seen === undefined ? {} : { seen }),
                ...(press._tag === "apply" && definition !== undefined
                  ? { hosts: yield* hostReads(definition) }
                  : {}),
                ...(yield* startReads(current, press, definition)),
                ...(startsRun(press) && (yield* turnHolder(crewId)) !== undefined
                  ? { otherAtWork: true as const }
                  : {}),
                ...(press._tag === "message" ? yield* mainConversation : {}),
                ...(press._tag === "answer" && mate !== undefined ? { mate: mate.from } : {}),
                ...(carried === undefined ? {} : { shown: carried }),
              },
              crewPrincipal(principal),
              id,
              key?.requestKey,
            ).pipe(
              // A press the crew refused keeps nothing it claimed.
              Effect.tapError(() => release),
            );
            // Nor does one whose first copy the crew took: that one's claims stand.
            if (duplicate) yield* release;
            if (press._tag === "finish") yield* finishSettled(press.runId);
            if (press._tag === "discard") yield* discardSettled(press.taskId);
            // Taken out of crew.yaml too, so the next Apply does not bring it back (V1's).
            if (press._tag === "removeCrewmate")
              yield* removeFromHome(press.handle).pipe(
                Effect.ignore({
                  log: "Warn",
                  message:
                    "crew: a removed crewmate stays in crew.yaml; the next Apply brings it back",
                }),
              );
            // The crew goes with its home; its crewmates stay for the Mate's other crews.
            if (press._tag === "removeCrew") {
              yield* home.remove(crewId);
              yield* listCrews;
            }
            // A crewmate no crew seats any more goes from the Mate: its name, face, agent and
            // persona with it. One that stays would be offered for a seat forever, under a name
            // a new crewmate may take again.
            if (press._tag === "removeCrewmate" || press._tag === "removeCrew")
              yield* home.prune.pipe(
                Effect.tap((gone) =>
                  gone.length === 0
                    ? Effect.void
                    : Effect.logInfo("Crewmates no crew seats left the Mate", { gone }),
                ),
                Effect.catch((error) =>
                  Effect.logWarning("Could not drop the crewmates no crew seats", {
                    detail: error.detail,
                  }),
                ),
              );
            if (needsHome || press._tag === "removeCrewmate" || press._tag === "removeCrew")
              yield* listDevHosts;
            return { _tag: "done" } satisfies CrewCommandResult;
          });

        const access = crewHomeAccess(homeWrites);
        const runWithStartGate = (
          press: CrewCommand,
          principal: CrewPressPrincipal,
          mate?: MateSays,
          giving?: BoardGiving,
          key?: CrewPressKey,
          pressId?: string,
        ) => {
          const act = runCommand(press, principal, mate, giving, key, pressId);
          if (press._tag === "removeCrew") return access.remove(act);
          return startsRun(press) ? Semaphore.withPermits(startGate, 1)(act) : act;
        };

        /**
         * The crew's crewmates on the accounts a run spends now (`onChatAccount`), saved as *Runs
         * on* is, before the press that begins the run or goes on with it. Nothing moves to an
         * account whoever presses may not spend, and the press is judged as it would have been.
         */
        const toChatAccount = (press: CrewCommand, principal: CrewPressPrincipal) =>
          Effect.gen(function* () {
            const current = yield* state;
            // A run that works already is not begun or gone on with: the press is refused.
            if (
              press._tag !== "apply" &&
              (current.applied === null || runningRun(current) !== undefined)
            )
              return;
            const from =
              press._tag === "start"
                ? press.from
                : press._tag === "apply"
                  ? press.start?.from
                  : current.run?.from;
            const parsed = yield* home.load(crewId);
            if (parsed.definition === undefined || parsed.issues.length > 0) return;
            const chat = (yield* engine.conversations).views
              .map(engineShellOf)
              .find((shell) => shell.id === from?.conversationId);
            const moved = onChatAccount(
              parsed.definition,
              yield* instances.providers,
              chat?.modelSelection.instanceId,
              plansHeldAsRunBegins(current, press, yield* Clock.currentTimeMillis),
            );
            if (moved === null || (yield* admitAt(moved.logins, principal)) !== null) return;
            const files = yield* home.read(crewId);
            yield* writeHome(
              renderCrewHome(moved.definition).filter((file) => file.path === CREWMATES_FILE),
              principal,
            );
            // An Apply reads the home itself.
            const lead = moved.definition.members[0];
            if (press._tag === "apply" || lead === undefined) return;
            yield* runCommand(
              { _tag: "jobSave", handle: lead.handle, apply: "fresh" },
              principal,
            ).pipe(Effect.tapError(() => writeHome(files, principal).pipe(Effect.ignore)));
          });

        /** `run`, the press by a caller that holds the homes' writes, on the chat's account where it begins a run. */
        const pressHoldingHome = (
          press: CrewCommand,
          principal: CrewPressPrincipal,
          run: ReturnType<typeof runWithStartGate>,
        ) =>
          startsRun(press) || press._tag === "resume"
            ? toChatAccount(press, principal).pipe(Effect.andThen(run))
            : run;

        const answeredOnce = (
          press: CrewCommand,
          principal: CrewPressPrincipal,
          key: CrewPressKey,
          act: Effect.Effect<CrewCommandResult, CrewCommandError>,
        ) =>
          pressOnce({
            allowed: Effect.gen(function* () {
              const refusal = yield* admitAt(doorLogins(yield* state, press), principal);
              if (refusal !== null) return yield* refuse("not-allowed", refusal);
            }),
            receipt: door.receipt({ conversationId: ownerId, ...key }).pipe(Effect.mapError(io)),
            act,
            answered: (result) =>
              Effect.gen(function* () {
                if (result._tag === "Rejected") return yield* crewRefusalOf(result.rejection);
                if (press._tag === "finish") yield* finishSettled(press.runId);
                if (press._tag === "discard") yield* discardSettled(press.taskId, true);
                return { _tag: "done" } satisfies CrewCommandResult;
              }),
          });

        const command = (
          press: CrewCommand,
          principal: CrewPressPrincipal,
          mate?: MateSays,
          pressId?: string,
        ) => {
          const key = crewPressKey(press, principal, pressId);
          const run = runWithStartGate(press, principal, mate, undefined, key, pressId);
          if (press._tag === "start" || press._tag === "resume") {
            const act = Semaphore.withPermits(
              homeWrites,
              1,
            )(toChatAccount(press, principal)).pipe(Effect.andThen(run));
            return key === undefined ? act : answeredOnce(press, principal, key, act);
          }
          if (key !== undefined) return answeredOnce(press, principal, key, run);
          const act = pressHoldingHome(press, principal, run);
          return CREW_HOME_PRESSES.has(press._tag) ? access.write(act) : act;
        };

        /*
         * A change the person asked their Mate for: the crew's files, then Apply, under one hold of
         * the home. A refused Apply puts the files back, so nothing waits for a later Apply.
         */
        const changeCrew = (
          change: CrewMateChange,
          principal: CrewPressPrincipal,
        ): Effect.Effect<CrewToolText> =>
          // A job of the Mate's own: a turn stopped between the files and Apply leaves no half.
          Semaphore.withPermits(
            homeWrites,
            1,
          )(
            Effect.gen(function* () {
              const parsed = yield* home.load(crewId);
              if (parsed.definition === undefined || parsed.issues.length > 0)
                return yield* refusalOf(parsed.issues);
              const files = yield* home.read(crewId);
              const changed = changedCrew(parsed.definition, files, change);
              if (changed.kind === "refused") return { text: changed.text, isError: true };
              if (changed.kind === "remove") {
                yield* runCommand(
                  { _tag: "removeCrewmate", handle: changed.handle, discardUnlanded: false },
                  principal,
                );
                return { text: changed.done, isError: false };
              }
              const next = renderCrewHome(changed.definition);
              const issues = parseCrewHome(crewId, next).issues;
              if (issues.length > 0) return yield* refusalOf(issues);
              const reached = filesDoorLogins(yield* state, parsed.definition, changed.definition);
              const refusal = yield* admitAt(reached, principal);
              if (refusal !== null) return yield* refuse("not-allowed", refusal);
              yield* writeHome(next, principal);
              yield* runCommand({ _tag: "apply" }, principal).pipe(
                Effect.tapError(() =>
                  writeHome(files, principal).pipe(Effect.andThen(home.prune), Effect.ignore),
                ),
              );
              yield* listCrews;
              return { text: changed.done, isError: false };
            }),
          ).pipe(
            Effect.forkIn(scope),
            Effect.flatMap(Fiber.join),
            Effect.match({
              onFailure: (error) => ({
                text: `The crew refused it: ${error.message}.`,
                isError: true,
              }),
              onSuccess: (answer) => answer,
            }),
          );

        /*
         * The Mate's verbs on its crew: the press of the person whose own message runs the calling
         * thread's turn, through the same command as their press on the crew's card.
         */
        const steer: CrewMateHost["Service"]["steer"] = (threadId, verb) =>
          Effect.gen(function* () {
            const conversationId = conversationOfThread(threadId);
            const view =
              conversationId === undefined ? undefined : yield* engine.conversation(conversationId);
            const run = view?.activeRun ?? null;
            const current = yield* state;
            const by = run === null ? null : turnPrincipalOf(run.principal, run.trigger);
            // A helper of other work may be the caller: what is asked is only for whom all of it is.
            const askedBy =
              conversationId === undefined ? null : yield* engine.worksFor(conversationId);
            const caller =
              conversationId !== undefined &&
              !isCrewmateConversation(conversationId) &&
              (by?.kind === "session" || by?.kind === "crew")
                ? conversationId
                : undefined;
            if (verb.verb === "returnCopy") {
              if (!caller || !by) return wrongCaller;
              const { handle, run, ref } = verb;
              return yield* askAs(
                { _tag: "ReturnCopy", caller, handle, run, ref },
                crewPrincipal({ ...by, askedBy }),
              ).pipe(
                Effect.match({
                  onSuccess: (accepted) => accepted.reply ?? wrongCaller,
                  onFailure: (error) => ({ text: error.message, isError: true }),
                }),
              );
            }
            const decided = crewMatePress(
              verb,
              by === null ? null : { ...by, askedBy },
              isAtWork(current) ? (current.starting?.run.id ?? current.run?.id ?? null) : null,
              mateAsksOf(current),
              current.upNext === null ? undefined : upNextKey(current.upNext),
              membersInOrder(current)
                .filter((member) => member.kind !== "lead")
                .map(({ handle, displayName }) => ({ handle, name: displayName })),
            );
            if (decided.kind === "refused") return { text: decided.text, isError: true };
            if (decided.kind === "read") {
              const read = {
                checks: Object.fromEntries(
                  membersInOrder(current).map((member) => [member.handle, member.check ?? null]),
                ),
                refused: refusalsOf(current, runOn(current) ?? null),
              };
              const lines = [crewPlanWords(yield* Ref.get(latest), read)];
              const ended = current.run;
              if (caller && ended?.from?.conversationId === caller) {
                for (const member of membersInOrder(current)) {
                  const kept = retainedCopy(member, ended.id);
                  if (kept && member.lane?.state === "kept")
                    lines.push(
                      `${member.displayName} kept its copy. Once its work is safe, call crew_return_copy with crew="${crewId}", run="${ended.id}", handle="${member.handle}" and ref="${kept.ref}".`,
                    );
                }
              }
              return { text: lines.join("\n"), isError: false };
            }
            if (decided.kind === "change") return yield* changeCrew(decided.change, decided.as);
            const named = "pictures" in verb ? (verb.pictures ?? []) : [];
            const reader =
              decided.press._tag === "answer"
                ? current.members[decided.press.handle]
                : leadOf(current);
            // Kept for whoever reads them, before the words go: words never arrive without them.
            const shown =
              named.length === 0 || reader === undefined
                ? undefined
                : yield* keepPictures(reader.conversationId, named, matePicture);
            const says =
              conversationId === undefined
                ? undefined
                : { from: conversationId, ...(shown === undefined ? {} : { shown }) };
            return yield* command(decided.press, decided.as, says).pipe(
              Effect.tapError(() =>
                shown === undefined
                  ? Effect.void
                  : withFiles(releaseClaimedAttachments(shown)).pipe(Effect.ignore),
              ),
              Effect.match({
                onFailure: (error) => ({
                  text: `The crew refused it: ${error.message}.`,
                  isError: true,
                }),
                onSuccess: () => ({ text: decided.done, isError: false }),
              }),
            );
          }).pipe(
            // Who asked is unknown until the conversation reads again: nothing is pressed meanwhile.
            Effect.catchTags({
              ViewUnreadable: () =>
                Effect.succeed({
                  text: "This conversation could not be read just now, so nothing was asked of the crew. Try again.",
                  isError: true,
                }),
              CrewPictureUnread: ({ message }) =>
                Effect.succeed({ text: `Nothing was sent: ${message}`, isError: true }),
            }),
          );

        const writeFiles = (
          files: CrewFiles,
          principal: TurnPrincipal,
        ): Effect.Effect<void, CrewCommandError> =>
          Effect.gen(function* () {
            const current = yield* home.read(crewId);
            const parse = yield* home.load(crewId);
            const after = parseCrewHome(crewId, homeWritten(current, files.files)).definition;
            if (after !== undefined) {
              const reached = filesDoorLogins(yield* state, parse.definition, after);
              const refusal = yield* admitAt(reached, principal);
              if (refusal !== null) return yield* refuse("not-allowed", refusal);
            }
            yield* writeHome(files.files, principal);
          });

        /** The crewmates as the Mate has them now, where another crew changed who they are. */
        const takeCrewmates = (principal: CrewPressPrincipal): Effect.Effect<void> =>
          Effect.gen(function* () {
            const current = yield* state;
            const { definition } = yield* home.load(crewId);
            const first = definition?.members[0];
            if (first === undefined || !crewmatesMoved(current, definition)) return;
            yield* runCommand({ _tag: "jobSave", handle: first.handle, apply: "fresh" }, principal);
          }).pipe(
            // The crew's next start takes them, or says what stands in the way.
            Effect.catchCause((cause) =>
              Effect.logWarning("crew: a changed crewmate was not taken by another crew", cause),
            ),
          );

        const taskPage = (input: CrewTaskPageInput): Effect.Effect<CrewTaskPage> =>
          Effect.map(state, (current) => crewTaskPage(current, input));

        const service = {
          // Every effect the crew asked has settled.
          drain: Effect.gen(function* () {
            while (Object.keys((yield* state).effects).length > 0) yield* Effect.sleep("20 millis");
          }),
          // A feed opened reads what of the crew's landed work went out, beside its frames.
          snapshot: Stream.unwrap(
            Effect.as(Effect.andThen(readShippedOnce, readLandsOnce), frames),
          ),
          latest: Ref.get(latest),
          // Read from the crew's record, so a start just committed holds its task at once.
          heldTasks: Effect.map(state, heldBoardTasks),
          // Told to every crew: the crew decides what of its hold, if any, the stop ends.
          letGoOfTask: (task: string, take?: number) =>
            commandId("BoardTaskStopped").pipe(
              Effect.flatMap((id) =>
                door.tell({
                  commandId: id,
                  conversationId: ownerId,
                  principal: { kind: "engine" },
                  command: {
                    _tag: "BoardTaskStopped",
                    task,
                    ...(take === undefined ? {} : { take }),
                  },
                }),
              ),
              Effect.map((result) => result._tag !== "Rejected"),
              Effect.catchCause((cause) =>
                Effect.as(
                  Effect.logWarning("crew: a Board task's stop was not recorded", cause),
                  false,
                ),
              ),
            ),
          updateFacts,
          readFiles: Effect.forkIn(probeDevHosts.pipe(Effect.ignore), scope).pipe(
            Effect.andThen(access.read(home.read(crewId))),
            Effect.map((files) => ({ crewId, files })),
          ),
          writeFiles,
          takeCrewmates,
          /** A put's press, which holds the homes' writes for the files it wrote. */
          pressOfPut: (press: CrewCommand, principal: CrewPressPrincipal, giving?: BoardGiving) =>
            pressHoldingHome(
              press,
              principal,
              runWithStartGate(press, principal, undefined, giving),
            ),
          command,
          taskPage,
        };

        /* ------------------------------------------------------- the engine's hooks */

        const workspaceOf = (conversationId: ConversationId) =>
          Effect.gen(function* () {
            const current = yield* state;
            const member = memberOfConversation(current, conversationId);
            if (member === undefined) return Option.none<WorkspaceSetup>();
            if (member.kind !== "writer" || member.host === null) {
              return Option.some<WorkspaceSetup>({
                cwd: config.cwd,
                runtimeMode: "approval-required",
              });
            }
            const repository = yield* repositoryOf(member.host);
            if (Option.isNone(repository)) return Option.none<WorkspaceSetup>();
            return Option.some<WorkspaceSetup>({
              cwd: crewLane(repository.value, seatOf(current, member.handle)).mountDir,
              runtimeMode: "approval-required",
            });
          });

        const seed: CrewFront["seed"] = (input) => sessionPacket(input.handle);

        /* ------------------------------------------------------- boot */

        yield* tell(
          { _tag: "Configure", timing: DEFAULT_CREW_TIMING },
          `configure:${yield* Clock.currentTimeMillis}`,
        );
        yield* listDevHosts.pipe(Effect.ignore);
        yield* readShippedOnce;
        const booted = yield* state;
        if (booted.applied !== null) {
          yield* activation.atBoot;
        }

        // Each login's sign-in as last seen: only a login whose state or signer moved is told.
        const seenSignIns = new Map<string, string>();
        const moved = (all: ReadonlyArray<ZeropsLogin>) => {
          const changed: Array<string> = [];
          for (const login of all) {
            const now = `${login.state}|${login.signedInBy ?? ""}`;
            if (seenSignIns.get(login.id) !== undefined && seenSignIns.get(login.id) !== now) {
              changed.push(login.id);
            }
            seenSignIns.set(login.id, now);
          }
          return changed;
        };
        moved([
          ...(withLogins(yield* agentAuth.latest, []).logins ?? []),
          ...(yield* logins.latest),
        ]);

        yield* observeCrew({
          changes: engine.changes,
          eventsAfter: engine.eventsAfter,
          crewState: state,
          tell: tellObserved,
          conversations: Effect.map(engine.conversations, (list) =>
            list.views.map((view) => ({
              conversationId: view.conversationId,
              upTo: view.seq,
              mateRun:
                crewOfConversation(view.conversationId) === undefined
                  ? (view.activeRun?.id ?? null)
                  : null,
            })),
          ),
          gauges: planUsageReadings(instances.providers, instances.changes),
          signIns: Stream.merge(
            logins.changes,
            Stream.map(agentAuth.changes, (snapshot) => withLogins(snapshot, []).logins ?? []),
          ).pipe(Stream.map(moved)),
          processes: platform.moved,
          room: cli.roomMayBeMade,
        }).pipe(Scope.provide(scope));
        yield* lookAtUnreadCopies({
          crewState: state,
          tell: tellObserved,
          look: (host, handle) =>
            Effect.gen(function* () {
              const mounts = yield* repositories.refresh;
              if (sweepHostGone(mounts, host, Number.POSITIVE_INFINITY))
                return "unmounted" as const;
              const reads = yield* copyReads(shell, host, { crew: crewId, handle });
              return reads ? ("reads" as const) : ("git" as const);
            }).pipe(
              Effect.match({ onFailure: () => "unknown" as const, onSuccess: (found) => found }),
            ),
        }).pipe(Scope.provide(scope));

        return {
          crewId,
          state,
          startReads,
          tell,
          service,
          directory,
          toolHost,
          workspaceOf,
          seed,
          acquireCopy,
          steer,
        };
      });

    const agentOfAsk: CrewFront["agentOf"] = (ask) =>
      Effect.map(instances.agentOf(ask.instanceId), (agent) =>
        agent === undefined
          ? undefined
          : {
              instanceId: ask.instanceId,
              driver: agent.driver,
              model: ask.model,
              ...(ask.effort === null ? {} : { options: [{ id: "effort", value: ask.effort }] }),
              profile: ask.profile,
            },
      );

    /** The leases the Mate's conversations are bound to on `branch`, each alias once. */
    const mateCopies: CrewFront["mateCopies"] = (branch) =>
      Effect.map(engine.conversations, ({ views }) => [
        ...new Set(
          views.flatMap(({ conversationId, leases }) =>
            isCrewmateConversation(conversationId)
              ? []
              : leases.flatMap((lease) => (lease.branch === branch ? [lease.alias] : [])),
          ),
        ),
      ]);

    type FrontOfOne = Effect.Success<ReturnType<typeof makeFront>>;

    const frontsMade = yield* Semaphore.make(1);
    /** A crew's front, made the first time anything asks for that crew. */
    /** A crew just written, as its put's Apply acts on it. */
    type WrittenCrew = { readonly crewId: string; readonly front: FrontOfOne };
    const frontOf = (crewId: string): Effect.Effect<FrontOfOne> =>
      Semaphore.withPermits(
        frontsMade,
        1,
      )(
        Effect.suspend(() => {
          const known = fronts.get(crewId);
          return known !== undefined
            ? Effect.succeed(known)
            : Effect.tap(makeFront(crewId).pipe(Effect.provideService(CrewShell, shell)), (made) =>
                Effect.sync(() => {
                  fronts.set(crewId, made);
                }),
              );
        }),
      );

    /**
     * The Mate's crews as their homes stand, in the order they came: by their record's first
     * event, a crew with none yet last.
     */
    const listCrews: Effect.Effect<void> = Effect.gen(function* () {
      const listed = yield* home.list;
      const born = yield* sql<{ readonly conversation_id: string; readonly at: number }>`
        SELECT conversation_id, at FROM engine_event
        WHERE conversation_id LIKE ${"crew/%"} AND seq = 1
      `;
      const at = new Map(born.map((row) => [crewIdOfOwner(row.conversation_id), row.at]));
      const ordered = listed.toSorted(
        (a, b) =>
          (at.get(a) ?? Number.POSITIVE_INFINITY) - (at.get(b) ?? Number.POSITIVE_INFINITY) ||
          a.localeCompare(b),
      );
      const now = yield* SubscriptionRef.get(crewList);
      if (now.join() !== ordered.join()) yield* SubscriptionRef.set(crewList, ordered);
    }).pipe(
      // An unreadable home keeps the crews last listed: the next write lists them again.
      Effect.catchCause((cause) =>
        Effect.logWarning("crew: the Mate's crews were not listed", cause),
      ),
    );

    /**
     * Whether the Mate still ships a crew's ended run: its report is on its way, or the run it
     * queued in the conversation it reports to has not ended (`handOver`). An unreadable
     * conversation is taken as still shipping: the next run end or crew move asks again.
     */
    const handsOver = (current: CrewState): Effect.Effect<boolean> => {
      const over = handOver(current);
      if (over === null) return Effect.succeed(false);
      if (over.kind === "telling") return Effect.succeed(true);
      return engine.conversation(over.conversationId).pipe(
        Effect.map(
          (view) =>
            view !== undefined &&
            (view.activeRun?.id === over.runId || view.queued.some((run) => run.id === over.runId)),
        ),
        Effect.catchCause((cause) =>
          Effect.as(
            Effect.logWarning(
              "crew: whether the Mate still ships a crew's run was not read",
              cause,
            ),
            true,
          ),
        ),
      );
    };

    /**
     * The crew whose turn it is: one at work, else one whose run the Mate still ships (`handsOver`,
     * `crewId`'s own included); none while the Mate's crews are free. A start waits for it, and
     * its frame says behind whom (`turnHeldBy`).
     */
    /** Another crew of the Mate that holds a crew-run card's start (`holdsAsk`). */
    const askHolder = (crewId: string, ask: string): Effect.Effect<string | undefined> =>
      Effect.gen(function* () {
        for (const [id, front] of fronts) {
          if (id !== crewId && holdsAsk(yield* front.state, ask)) return id;
        }
        return undefined;
      });

    const turnHolder = (crewId?: string): Effect.Effect<string | undefined> =>
      Effect.gen(function* () {
        for (const [id, front] of fronts) {
          const current = yield* front.state;
          if ((id !== crewId && isAtWork(current)) || (yield* handsOver(current))) return id;
        }
        return undefined;
      });

    /** With no crew at work or handing its run over, the start given up next first goes now. */
    const nextCrewsTurn: Effect.Effect<void> = Semaphore.withPermits(
      startGate,
      1,
    )(
      Effect.gen(function* () {
        let next: { readonly front: FrontOfOne; readonly state: CrewState } | undefined;
        for (const front of fronts.values()) {
          const current = yield* front.state;
          if (
            current.upNext !== null &&
            (next === undefined || current.upNext.at < (next.state.upNext?.at ?? 0))
          ) {
            next = { front, state: current };
          }
        }
        // Nothing waits: no turn is judged, and no frame names whose it is.
        const holder = next === undefined ? undefined : yield* turnHolder();
        const holding = holder === undefined ? undefined : fronts.get(holder);
        const name =
          holding === undefined
            ? undefined
            : (yield* holding.state).applied?.definition.name.trim() || undefined;
        if ((yield* SubscriptionRef.get(turnHeldBy)) !== name) {
          yield* SubscriptionRef.set(turnHeldBy, name);
        }
        if (holder !== undefined || next === undefined || next.state.upNext === null) return;
        const reads = yield* next.front.startReads(next.state, next.state.upNext.press, undefined);
        yield* next.front.tell(
          { _tag: "YourTurn", ...reads },
          `your-turn:${next.front.crewId}:${next.state.headSeq}`,
        );
      }),
    ).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("crew: the next crew's turn was not given", cause),
      ),
    );

    /** The crew the Mate's own view follows (`shownCrewOf`): never a home that was never made. */
    const shownCrew = Effect.gen(function* () {
      const choices: Array<ShownCrewChoice> = [];
      for (const id of yield* SubscriptionRef.get(crewList)) {
        const front = fronts.get(id);
        const current = front === undefined ? undefined : yield* front.state;
        choices.push({
          id,
          atWork: current !== undefined && isAtWork(current),
          stands: current?.applied != null,
        });
      }
      return shownCrewOf(choices);
    });

    const framesOf = (crewId: string) =>
      Stream.unwrap(Effect.map(frontOf(crewId), (front) => front.service.snapshot));

    /* ------------------------------------------------------- the seams, by crew */

    const frontOfMember = (member: CrewThreadMember) => fronts.get(member.crew);
    const frontOfConversation = (conversationId: string) => {
      const crew = crewOfConversation(conversationId);
      return crew === undefined ? undefined : fronts.get(crew);
    };
    const gone: Effect.Effect<CrewToolText> = Effect.succeed({
      text: "This crewmate's crew is gone.",
      isError: true,
    });

    const directory: CrewThreadDirectory["Service"] = {
      memberFor: (threadId) => {
        const conversationId = conversationOfThread(threadId);
        const front =
          conversationId === undefined ? undefined : frontOfConversation(conversationId);
        return front === undefined
          ? Effect.succeed(Option.none<CrewThreadMember>())
          : front.directory.memberFor(threadId);
      },
      runOf: (conversationId) => {
        const front = frontOfConversation(conversationId);
        return front === undefined
          ? Effect.succeed(undefined)
          : front.directory.runOf(conversationId);
      },
    };

    const toolHost: CrewToolHost["Service"] = {
      report: (member, input) => frontOfMember(member)?.toolHost.report(member, input) ?? gone,
      plan: (member, input) => frontOfMember(member)?.toolHost.plan(member, input) ?? gone,
      diff: (member, input) => frontOfMember(member)?.toolHost.diff(member, input) ?? gone,
      openApp: (member, input) => frontOfMember(member)?.toolHost.openApp(member, input) ?? gone,
      showOnDev: (member, input) =>
        frontOfMember(member)?.toolHost.showOnDev(member, input) ?? gone,
      takeLanded: (member) => frontOfMember(member)?.toolHost.takeLanded(member) ?? gone,
      propose: (member, plan) => frontOfMember(member)?.toolHost.propose(member, plan) ?? gone,
      withdraw: (member, tasks) => frontOfMember(member)?.toolHost.withdraw(member, tasks) ?? gone,
      edit: (member, input) => frontOfMember(member)?.toolHost.edit(member, input) ?? gone,
      retry: (member, input) => frontOfMember(member)?.toolHost.retry(member, input) ?? gone,
      message: (member, input) => frontOfMember(member)?.toolHost.message(member, input) ?? gone,
      review: (member, input) => frontOfMember(member)?.toolHost.review(member, input) ?? gone,
      finish: (member, input) => frontOfMember(member)?.toolHost.finish(member, input) ?? gone,
      memory: (member, op) => frontOfMember(member)?.toolHost.memory(member, op) ?? gone,
      sessionStart: (member, source) =>
        frontOfMember(member)?.toolHost.sessionStart(member, source) ?? Effect.succeed(undefined),
      refused: (member, call) =>
        frontOfMember(member)?.toolHost.refused(member, call) ?? Effect.void,
    };

    /** The Mate's applied crews, as its verbs and its card tell them apart. */
    const verbCrews = Effect.gen(function* () {
      const crews: Array<VerbCrew> = [];
      for (const id of yield* SubscriptionRef.get(crewList)) {
        const front = fronts.get(id);
        const current = front === undefined ? undefined : yield* front.state;
        if (current?.applied == null) continue;
        crews.push({
          id,
          name: current.applied.definition.name.trim(),
          atWork: isAtWork(current),
          lacks: crewLacks(current.applied.definition.members.map((member) => member.kind)),
          asks: mateAsksOf(current).map((ask) => ask.number),
          startHeld: (current.starting?.held ?? []).length > 0,
        });
      }
      return crews;
    });

    /**
     * What a start is judged by before any card is drawn. A dev service that does not answer soon
     * is named as unread.
     */
    const startReads: Effect.Effect<CrewStartReads> = Effect.gen(function* () {
      const changes = yield* mateChanges;
      const listed = yield* repositories.list;
      if (listed._tag !== "available") {
        return { changes, offMain: [], unread: ["your dev services"] };
      }
      const [offMain, unread] = yield* Effect.partition(
        listed.repositories.filter((repo) => !isLeaseRepository(repo)),
        ({ host }) =>
          reads.integration(host).pipe(
            Effect.map((tree) => treeOffMain(host, tree, changes)),
            Effect.timeout("6 seconds"),
            Effect.mapError(() => host),
          ),
        { concurrency: "unbounded" },
      );
      return { changes, offMain: offMain.filter((why) => why !== null), unread };
    });

    /** The Mate's verbs reach the crew they mean (`crewOfVerb`), whichever its view follows. */
    const mateHost: CrewMateHost["Service"] = {
      steer: (threadId, verb) =>
        Effect.gen(function* () {
          if (verb.verb === "returnCopy") {
            const front = fronts.get(verb.crew);
            if (!front) return removedCrew;
            return yield* front.steer(threadId, verb);
          }
          const meant = crewOfVerb(yield* verbCrews, verb);
          if (meant.kind === "refused") return { text: meant.text, isError: true };
          const front = yield* frontOf(meant.kind === "crew" ? meant.id : yield* shownCrew);
          return yield* front.steer(threadId, verb);
        }),
    };

    yield* policies.verbs
      .install({ toolsFor: () => [crewCardTool(verbCrews, startReads, unreadPictures)] })
      .pipe(Scope.provide(scope));

    const activation = crewActivation(
      installer.pipe(
        Effect.provideService(CrewThreadDirectory, directory),
        Effect.provideService(CrewToolHost, toolHost),
        Effect.provideService(CrewMateHost, mateHost),
        Effect.provideService(ThreadToolPolicyRegistry, policies),
        Scope.provide(scope),
      ),
      engine.replaceTools,
    );

    yield* Deferred.succeed(link, {
      workspaceOf: (conversationId) =>
        frontOfConversation(conversationId)?.workspaceOf(conversationId) ??
        Effect.succeed(Option.none<WorkspaceSetup>()),
      seed: (input) => fronts.get(input.crew)?.seed(input) ?? Effect.succeed(null),
      agentOf: agentOfAsk,
      acquireCopy: (input) =>
        fronts.get(input.crew)?.acquireCopy(input) ??
        Effect.succeed({ _tag: "failed", detail: "the crew is gone" } as const),
      mateCopies,
      cardItemsIn: (conversationId) =>
        Effect.gen(function* () {
          const items: Array<string> = [];
          for (const front of fronts.values()) {
            const current = yield* front.state;
            const run = current.starting?.run ?? current.run;
            if (run === null || !isAtWork(current)) continue;
            if (run.from?.conversationId === conversationId && run.from.item !== undefined) {
              items.push(run.from.item);
            }
          }
          return items;
        }),
      // Each crew's line from the projection its card draws; a crewmate's own turns hear none.
      openRunsFor: (conversationId) =>
        crewOfConversation(conversationId) !== undefined
          ? Effect.succeed([])
          : Effect.map(
              Effect.forEach([...fronts.values()], (front) => front.service.latest),
              (crews) => [...refusedStarts.take(conversationId), ...crewOpenRunLines(crews)],
            ),
    });

    /* ------------------------------------------------------- boot */

    yield* listCrews;
    for (const crewId of yield* SubscriptionRef.get(crewList)) yield* frontOf(crewId);
    for (const crewId of yield* recoverIds) yield* frontOf(crewId);
    yield* listKept;
    // A run of the Mate's own ended: it may be the one that shipped a crew's work.
    yield* engine.runEnds.pipe(
      Stream.filter((conversationId) => crewOfConversation(conversationId) === undefined),
      Stream.runForEach(() => nextCrewsTurn),
      Effect.forkIn(scope),
    );
    yield* nextCrewsTurn;

    /**
     * The Mate is the one owner of its crews' leases, so at boot it lets go of each crew lease no
     * seat holds now: a writer removed before its release ran, or with no lease id recorded, and a
     * seated pool writer its crew records with no copy while no run is on (a lease whose release
     * failed as it was acquired). A copy the crew records is its crew's to give back: each crew's
     * boot (`Recovered`) gives back those nothing needs, never dropping work (`giveBackIdleCopies`).
     * A writer waiting for a free copy stays seated: its boot asks again, and gets back any lease
     * of its branch zcp still holds.
     */
    yield* Effect.gen(function* () {
      const read = yield* cli.inventory;
      if (read === undefined) return;
      const seated: Array<CrewSeat> = [];
      for (const [crew, front] of fronts) {
        const current = yield* front.state;
        for (const member of Object.values(current.members))
          if (member.pool !== null && (member.lane?.state !== "unheld" || isAtWork(current)))
            seated.push({ crew, handle: member.handle });
      }
      for (const { pool, branch } of unseatedLeases(read.lines, seated)) {
        const released = yield* cli.leaseReleaseHeld({ pool, branch });
        yield* Effect.logInfo("crew lease no seat holds", { branch, outcome: released.outcome });
      }
    }).pipe(Effect.forkIn(scope));

    const allFronts = Effect.sync(() => [...fronts.values()]);
    /** A put of a crew's files with its presses; `giving` only from HQ's own Give, never a client's. */
    const putFiles = (
      files: CrewFilesPut,
      principal: TurnPrincipal,
      giving?: BoardGiving,
    ): Effect.Effect<CrewFilesSaved, CrewCommandError> => {
      const named = files.crewId;
      const then = files.presses ?? [];
      const press = ({ front }: WrittenCrew, command: CrewCommand) =>
        front.service.pressOfPut(command, principal, giving);
      return writeThenPress(
        {
          ...(named === undefined
            ? {}
            : { named: { id: named, homes: home.list, recorded: recordedIds } }),
          write: Effect.gen(function* () {
            const crewId = named ?? nextCrewId(yield* usedCrewIds);
            const front = yield* frontOf(crewId);
            if (named === undefined || files.files.length > 0)
              yield* front.service.writeFiles({ crewId, files: files.files }, principal);
            return { crewId, front };
          }),
          // A put of no files writes nothing: only its presses run.
          ...(named !== undefined && files.files.length === 0 ? {} : { listCrews }),
          presses: then,
          press,
          takeBack:
            named === undefined ? (written) => press(written, { _tag: "removeCrew" }) : undefined,
          ended: startEnded(
            then,
            named === undefined
              ? Effect.sync(() => parseCrewHome("crew", files.files).definition?.name ?? null)
              : Effect.suspend(() => {
                  const front = fronts.get(named);
                  return front === undefined ? Effect.succeed(null) : nameOf(front);
                }),
            giving !== undefined,
          ),
        },
        scope,
        homeWrites,
      ).pipe(Effect.map(({ crewId }) => ({ crewId })));
    };
    const service: CrewEngineService = {
      // The front is served only once its crews' boots (the observer, the sweep) have run.
      booted: Effect.void,
      drain: Effect.flatMap(allFronts, (all) =>
        Effect.forEach(all, (front) => front.service.drain, { discard: true }),
      ),
      // A sign-in reaches each crew as an input of its record; there is no pass of its own to wait on.
      nextLoginReconciliation: Effect.never,
      snapshot: (crewId) =>
        crewId !== undefined
          ? framesOf(crewId)
          : Stream.concat(
              Stream.make(undefined),
              Stream.merge(SubscriptionRef.changes(crewList), Stream.fromPubSub(updateChanged)),
            ).pipe(
              Stream.mapEffect(() => shownCrew),
              Stream.changes,
              Stream.switchMap(framesOf),
            ),
      inventory: {
        snapshot: Effect.flatMap(allFronts, (all) =>
          Effect.forEach(all, (front) => front.service.latest),
        ),
        changes: Stream.fromPubSub(inventoryChanged),
      },
      heldTasks: Effect.flatMap(allFronts, (all) =>
        Effect.forEach(all, (front) => front.service.heldTasks),
      ).pipe(
        // A task one crew works and another has up next is worked.
        Effect.map(
          (held) =>
            new Map(
              held
                .flat()
                .sort(([, a], [, b]) => (a === b ? 0 : a === "waits" ? -1 : 1))
                .map(([task, hold, take]) => [
                  task,
                  { hold, ...(take === undefined ? {} : { take }) },
                ]),
            ),
        ),
      ),
      letGoOfTask: (task, take) =>
        Effect.flatMap(allFronts, (all) =>
          Effect.forEach(all, (front) => front.service.letGoOfTask(task, take)),
        ).pipe(Effect.map((recorded) => recorded.every(Boolean))),
      // Through the service's own doors, as a tab's put would go.
      giveTakenTask: makeCrewTakenGive({
        readFiles: (crewId) => service.readFiles(crewId),
        writeFiles: putFiles,
      }),
      updateFacts: Effect.map(
        Effect.flatMap(allFronts, (all) =>
          Effect.forEach(all, (front) => front.service.updateFacts),
        ),
        (facts) => ({
          idle: facts.every((fact) => fact.idle),
          blockers: facts.flatMap((fact) => fact.blockers),
        }),
      ),
      updateChanges: Stream.fromPubSub(updateChanged),
      subscribeUpdateChanges: subscribeUpdateChanges(updateChanged),
      readFiles: (crewId) => Effect.flatMap(frontOf(crewId), (front) => front.service.readFiles),
      writeFiles: (files, principal) => putFiles(files, principal),
      command: ({ crewId, pressId, ...press }, principal) =>
        Effect.flatMap(frontOf(crewId), (front) => {
          const ended = startEnded([press], nameOf(front));
          return front.service.command(press, principal, undefined, pressId).pipe(
            Effect.tapError(ended),
            Effect.tap(() => ended(null)),
          );
        }),
      taskPage: (input) =>
        Effect.flatMap(frontOf(input.crewId), (front) => front.service.taskPage(input)),
    };

    return Context.make(CrewEngine, service).pipe(
      Context.add(CrewThreadDirectory, directory),
      Context.add(CrewToolHost, toolHost),
    );
  });

/** The crew's front as a layer over the running engine and the crew's own services. */
export const engineCrewLayer = (installer: EngineCrewPolicyInstaller) =>
  Layer.effectContext(makeEngineCrew(installer));
