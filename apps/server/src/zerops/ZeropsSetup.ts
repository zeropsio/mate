/**
 * ZeropsSetup — a new Mate finishes its own setup, with no browser open.
 *
 * Two jobs, both from facts this container holds:
 *
 * - **It reports the setup** (`GET /setup.json`, `zeropsSetupSteps.ts`): the
 *   container is up; HQ admitted the project's key, which the Mate's Git
 *   presents too, or refused it (`ZeropsHqLink`); zcp's status file
 *   (`ZCP_STATUS_FILE`) for the runtimes; who asked for the
 *   stand-up (the Mate's birth record at its HQ, `ZeropsHqLink`) and who
 *   signed an agent in here (`ZeropsProjectSigners`, kept by HQ and sent on its
 *   link's `signers` frame) for the sign-in; the durable record for the stand-up.
 * - **It starts the stand-up**: once HQ names the person who asked for it and
 *   that person signed an agent in here, or an agent that stands in for their
 *   sign-in is ready (`standsInForSignIn`: never OpenCode's free models
 *   unless they chose them), it sends the ask into the Mate's main
 *   conversation, admitted as that person's session exactly as their send
 *   would be (D6). Once: the record lives in the server's database, so a
 *   restart repeats nothing. No client sends one.
 *
 * HQ keeps naming who asked after the stand-up ran; the record is what says
 * it ran.
 *
 * @module ZeropsSetup
 */
import {
  agentIdForProviderInstance,
  CommandId,
  ConversationId,
  type MatePersona,
  type ModelSelection,
  OrchestrationDispatchCommandError,
  ProviderInstanceId,
  type ServerProvider,
  type StandUpVerdict,
  type StandUpVerdictReading,
  standUpVerdictHandsOver,
  wakeId as standUpWakeIdOf,
  type ZeropsAgentAuthSnapshot,
  ZeropsUserId,
} from "@t3tools/contracts";
import type { HqMateState } from "@t3tools/shared/mateLink";
import { awaitUpdateCommitted } from "../update/UpdateCandidate.ts";
import { completionReceipt } from "@t3tools/shared/completionReceipt";
import { mateStandUpAsk } from "@t3tools/shared/userAsk";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { MateEngine, type ConversationView } from "../engine/MateEngine.ts";
import { ProjectionSnapshotQuery } from "../orchestration/Services/ProjectionSnapshotQuery.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { ProviderInstances } from "../spi/providerInstances.ts";
import { ServerCommandReadiness } from "../spi/serverCommandReadiness.ts";
import { ZeropsAgentAuth } from "./ZeropsAgentAuth.ts";
import { AUTOMATED_MODEL_SELECTION, ZeropsAutomation } from "./ZeropsAutomation.ts";
import {
  conversationSelection,
  mainConversationAgent,
  pickReadyAgentWithoutSignIn,
} from "./ZeropsBootstrapModel.ts";
import { overlayZeropsAgentAuth } from "./zeropsAgentProviderOverlay.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { ZeropsHqLink, type HqStanding } from "./ZeropsHqLink.ts";
import { ZeropsMateState } from "./ZeropsMateState.ts";
import { ZeropsProjectSigners, type ProjectSigners } from "./ZeropsProjectSigners.ts";
import { ZeropsStandUpReceipt } from "./ZeropsStandUpReceipt.ts";
import { ZeropsZcpStatus, type ZcpProcess, type ZcpStatus } from "./ZeropsZcpStatus.ts";
import { hasSetupMarker, readServiceVariableKeys } from "./zeropsSetupMarker.ts";
import { isTaskConversation } from "./ZeropsTasks.ts";
import { subscribeChanges } from "./zeropsChanges.ts";
import {
  procStartTime,
  runningStandUpProcess,
  sectionCall,
  setupDocument,
  standUpCommandIds,
  standUpDecision,
  neverStartedWords,
  verdictAsk,
  verdictHandOver,
  standUpAgents,
  standUpWaitOf,
  gitAccessOf,
  type SetupDocument,
  type StandUpCall,
} from "./zeropsSetupSteps.ts";

/**
 * How long a verdict's hand-over waits for its run to reach the agent or end: a session that opens
 * takes seconds; past this the run answers on the conversation itself.
 */
const HAND_OVER_WAIT = Duration.seconds(60);

const isDispatchError = Schema.is(OrchestrationDispatchCommandError);

/** How many of the latest stand-up calls are held: a section, its carry, and retries before. */
const STAND_UP_CALLS_HELD = 8;

/** The reads this needs from outside the process; a test hands in its own. */
export class ZeropsSetupReads extends Context.Service<
  ZeropsSetupReads,
  {
    /** Where the Mate stands with its HQ (`ZeropsHqLink`): linked, or why it is not. */
    readonly hq: Effect.Effect<HqStanding>;
    /**
     * The Mate's state as HQ answers now (`ZeropsMateState`): who asked for its stand-up, the
     * persona chosen then, whether it is automated; `null` while HQ is silent. Asked only while
     * the stand-up needs it.
     */
    readonly mate: Effect.Effect<HqMateState | null>;
    /** Who this server saw sign each login in (`ZeropsProjectSigners`). */
    readonly signers: Effect.Effect<ProjectSigners>;
    /** The agents people sign in to, as the agent-auth feed says them (`ZeropsAgentAuth`). */
    readonly agents: Effect.Effect<ZeropsAgentAuthSnapshot["agents"]>;
    /** The zcp service's variables as they stand now; `undefined` when unknown. */
    readonly serviceVariables: Effect.Effect<ReadonlyArray<string> | undefined>;
    /** Whether a process is provably gone: its PID absent, or reused under another start time. */
    readonly processGone: (process: ZcpProcess) => Effect.Effect<boolean>;
    /**
     * The provider instances as the model picker sees them: the agents people sign in to by the
     * agent-auth feed (`overlayZeropsAgentAuth`), every other driver by its own probe.
     */
    readonly providers: Effect.Effect<ReadonlyArray<ServerProvider>>;
    /**
     * The Mate's default model (its settings' `defaultModelSelection`): OpenCode's free models
     * stand in for a sign-in only once its person chose them there (`standsInForSignIn`).
     */
    readonly defaultModel: Effect.Effect<ModelSelection | null>;
    /** What an automated Mate's agents start on: its organization's model (`ZeropsAutomation`). */
    readonly automatedModel: Effect.Effect<ModelSelection>;
    /**
     * Gives the Mate the persona chosen when it was made (`HqMateState.standupPersona`), unless it
     * holds one: a persona its person set since is theirs to keep.
     */
    readonly takePersona: (persona: MatePersona) => Effect.Effect<void>;
    /**
     * The change streams of what decides whether the stand-up may go: the link (`hq`), the
     * sign-ins (`signers`), the agent-auth feed (`agents`), the providers (`providers`) and the
     * settings (`defaultModel`).
     */
    readonly changes: ReadonlyArray<Stream.Stream<unknown>>;
  }
>()("t3/zerops/ZeropsSetup/ZeropsSetupReads") {}

export class ZeropsSetup extends Context.Service<
  ZeropsSetup,
  {
    /** `GET /setup.json`'s document. */
    readonly document: Effect.Effect<SetupDocument>;
    /** Whether the stand-up the file says runs lost its zcp MCP process, provably. */
    readonly standUpGone: (status: ZcpStatus | undefined) => Effect.Effect<boolean>;
    /**
     * zcp's stand-up verdict as the file says it now, then at each change of the file that moves
     * it (`subscribeZeropsStandUpVerdict`): signed-in readers only — its rows name services and
     * causes, which the public document never carries.
     */
    readonly verdictChanges: Stream.Stream<StandUpVerdictReading>;
    /**
     * A `zerops_standup` call an agent of this server started (`ZeropsCheckRelay`, its stand-up
     * relay): the turn
     * zcp's section waits on is read off the calls (`sectionCall`). Held in memory: every start of
     * the Mate's unit fails a section left running (zcp's `MarkLaunch`), so none outlives them.
     */
    readonly noteStandUpCall: (call: StandUpCall) => Effect.Effect<void>;
    /** A look at whether the stand-up may go returned; not an in-flight send. */
    readonly nextLook: Effect.Effect<void>;
    /** The initial stand-up or flip worker has terminated. */
    readonly finished: Effect.Effect<void>;
    /** Receipt: the initial wait ended as sent, failed, skipped or not asked. */
    readonly awaitStandUp: Effect.Effect<void>;
    /**
     * Where zcp's verdict says its stand-up failed: one agent turn carrying that verdict, started
     * for the caller, by Zerops user id; true once it went, false where no agent of theirs may run
     * it. Anywhere else, one manual attempt after a failed send, only for its recorded asker,
     * as the record names them. True once an attempt went, whether it then
     * starts or ends failed again (the setup document says which); false where there is no failed
     * send of theirs to try again — none recorded, not failed, someone else's, or another attempt
     * took it first. A failure to read or write the record is an error, never a false.
     */
    readonly retry: (
      userId: ZeropsUserId,
    ) => Effect.Effect<boolean, OrchestrationDispatchCommandError>;
  }
>()("t3/zerops/ZeropsSetup") {}

export interface StandUpRow {
  readonly threadId: string;
  readonly commandId: string;
  readonly startedAt: string;
  /** `RAN` and `TERMINAL` below name its sources. */
  readonly source: string;
  readonly userId: ZeropsUserId;
}

/**
 * A project's stand-up record: read, and claimed unless one is recorded (whether this call
 * recorded it). Neither ever answers absent or not-claimed for a read or a write that failed.
 */
export const standUpRecord = (sql: SqlClient.SqlClient, projectId: string) => ({
  recordOf: sql<{
    readonly threadId: string;
    readonly commandId: string;
    readonly startedAt: string;
    readonly source: string;
    readonly userId: ZeropsUserId;
  }>`
    SELECT thread_id AS "threadId", command_id AS "commandId", started_at AS "startedAt",
      source, user_id AS "userId"
    FROM zerops_stand_ups WHERE project_id = ${projectId}
  `.pipe(Effect.map((rows): StandUpRow | undefined => rows[0])),
  claim: (row: StandUpRow) =>
    sql`
      INSERT INTO zerops_stand_ups
        (project_id, thread_id, command_id, user_id, source, started_at)
      VALUES (${projectId}, ${row.threadId}, ${row.commandId}, ${row.userId}, ${row.source}, ${row.startedAt})
      ON CONFLICT (project_id) DO NOTHING
      RETURNING project_id
    `.pipe(Effect.map((inserted) => inserted.length === 1)),
});

/**
 * A record's source. `server:claimed`: a send on its way, resumed after a restart unless its wake
 * was armed. `server`: it went out. `none` (nobody asked), `skipped` (the conversation was
 * under way): settled without one. `browser`, `browser:claimed`: a stand-up a browser sent before
 * the server stood every Mate up itself — one that ran, whatever came of it.
 */
const RAN: ReadonlySet<string> = new Set([
  "server",
  "server:claimed",
  "browser",
  "browser:claimed",
]);
/** The sources after which nothing is left to do. */
const TERMINAL: ReadonlySet<string> = new Set([
  "server:failed",
  "server",
  "browser",
  "browser:claimed",
  "none",
  "skipped",
]);

const makeZeropsSetup = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const reads = yield* ZeropsSetupReads;
  const sql = yield* SqlClient.SqlClient;
  const projection = yield* ProjectionSnapshotQuery;
  const readiness = yield* ServerCommandReadiness;
  const crypto = yield* SecureRandom.SecureRandom;
  const engine = yield* MateEngine;
  const environment = config.zerops;
  const projectId = environment?.projectId ?? "";
  const nowIso = Effect.map(DateTime.now, DateTime.formatIso);
  const startedAtMs = yield* Clock.currentTimeMillis;
  const startedAt = yield* nowIso;
  const gitAt = yield* Ref.make<string | undefined>(undefined);
  const signinAt = yield* Ref.make<string | undefined>(undefined);
  // The wait's end, read by the tasks too: an automated Mate takes none before it.
  const receipt = yield* ZeropsStandUpReceipt;
  const attempts = yield* Semaphore.make(1);

  /* ---------------------------------------------------------- the record */

  const records = standUpRecord(sql, projectId);
  const recordOf = records.recordOf;
  // A claim whose write failed leaves the stand-up unknown until a write or a read succeeds.
  const claimUnwritten = yield* Ref.make(false);

  /**
   * Records a stand-up unless one is recorded; whether this call recorded it. A failed write fails:
   * the look that made it ends unsettled and looks again at the next change.
   */
  const claim = (row: StandUpRow) =>
    records.claim(row).pipe(
      Effect.tap(() => Ref.set(claimUnwritten, false)),
      Effect.tapError(() => Ref.set(claimUnwritten, true)),
    );

  /** A send that failed is final until its asker explicitly tries again. */
  const fail = (commandId: string) =>
    sql`UPDATE zerops_stand_ups SET source = 'server:failed'
        WHERE project_id = ${projectId} AND command_id = ${commandId}
          AND source = 'server:claimed'`.pipe(Effect.asVoid);

  /** A claim resumed that nobody can be sent as: settled, as nobody asked. */
  const settleTaken = (commandId: string) =>
    sql`UPDATE zerops_stand_ups SET source = 'none'
        WHERE project_id = ${projectId} AND command_id = ${commandId}
          AND source = 'server:claimed'`.pipe(
      Effect.asVoid,
      Effect.catch(() => Effect.void),
    );

  /** Records whom a claim that names nobody is sent for; whether it was written. */
  const nameAsker = (commandId: string, userId: ZeropsUserId) =>
    sql`UPDATE zerops_stand_ups SET user_id = ${userId}
        WHERE project_id = ${projectId} AND command_id = ${commandId}
          AND source = 'server:claimed' AND user_id = ''`.pipe(
      Effect.result,
      Effect.map((written) => written._tag === "Success"),
    );

  /** A claim on its way went out: its record stands for good. */
  const confirm = (commandId: string) =>
    sql`UPDATE zerops_stand_ups SET source = 'server'
        WHERE project_id = ${projectId} AND command_id = ${commandId}
          AND source = 'server:claimed'`.pipe(
      Effect.asVoid,
      Effect.catch(() => Effect.void),
    );

  /* ---------------------------------------------------------- the facts */

  const latch = (ref: Ref.Ref<string | undefined>, reached: boolean) =>
    Effect.gen(function* () {
      const at = yield* Ref.get(ref);
      if (at !== undefined || !reached) return at;
      const now = yield* nowIso;
      yield* Ref.set(ref, now);
      return now;
    });

  const statusSource = yield* ZeropsZcpStatus;
  const status = statusSource.current;

  const standUpGone = (read: ZcpStatus | undefined) => {
    const process = runningStandUpProcess(read);
    return process === undefined ? Effect.succeed(false) : reads.processGone(process);
  };

  /** The stand-up calls this server's agents started, the latest last; a few are enough. */
  const calls = yield* Ref.make<ReadonlyArray<StandUpCall>>([]);
  const noteStandUpCall = (call: StandUpCall) =>
    Ref.update(calls, (held) => [...held, call].slice(-STAND_UP_CALLS_HELD));

  /** A turn's state from the engine's run, ended or not; none when it holds no such run. */
  const engineTurnState = (
    found:
      | { readonly wakeId: ReturnType<typeof standUpWakeIdOf> }
      | { readonly providerTurnId: string },
  ) =>
    Effect.map(engine.runOf(found), (run) =>
      run === undefined
        ? undefined
        : run.end === null
          ? ("running" as const)
          : run.end.kind === "completed"
            ? ("done" as const)
            : ("failed" as const),
    );

  /** The stand-up's own run on the engine. */
  const standUpTurnOf = (record: StandUpRow) =>
    engineTurnState({
      wakeId: standUpWakeIdOf(ConversationId.make(record.threadId), "standup", record.commandId),
    });

  /** The turn zcp's section waits on: the engine's run that turn went into. */
  const sectionStateOf = (read: ZcpStatus | undefined) =>
    Effect.gen(function* () {
      const call = sectionCall(read, yield* Ref.get(calls));
      if (call?.turnId === undefined) return undefined;
      return yield* engineTurnState({ providerTurnId: call.turnId });
    });

  const document = Effect.gen(function* () {
    const variables = yield* reads.serviceVariables;
    const standing = yield* reads.hq;
    const git = gitAccessOf(
      standing,
      yield* latch(gitAt, standing.kind === "linked"),
      (yield* Clock.currentTimeMillis) - startedAtMs,
    );
    const marked = variables !== undefined && hasSetupMarker(variables);
    // A record the server cannot read now, or could not write, says the stand-up is unknown, never
    // pending.
    const read = yield* Effect.result(Effect.flatMap(recordOf, seenOnEngine));
    const record = read._tag === "Failure" ? undefined : read.success;
    const unread =
      read._tag === "Failure" || (record === undefined && (yield* Ref.get(claimUnwritten)));
    const ran = record !== undefined && RAN.has(record.source);
    // A claim not sent yet may still wait for its asker's sign-in.
    const sent = ran && record.source !== "server:claimed";
    const signedInAt = yield* Ref.get(signinAt);
    // Only a marked Mate whose stand-up is still pending says why it waits: a Mate made before
    // has no stand-up of the server's, and a settled one has its record.
    const pending = marked && !unread && record === undefined;
    const hq = pending ? standing : undefined;
    // Who asked, from HQ, where a marked Mate's record cannot say it: a stand-up still pending,
    // or — settled as never due — a sign-in not seen yet. One that ran has its sign-in in its
    // record.
    const mate =
      marked && (pending || (!sent && signedInAt === undefined)) && standing.kind === "linked"
        ? Option.fromNullishOr(yield* reads.mate)
        : Option.none<HqMateState>();
    const requestedBy = Option.getOrUndefined(mate)?.standupRequestedBy ?? undefined;
    const signers = yield* reads.signers;
    const readyWithoutSignIn =
      marked &&
      pickReadyAgentWithoutSignIn(yield* reads.providers, yield* reads.defaultModel) !== undefined;
    const signedIn =
      sent ||
      readyWithoutSignIn ||
      (Option.isSome(mate) &&
        (requestedBy === undefined
          ? Object.keys(signers).length > 0
          : standUpAgents(yield* reads.agents, signers, requestedBy).length > 0));
    // The sign-in is known from a stand-up that ran, from HQ's word, or once seen: a step once
    // done stays done.
    const signinKnown = ran || marked || signedInAt !== undefined;
    const zcpStatus = yield* status;
    return setupDocument({
      now: yield* nowIso,
      startedAt,
      git,
      status: zcpStatus,
      requestedBy,
      standUpWait: hq === undefined ? undefined : standUpWaitOf(hq),
      signinAt: yield* latch(signinAt, signedIn),
      record: unread
        ? "unread"
        : record === undefined
          ? undefined
          : {
              startedAt: record.startedAt,
              ran,
              claimed: record.source.endsWith(":claimed"),
              failed: record.source === "server:failed",
            },
      // HQ's record carries its ask from the write that made it (audit B3), and names nobody:
      // a Mate with no stand-up to run.
      nobodyAsked: pending && Option.getOrUndefined(mate)?.standupRequestedBy === null,
      standUpTurn: ran ? yield* standUpTurnOf(record) : undefined,
      standUpProcessGone: yield* standUpGone(zcpStatus),
      sectionTurn: yield* sectionStateOf(zcpStatus),
      unknown: [
        ...(signinKnown ? [] : (["signin"] as const)),
        ...(marked || unread || record !== undefined || zcpStatus?.standup?.verdict !== undefined
          ? []
          : (["standup"] as const)),
      ],
    });
  });

  /* ---------------------------------------------------------- the stand-up */

  /** A stand-up settled as never due is nobody's. */
  const NOBODY = ZeropsUserId.make("");

  /** Settles the stand-up as never due; whether there is nothing left to do. */
  const settle = (source: "none" | "skipped") =>
    Effect.gen(function* () {
      const at = yield* nowIso;
      yield* claim({ threadId: "", commandId: source, userId: NOBODY, source, startedAt: at });
      return true;
    });

  /* ---------------------------------------------------------- the stand-up on the engine */

  /**
   * The Mate's own conversation on the engine (the one its agent is the Mate's), or the one
   * named; `unknown` while the engine cannot read every conversation — never taken for none.
   */
  const engineConversation = (id?: ConversationId) =>
    Effect.map(engine.conversations, (list) => {
      // The tasks' conversation, or an older task's own, is the tasks', never the Mate's own.
      const found = list.views.find((view) =>
        id === undefined
          ? view.agent?.profile.kind === "mate" && !isTaskConversation(view.conversationId)
          : view.conversationId === id,
      );
      return found !== undefined || list.complete ? found : ("unknown" as const);
    });

  /** Whether the conversation has heard from the person. */
  const spokenIn = (view: ConversationView | undefined) => view?.lastPerson != null;

  const restoreForSetup = (conversationId: ConversationId, startedBy: ZeropsUserId) =>
    Effect.gen(function* () {
      const result = yield* engine.deliver(
        conversationId,
        { _tag: "Unarchive" },
        CommandId.make(`standup-restore:${yield* crypto.uuidV4()}`),
        { kind: "standup", startedBy },
      );
      return result._tag === "Accepted";
    });

  /** The project's default model, where a V1 project still holds one; none on a new Mate. */
  const projectDefault = projection.getActiveProjectByWorkspaceRoot(config.cwd).pipe(
    Effect.map((found) => Option.getOrUndefined(found)?.defaultModelSelection ?? null),
    Effect.orElseSucceed(() => null),
  );

  /** The wake a recorded stand-up armed, and the run it started (none until it fired). */
  const recordedRun = (record: StandUpRow) =>
    engine.runOf({
      wakeId: standUpWakeIdOf(ConversationId.make(record.threadId), "standup", record.commandId),
    });

  /**
   * The record as a reader takes it: a stand-up the engine ended before it provably reached the
   * agent (its admission refused, its session never opened, its send refused) is a failed send,
   * as V1 records one. A claim whose run stands went out, whether or not `confirm` was written.
   */
  const seenOnEngine = (record: StandUpRow | undefined) =>
    Effect.gen(function* () {
      if (record?.source !== "server" && record?.source !== "server:claimed") return record;
      const run = yield* recordedRun(record);
      if (run === undefined) return record;
      // Only a stand-up that provably never reached the agent is a failed send: one whose
      // delivery is unknown may be in the agent already, and V1 never sends one twice.
      return run.end?.kind === "failed" && run.reachedAgent === false
        ? { ...record, source: "server:failed" }
        : { ...record, source: "server" };
    });

  /**
   * One look, on the engine: the same decision as V1's (who asked, who signed in, what is
   * ready, whether the conversation is under way), but the stand-up goes as a wake for the
   * principal it names — the person who asked — into the Mate's conversation, which it gives
   * its agent first. The wake's run is admitted like any run, by the engine (D6); a refusal
   * reads as V1's failed send (`seenOnEngine`), so its asker may retry.
   */
  const tickOnEngine = (pressed: boolean) =>
    Effect.gen(function* () {
      const held = yield* recordOf;
      if (held !== undefined && TERMINAL.has(held.source)) return true;
      const resuming = held?.source === "server:claimed" ? held : undefined;
      const hq = yield* reads.hq;
      if (hq.kind !== "linked") return false;
      const mate = yield* reads.mate;
      // HQ silent: looked at again at the next change.
      if (mate === null) return false;
      const asker = mate.standupRequestedBy ?? undefined;
      // An automated Mate runs on the organization's key only: its OpenCode, nobody's sign-in.
      const automated = mate.automated === true;
      // Taken as the stand-up is decided, so its first turn already runs with it.
      const takePersona =
        mate.standupPersona === undefined ? Effect.void : reads.takePersona(mate.standupPersona);
      const allProviders = yield* reads.providers;
      const providers = automated
        ? allProviders.filter(
            (provider) => provider.instanceId === AUTOMATED_MODEL_SELECTION.instanceId,
          )
        : allProviders;
      // An automated Mate's OpenCode is its organization's choice, made for it.
      const defaultModel = automated ? AUTOMATED_MODEL_SELECTION : yield* reads.defaultModel;
      const signers = automated ? {} : yield* reads.signers;
      const agents = automated ? [] : yield* reads.agents;
      const requestedBy =
        resuming === undefined || resuming.userId === NOBODY ? asker : resuming.userId;
      // Written before anything is armed or confirmed: only the person recorded may retry.
      if (resuming?.userId === NOBODY && requestedBy !== undefined) {
        if (!(yield* nameAsker(resuming.commandId, requestedBy))) return false;
      }
      const read = yield* engineConversation(
        resuming === undefined ? undefined : ConversationId.make(resuming.threadId),
      );
      // A conversation the engine cannot read now may be the Mate's: look again when it moves.
      if (read === "unknown") return false;
      const main = read;
      if (resuming !== undefined) {
        const armed = yield* Effect.result(engine.wakeHeld("standup", resuming.commandId));
        // Unread, the wake may be armed: failing the claim would let a retry arm a second one.
        if (armed._tag === "Failure") return false;
        if (armed.success) {
          yield* confirm(resuming.commandId);
          return true;
        }
        // The person started without it: sent now, it would cut into their work.
        if (!pressed && requestedBy !== undefined && spokenIn(main)) {
          yield* fail(resuming.commandId);
          return true;
        }
      }
      if (requestedBy === undefined && resuming !== undefined) {
        yield* spokenIn(main) ? confirm(resuming.commandId) : settleTaken(resuming.commandId);
        return true;
      }
      if (requestedBy === undefined) return yield* settle("none");
      const decision = standUpDecision({
        recorded: false,
        requestedBy,
        agent: mainConversationAgent({
          conversation: main,
          agents: standUpAgents(agents, signers, requestedBy),
          ready: pickReadyAgentWithoutSignIn(
            providers,
            defaultModel,
            conversationSelection(main)?.modelSelection.instanceId,
          ),
          projectDefault: yield* projectDefault,
          automatedModel: automated ? yield* reads.automatedModel : undefined,
          providers,
        }),
        spoken: resuming === undefined && spokenIn(main),
        verdict: (yield* status)?.standup?.verdict,
      });
      // zcp stands the pooled parts up itself: the server starts none, now or later.
      if (decision.kind === "zcp") {
        // The persona chosen at Add is the Mate's whoever stands it up.
        yield* takePersona;
        if (resuming === undefined) return yield* settle("none");
        yield* settleTaken(resuming.commandId);
        return true;
      }
      if (decision.kind === "spoken") {
        yield* takePersona;
        return yield* settle("skipped");
      }
      if (decision.kind !== "start") return false;

      const now = yield* nowIso;
      const conversationId = ConversationId.make(
        resuming?.threadId ?? main?.conversationId ?? (yield* crypto.uuidV4()),
      );
      const ids =
        resuming === undefined
          ? standUpCommandIds(conversationId)
          : { commandId: resuming.commandId, messageId: resuming.commandId };
      if (resuming === undefined) {
        const claimed = yield* claim({
          threadId: conversationId,
          commandId: ids.commandId,
          userId: decision.userId,
          source: "server:claimed",
          startedAt: now,
        });
        if (!claimed) return false;
      }
      const sent = yield* Effect.gen(function* () {
        yield* takePersona;
        if (pressed && main?.archived) {
          if (!(yield* restoreForSetup(conversationId, decision.userId))) return false;
        }
        if (!(yield* engine.assignAgent(conversationId, decision.agent))) {
          return false;
        }
        yield* engine.wake({
          conversationId,
          kind: "standup",
          key: ids.commandId,
          principal: { kind: "standup", startedBy: decision.userId },
          text: mateStandUpAsk(mate.standupUnset ?? []),
          dueAt: yield* Clock.currentTimeMillis,
        });
        return true;
      }).pipe(
        Effect.catch((error) =>
          Effect.logWarning("zerops setup: the stand-up did not go out", {
            reason: error.message,
          }).pipe(Effect.as(false)),
        ),
      );
      if (!sent) {
        yield* fail(ids.commandId);
        return true;
      }
      yield* confirm(ids.commandId);
      yield* Effect.logInfo("zerops setup: the stand-up went out on the engine", {
        conversationId,
      });
      return true;
    }).pipe(
      Effect.catchCause(() =>
        Effect.gen(function* () {
          // Unread now, the claim is looked at again at the next change.
          const read = yield* Effect.result(recordOf);
          if (read._tag === "Failure" || read.success?.source !== "server:claimed") return false;
          // Failed with nobody recorded, nobody could try it again.
          if (read.success.userId === NOBODY) return false;
          // Unwritten, the claim still stands and is looked at again.
          return (yield* Effect.result(fail(read.success.commandId)))._tag === "Success";
        }),
      ),
    );

  const looked = completionReceipt();

  /** One look. */
  const step = tickOnEngine;

  /**
   * Until the stand-up is settled: one look now, then one after each change of what decides it
   * (its reads' inputs, and the engine's conversations: one spoken in, or readable again).
   */
  const wait = Effect.gen(function* () {
    // Subscribed before anything is read, so no change after a look goes unheard.
    const moved = yield* subscribeChanges([...reads.changes, engine.changes]);
    const variables = yield* reads.serviceVariables;
    const marked = variables !== undefined && hasSetupMarker(variables);
    yield* readiness.await;
    // A Mate the new press did not make has no stand-up of the server's, and never looks.
    if (!marked) {
      yield* receipt.settle;
      return;
    }
    while (true) {
      if (yield* attempts.withPermit(step(false)).pipe(Effect.ensuring(looked.complete))) {
        yield* receipt.settle;
        return;
      }
      yield* moved;
    }
  }).pipe(Effect.scoped);

  let finished = Effect.void;
  if (environment !== undefined && isZeropsEnvironment(config)) {
    // A dark candidate sets nothing up until the loader commits it (C3c).
    const worker = yield* Effect.forkScoped(awaitUpdateCommitted.pipe(Effect.andThen(wait)));
    finished = Fiber.join(worker).pipe(Effect.orDie);
  } else {
    yield* receipt.settle;
  }

  /**
   * zcp's failed verdict handed to an agent: one turn in the Mate's conversation, for `userId`,
   * carrying every row as zcp wrote it, admitted like any run (D6). Once per verdict: its wake key
   * is the verdict's, and a run it started already answers as gone; one that ended before it
   * reached the agent handed nothing over, and a press starts the next (`verdictHandOver`). The
   * conversation keeps its own agent; one with none is given the caller's, as the stand-up gives
   * one (`mainConversationAgent`). Refused (false) before anything
   * is armed where no agent may run it for the caller; once armed, answered by the run: it reached
   * the agent (true), or it ended before it did — a failure carrying the run's own reason.
   */
  const sendVerdict = (userId: ZeropsUserId, startedAt: string, verdict: StandUpVerdict) =>
    Effect.gen(function* () {
      const main = yield* engineConversation();
      if (main === "unknown") return false;
      const conversationId = main?.conversationId ?? ConversationId.make(yield* crypto.uuidV4());
      const stands = yield* verdictHandOver(engine.runOf, conversationId, startedAt, verdict);
      if (stands.kind === "went") return true;
      const { key, wakeId } = stands.next;
      // Whether the Mate is automated is HQ's: silent, nobody's agent is chosen for it.
      const mate = yield* reads.mate;
      if (mate === null) return false;
      const automated = mate.automated === true;
      const allProviders = yield* reads.providers;
      const providers = automated
        ? allProviders.filter(
            (provider) => provider.instanceId === AUTOMATED_MODEL_SELECTION.instanceId,
          )
        : allProviders;
      const mayRun = automated
        ? []
        : standUpAgents(yield* reads.agents, yield* reads.signers, userId);
      const defaultModel = automated ? AUTOMATED_MODEL_SELECTION : yield* reads.defaultModel;
      const own = main?.agent ?? null;
      if (own !== null) {
        // Its own agent, as the run's admission will judge it for the caller.
        const agentId = agentIdForProviderInstance(own.instanceId);
        const runs =
          automated ||
          (agentId === undefined
            ? pickReadyAgentWithoutSignIn(
                providers,
                defaultModel,
                ProviderInstanceId.make(own.instanceId),
              )?.instanceId === own.instanceId
            : mayRun.includes(agentId));
        if (!runs) return false;
        if (main?.archived && !(yield* restoreForSetup(conversationId, userId))) return false;
      } else {
        const agent = mainConversationAgent({
          conversation: main,
          agents: mayRun,
          ready: pickReadyAgentWithoutSignIn(providers, defaultModel),
          projectDefault: yield* projectDefault,
          automatedModel: automated ? yield* reads.automatedModel : undefined,
          providers,
        });
        if (agent === undefined || !(yield* engine.assignAgent(conversationId, agent)))
          return false;
      }
      // Subscribed before it is armed, so its run's first move is heard.
      const moved = yield* subscribeChanges([engine.changes]);
      yield* engine.wake({
        conversationId,
        kind: "standup",
        key,
        principal: { kind: "standup", startedBy: userId },
        text: verdictAsk(verdict),
        dueAt: yield* Clock.currentTimeMillis,
      });
      const outcome = yield* Effect.gen(function* () {
        while (true) {
          const run = yield* engine.runOf({ wakeId });
          if (run?.reachedAgent === true) return { reached: true as const };
          if (run?.end != null) return { reached: false as const, end: run.end };
          yield* moved;
        }
      }).pipe(Effect.timeoutOption(HAND_OVER_WAIT));
      // Still on its way at the deadline: armed, its run answers on the conversation itself.
      if (Option.isNone(outcome) || outcome.value.reached) {
        yield* Effect.logInfo("zerops setup: zcp's failed verdict went to the agent", {
          conversationId,
        });
        return true;
      }
      const { end } = outcome.value;
      return yield* Effect.fail(
        new OrchestrationDispatchCommandError({
          message: neverStartedWords(end),
        }),
      );
    }).pipe(Effect.scoped);

  const retry = (userId: ZeropsUserId) =>
    attempts
      .withPermit(
        Effect.gen(function* () {
          const standup = (yield* status)?.standup;
          const verdict = standup?.verdict;
          if (standup !== undefined && verdict !== undefined)
            return standUpVerdictHandsOver(verdict)
              ? yield* sendVerdict(userId, standup.callStartedAt, verdict)
              : false;
          // A closed connection interrupts this call; a claim left half way has nobody to send it.
          return yield* Effect.uninterruptible(
            Effect.gen(function* () {
              const stored = yield* recordOf;
              const held = yield* seenOnEngine(stored);
              if (
                stored === undefined ||
                held?.source !== "server:failed" ||
                // One that names nobody is its asker's at HQ, as a claim is (`step`).
                (held.userId === NOBODY ? (yield* reads.mate)?.standupRequestedBy : held.userId) !==
                  userId
              )
                return false;
              const id = `mate-standup-${held.threadId}-${yield* crypto.uuidV4()}`;
              const changed = yield* sql`UPDATE zerops_stand_ups
            SET source = 'server:claimed', user_id = ${userId}, command_id = ${id}, started_at = ${yield* nowIso}
            WHERE project_id = ${projectId} AND command_id = ${held.commandId}
              AND source = ${stored.source}
            RETURNING project_id`;
              if (changed.length === 0) return false;
              // One attempt now. If prerequisites have disappeared, end visibly rather than leave a claim.
              if (!(yield* step(true))) yield* fail(id);
              return true;
            }),
          );
        }),
      )
      .pipe(
        Effect.mapError((cause) =>
          isDispatchError(cause)
            ? cause
            : new OrchestrationDispatchCommandError({
                message: "The setup could not be started again.",
                cause,
              }),
        ),
      );

  /**
   * A failed verdict with where its hand-over stands, read again as the engine moves until its run
   * reached the agent: from then on nothing about it changes.
   */
  const handOverReadings = (startedAt: string, verdict: StandUpVerdict) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const moved = yield* subscribeChanges([engine.changes]);
        const look = Effect.gen(function* () {
          const main = yield* engineConversation();
          if (main === "unknown") return { settled: false, reading: { verdict, startedAt } };
          const stands =
            main === undefined
              ? undefined
              : yield* verdictHandOver(engine.runOf, main.conversationId, startedAt, verdict);
          const handedOver =
            stands?.kind === "went"
              ? { kind: "went" as const }
              : stands?.kind === "open" && stands.words !== null
                ? { kind: "failed" as const, words: stands.words }
                : null;
          return {
            settled: stands?.kind === "went" && stands.settled,
            reading: { verdict, startedAt, handedOver },
          };
        });
        return Stream.concat(
          Stream.fromEffect(look),
          Stream.fromEffectRepeat(Effect.andThen(moved, look)),
        ).pipe(
          Stream.takeUntil(({ settled }) => settled),
          Stream.map(({ reading }): StandUpVerdictReading => reading),
        );
      }),
    );
  const verdictNow = Effect.map(status, (read) => read?.standup);
  // Armed before the first read, so a change between the two is heard.
  const verdictChanges = Stream.unwrap(
    Effect.map(statusSource.changes, (watch) =>
      Stream.concat(
        Stream.fromEffect(verdictNow),
        Stream.fromEffectRepeat(Effect.andThen(watch.next, verdictNow)),
      ),
    ),
  ).pipe(
    Stream.changesWith(
      (a, b) =>
        a?.callStartedAt === b?.callStartedAt &&
        JSON.stringify(a?.verdict) === JSON.stringify(b?.verdict),
    ),
    Stream.switchMap((standup): Stream.Stream<StandUpVerdictReading> => {
      const verdict = standup?.verdict;
      return standup === undefined || verdict === undefined
        ? Stream.succeed({ verdict: null })
        : standUpVerdictHandsOver(verdict)
          ? handOverReadings(standup.callStartedAt, verdict)
          : Stream.succeed({ verdict, startedAt: standup.callStartedAt });
    }),
    Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
  );

  return ZeropsSetup.of({
    document,
    standUpGone,
    verdictChanges,
    noteStandUpCall,
    retry,
    finished,
    nextLook: Effect.suspend(looked.next),
    awaitStandUp: receipt.await,
  });
});

/* ------------------------------------------------------------ the live reads */

/**
 * Whether a process zcp named is provably gone, as zcp's own liveness reads it (the work
 * sessions' `isProcessAlive`): its PID is no process, or a process whose start time is not the
 * one zcp wrote. A PID that answers but whose start time does not read — no `/proc`, as off
 * Linux, or zcp wrote none — is alive: never a death over an unreadable clock.
 */
const zcpProcessGone = (fs: FileSystem.FileSystem, zcp: ZcpProcess) =>
  Effect.gen(function* () {
    // Signal 0 only asks: no such process is ESRCH; a process of another user answers EPERM.
    const absent = yield* Effect.try({
      try: () => process.kill(zcp.pid, 0),
      catch: (error) => (error as NodeJS.ErrnoException).code,
    }).pipe(Effect.match({ onSuccess: () => false, onFailure: (code) => code === "ESRCH" }));
    if (absent) return true;
    if (zcp.start === "") return false;
    const start = yield* fs.readFileString(`/proc/${zcp.pid}/stat`).pipe(
      Effect.map(procStartTime),
      Effect.orElseSucceed(() => undefined),
    );
    return start !== undefined && start !== zcp.start;
  });

/**
 * The live reads: who asked for the stand-up, from the link to HQ; who signed
 * each login in, as this server saw it; the zcp service's variables from the
 * platform's live env store (`ZeropsEnvironment.envStorePath`, rewritten seconds
 * after a change, no restart) and this process's own environment; whether a
 * process zcp's status file names is gone.
 */
export const liveReadsLayer = Layer.effect(
  ZeropsSetupReads,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const link = yield* ZeropsHqLink;
    const hqState = yield* ZeropsMateState;
    const projectSigners = yield* ZeropsProjectSigners;
    const instances = yield* ProviderInstances;
    const agentAuth = yield* ZeropsAgentAuth;
    const automation = yield* ZeropsAutomation;
    const settings = yield* ServerSettingsService;
    const zerops = (yield* ServerConfig.ServerConfig).zerops;
    return ZeropsSetupReads.of({
      hq: link.standing,
      mate: hqState.current,
      signers: projectSigners.signers,
      agents: Effect.map(agentAuth.latest, (snapshot) => snapshot.agents),
      serviceVariables: readServiceVariableKeys(zerops?.envStorePath).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
      ),
      processGone: (zcp) => zcpProcessGone(fs, zcp),
      providers: Effect.zipWith(instances.providers, agentAuth.latest, overlayZeropsAgentAuth),
      // Unread, nothing was chosen: the Mate waits for its person's sign-in.
      defaultModel: settings.getSettings.pipe(
        Effect.map((current) => current.defaultModelSelection),
        Effect.catch((error) =>
          Effect.logWarning("zerops setup: the Mate's default model was not read", {
            reason: error.message,
          }).pipe(Effect.as(null)),
        ),
      ),
      automatedModel: automation.modelSelection,
      takePersona: (persona) =>
        settings
          .updateSettingsFrom(
            Effect.map(
              (current) =>
                [current.persona === null ? { patch: { persona } } : null, undefined] as const,
            ),
          )
          .pipe(
            Effect.asVoid,
            Effect.catch((error) =>
              Effect.logWarning("zerops setup: the persona chosen at its making was not taken", {
                reason: error.message,
              }),
            ),
          ),
      changes: [
        link.changes,
        projectSigners.changes,
        agentAuth.changes,
        instances.changes,
        settings.streamChanges,
      ],
    });
  }),
);

export const layer = Layer.effect(ZeropsSetup, makeZeropsSetup);
