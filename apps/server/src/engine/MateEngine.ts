/**
 * MateEngine — the conversation engine every Mate's conversation runs on; `start` runs in the
 * startup's reactor scope. What the Zerops grafts call (`conversations`, `changes`,
 * `stopSessionsOn`, `wake`, `runOutcome`) speaks engine types only.
 *
 * @module engine/MateEngine
 */
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import type * as Stream from "effect/Stream";
import type { RecordText } from "./read/recordTexts.ts";
import type { RunRecord } from "./domain/state.ts";
import type { SaidInRun } from "./read/saidInRun.ts";
import type { ProposalCards } from "./read/proposalCards.ts";
import type { ScheduleProposals } from "./read/scheduleAsks.ts";
import type { SendCards } from "./read/sendCards.ts";
export type { RecordText } from "./read/recordTexts.ts";
export type { ProposalCard, ProposalCards } from "./read/proposalCards.ts";
export type { ScheduleProposal, ScheduleProposals } from "./read/scheduleAsks.ts";
export { NO_PROPOSALS } from "./read/scheduleAsks.ts";
export type { ReleaseAsk, SendCard, SendCards } from "./read/sendCards.ts";

import type {
  CallRecord,
  CommandId,
  CommandResult,
  ConversationAgent,
  ConversationId,
  EngineEvent,
  Item,
  ItemId,
  NotePicture,
  Principal,
  RunEnd,
  RunEndSource,
  RunId,
  WakeId,
  ThreadId,
} from "@t3tools/contracts";

import type { OwnerHandle } from "./Conversations.ts";
import type { MateUpdateDrain } from "../update/MateUpdateDrain.ts";
import type { EngineStoreError } from "./store/EngineStore.ts";

import type { Command } from "./domain/command.ts";
import type { Domain, OwnerEvent } from "./owners.ts";
import type { WakeKind } from "./ports.ts";
import type {
  ConversationLeases,
  ConversationList,
  ConversationOriginAsks,
  ConversationValueAsk,
  MateTurn,
  ConversationView,
} from "./read/conversationView.ts";
import type { EngineWireShape } from "./wire/EngineWire.ts";

export {
  attributedLine,
  brokeOffLine,
  conversationRowOf,
  lastEndedNotice,
  lastEndedSettled,
  pauseOf,
  reaskedOf,
  rowStateOf,
  waitedOn,
} from "./read/conversationRow.ts";
export { person as askerOf } from "./domain/askedBy.ts";
export { turnStateOfEnd } from "./read/runState.ts";

/** Session identity for the engine's provider wiring. */
export { conversationOfThread, providerThreadOf } from "./pump/TurnPump.ts";
/** A delivery's refusal that left no receipt: its sender tells it again. */
export { unkeptRefusal } from "./updateAdmission.ts";
/** How a run reads when its own agent interrupted the turn: an owner kind tells it apart. */
export { AGENT_STOPPED_ITSELF } from "./domain/decide.signals.ts";
/** A store read or write that failed, as an owner kind's effects meet it. */
export type { EngineStoreError } from "./store/EngineStore.ts";
export type {
  ConversationLeases,
  ConversationList,
  ConversationView,
  MateTurn,
  ViewRequest,
  ViewRun,
} from "./read/conversationView.ts";

/** Why the engine stops a live session. */
type StopCause = "sign-out";

/**
 * A run asked for with no person at the keyboard: the conversation's `ArmWake`, with the
 * principal it runs for (a continuation inherits the principal of the run it `joins`). The
 * same conversation, kind and key arm one wake (`wakeId`).
 */
type WakeRequest = Omit<
  Extract<Command, { readonly _tag: "ArmWake" }>,
  "_tag" | "kind" | "text"
> & {
  readonly conversationId: ConversationId;
  readonly kind: WakeKind;
  readonly principal: Principal;
  readonly text: string;
};

interface WakeReceipt {
  readonly wakeId: WakeId;
}

/** An armed wake as the store keeps it: its owner, its key, whose it is. */
export interface KeptWake {
  readonly conversationId: ConversationId;
  readonly key: string;
  readonly principal: Principal;
  readonly dueAt: number;
}

/** A finished call as its record keeps it: where it ran, for whom, what it was given and answered. */
interface FinishedCall {
  readonly conversationId: ConversationId;
  /** Its run's principal; none for a call outside a run. */
  readonly principal: Principal | null;
  /** The tool its result names (bare: `zerops_workflow`). */
  readonly toolName: string;
  /** Its input's named fields, as its row shows them (`shows`). */
  readonly shows: unknown;
  readonly resultText: string;
}

/** A conversation's view the engine could not read now: not none, so a reader keeps what it held. */
export class ViewUnreadable extends Data.TaggedError("ViewUnreadable")<{
  readonly conversationId: ConversationId;
}> {}

/** A delivery the engine could not record now: told again, its receipt dedupes it. */
export class DeliveryUnrecorded extends Data.TaggedError("DeliveryUnrecorded")<{
  readonly conversationId: ConversationId;
  readonly message: string;
}> {}

/** A conversation's record could not be read now: the reader keeps its cursor and reads again. */
export class EventsUnreadable extends Data.TaggedError("EventsUnreadable")<{
  readonly conversationId: ConversationId;
}> {}

/** A sign-out could not ask every session to close, or could not read which there are. */
export class SessionsNotStopped extends Data.TaggedError("SessionsNotStopped")<{
  readonly cause: unknown;
}> {}

/** A wake the engine will not arm, in the sentence its caller reports. */
export class WakeRefused extends Data.TaggedError("WakeRefused")<{
  readonly message: string;
}> {}

/** A call's own record: its item, how the call ended (`done`, `failed`, …), and when. */
interface CallData {
  readonly itemId: string;
  readonly state: string;
  readonly at: number;
  readonly data: CallRecord;
}

/** How a woken run ended, once it has, and who said so. */
interface RunOutcome {
  readonly wakeId: WakeId;
  readonly runId: RunId;
  readonly end: RunEnd;
  readonly source: RunEndSource;
}

/** The record's item a call's progress shows on. */
export interface ProgressItem {
  readonly conversationId: ConversationId;
  readonly itemId: string;
}

export interface MateEngineService {
  readonly updateDrain?: MateUpdateDrain;
  /**
   * The engine's boot (`EngineBoot`), in the startup's reactor scope: rewrites every stale record
   * and reconciles the restart, acting on nothing outside the state directory. Its failure is the
   * server's failed boot: a server whose engine is off never serves. It returns the engine's
   * opening, which cannot fail: SPI ingestion, the outbox's effects and wakes, run in that scope.
   */
  readonly boot: () => Effect.Effect<
    Effect.Effect<void, never, Scope.Scope>,
    EngineStoreError,
    Scope.Scope
  >;
  /**
   * Every conversation as the grafts read it (HQ overview, attention, the menu row), and those
   * whose view could not be read now: a reader never takes an unread one for none.
   */
  readonly conversations: Effect.Effect<ConversationList>;
  /**
   * The lease every conversation is bound to, from its record alone (the lifecycle reads it at
   * every change of zcp's leases), and whether every record was read: never a whole view.
   */
  readonly leases: Effect.Effect<ConversationLeases>;
  /**
   * Without a repository, list all conversations with open origin, mirror or GitHub send asks.
   * With one, list those that its origin may answer.
   */
  readonly originAsks?: (
    repo: string | undefined,
    url: string | null,
  ) => Effect.Effect<ConversationOriginAsks>;
  readonly originOpened?: Stream.Stream<void>;
  /** The open asks for a value, of one conversation or of every one, from their records alone. */
  readonly valueAsks?: (
    only?: ConversationId,
  ) => Effect.Effect<ReadonlyArray<ConversationValueAsk>>;
  /** The conversation a client opened, each time one does. */
  readonly opened?: Stream.Stream<ConversationId>;
  /** A retained image's conversation and workspace, from its conversation or provider-session id. */
  readonly assetContext: (thread: ThreadId) => Effect.Effect<
    | {
        readonly workspaceRoot: string;
        /** The folder the chat joins a relative picture to (`conversationCodeFolder`). */
        readonly markdownRoot?: string;
        readonly ownsThread: (thread: ThreadId) => boolean;
        /**
         * The stored texts (as JSON) of the conversation's record that hold any of `needles` as
         * JSON writes it (`engine/read/recordTexts.ts`): what a reader asks to open is
         * checked against them (`assets/assetUrl.ts`, readerMayOpen). None when unread.
         */
        readonly recordTexts: (
          needles: ReadonlyArray<string>,
        ) => Effect.Effect<ReadonlyArray<RecordText>>;
      }
    | undefined,
    ViewUnreadable
  >;
  /**
   * One conversation as the grafts read it; none when the engine holds no record of it, and a
   * failure (never none) when its view cannot be read now.
   */
  readonly conversation: (
    id: ConversationId,
  ) => Effect.Effect<ConversationView | undefined, ViewUnreadable>;
  /** The one person all of a conversation's work is for now, its helpers' included; none: nobody. */
  readonly worksFor: (id: ConversationId) => Effect.Effect<string | null>;
  /** The conversation whose record moved, each time it does: its view may have changed. */
  readonly changes: Stream.Stream<ConversationId>;
  /**
   * The items a conversation's writers in a design are read from (`engine/read/drawingItems.ts`):
   * those of its runs at work; none when they cannot be read now.
   */
  readonly drawingItems?: (id: ConversationId) => Effect.Effect<ReadonlyArray<Item>>;
  /** What the person said into the active run, or undefined between runs. */
  readonly activeWords?: (id: ConversationId) => Effect.Effect<
    | {
        run: Pick<RunRecord, "id" | "askedBy" | "trigger" | "principal" | "personBody">;
        said: ReadonlyArray<SaidInRun>;
      }
    | "unreadable"
    | undefined
  >;
  /** A committed writer change, or the settle of a turn or a helper. */
  readonly inventoryChanges?: Stream.Stream<"writers" | "settled">;
  /** The conversation whose run ended, each time one does, a crewmate's included. */
  readonly runEnds: Stream.Stream<ConversationId>;
  /**
   * Whether {@link turn} may have moved: a run started, waited on its person, resumed or settled,
   * or a crew asked for work or recorded its outcome.
   */
  readonly turnChanges?: Stream.Stream<void>;
  /**
   * Whether a run works in the Mate now, any conversation's run that is on and not waiting on its
   * person, a crewmate's included, or a crew's own work on a copy is in flight, and when that last
   * changed, from the record alone; none while it cannot be read. It moves only with `turnChanges`.
   */
  readonly turn?: Effect.Effect<MateTurn | undefined>;
  /**
   * Asks every live session on these instances to close (a sign-out), or only those opened
   * before `openedBefore` (ISO 8601); one that cannot be asked keeps none of the others.
   */
  readonly stopSessionsOn: (
    instanceIds: ReadonlyArray<string>,
    cause: StopCause,
    openedBefore?: string,
  ) => Effect.Effect<void, SessionsNotStopped>;
  /**
   * The agents' tools were replaced (the loader committed zcp generation `generation`): every open
   * session closes once at rest, and its next run resumes on a new one with the new tools; never
   * under a running turn. Telling one generation twice changes nothing; never fails. Answers
   * whether every open session took it, so the caller keeps the generation wanted until one does.
   */
  readonly replaceTools: (generation: number) => Effect.Effect<boolean>;
  readonly wake: (wake: WakeRequest) => Effect.Effect<WakeReceipt, WakeRefused>;
  readonly runOutcome: (id: WakeId) => Effect.Effect<RunOutcome | undefined>;
  /**
   * Every wake of `kind` still armed, from the store. A store that cannot be read fails, never
   * answers none.
   */
  readonly wakesOf: (kind: WakeKind) => Effect.Effect<ReadonlyArray<KeptWake>, EngineStoreError>;
  /**
   * Whether a wake of `kind` keyed `key` was ever armed, in any conversation, armed now or not
   * (fired, cancelled, dropped): a reader that arms each key once tells one armed before from none.
   */
  readonly wakeHeld: (kind: WakeKind, key: string) => Effect.Effect<boolean, EngineStoreError>;
  /**
   * Every call that ended done whose result's text holds `naming`, in every conversation, the
   * latest first, from the record: the call that handed a Draft over, long after its run.
   */
  readonly finishedCalls: (
    naming: string,
  ) => Effect.Effect<ReadonlyArray<FinishedCall>, EngineStoreError>;
  /**
   * Gives a conversation the agent it belongs to (the stand-up, the flip); whether the engine
   * took it. Giving it the agent it has changes nothing.
   */
  readonly assignAgent: (
    conversationId: ConversationId,
    agent: ConversationAgent,
  ) => Effect.Effect<boolean>;
  /**
   * A call's progress (zcp's long checks, from its status file), live on the call's item; never
   * stored. `null` clears it. The call is named by its item, or, while it runs, as the latest open
   * call of `toolName` in the conversation its provider thread belongs to. Answers the item it
   * landed on, so a check that outlives its call goes on showing there; none where it found none.
   */
  readonly callProgress: (
    call: { readonly providerThread: string; readonly toolName: string } | ProgressItem,
    progress: unknown,
  ) => Effect.Effect<ProgressItem | undefined>;
  /**
   * The record's item a provider's call made: the conversation its provider thread belongs to and
   * the item the call of that native id opened there. None for a thread or a call the record does
   * not hold.
   */
  readonly itemOfCall: (
    providerThread: string,
    callId: string,
  ) => Effect.Effect<
    { readonly conversationId: ConversationId; readonly itemId: ItemId } | undefined
  >;
  /**
   * Calls' own records kept beside their items (what a file write wrote), by item, or every call
   * of the conversation whose record names this text; the oldest first.
   */
  readonly callData: (
    conversationId: ConversationId,
    find: { readonly itemIds: ReadonlyArray<string> } | { readonly naming: string },
  ) => Effect.Effect<ReadonlyArray<CallData>>;
  /**
   * The conversation whose `zerops_message_mate` call sent the message HQ names `messageId`, or put
   * it on the card a person sent (its result carries the id), crewmates' included: where that
   * message's answer goes. None when no record holds it.
   */
  readonly askedIn: (messageId: string) => Effect.Effect<ConversationId | undefined>;
  /**
   * The questions to other Mates the conversation put on cards for a person to send, and the
   * release its newest release card asks for, after the
   * place `after` of its record (0 for all), and the place read up to; that same place and none
   * when it cannot be read, so the next read tries again.
   */
  readonly sendCards: (conversationId: ConversationId, after: number) => Effect.Effect<SendCards>;
  /**
   * The changes the conversation proposes on cards a person decides: `held` brought to now (none
   * for the calls that still ask); `held` itself when the record cannot be read.
   */
  readonly proposalCards: (
    conversationId: ConversationId,
    held: ProposalCards | undefined,
  ) => Effect.Effect<ProposalCards | undefined>;
  /**
   * The schedules the conversation proposes on cards nobody set aside: `held` brought to now
   * (`NO_PROPOSALS` for all of it); `held` itself when the record cannot be read.
   */
  readonly scheduleAsks: (
    conversationId: ConversationId,
    held: ScheduleProposals,
  ) => Effect.Effect<ScheduleProposals>;
  /**
   * The id the conversation draws its last person's message or note by (`drawnItemId`): the
   * item a crew run started from it stands after. None when it has neither, or it cannot be read.
   */
  readonly lastDrawn: (conversationId: ConversationId) => Effect.Effect<string | undefined>;
  /** The conversation wire the clients subscribe to and call (`registerEngineRpc`). */
  readonly wire: EngineWireShape;
  /**
   * The crew's door into a crewmate's conversation (or the Mate's): one command as `principal`,
   * under the caller's command id, so a delivery told again is answered by its receipt and never
   * acts twice. Returns once the step is committed, accepted or refused; fails only when it could
   * not be recorded. A crewmate's chat takes a person's messages only through its crew; this is
   * that way in.
   */
  readonly deliver: (
    conversationId: ConversationId,
    command: Command,
    commandId: CommandId,
    principal: Principal,
  ) => Effect.Effect<CommandResult, DeliveryUnrecorded>;
  /**
   * The brief an expired sign-in refused, while it may still go again by itself: under `signedAt`,
   * only once its login was signed in after the refusal and answers.
   */
  readonly loginBrief: (
    conversationId: ConversationId,
    runId: RunId,
    take: number | undefined,
    signedAt?: Readonly<Record<string, string>>,
  ) => Effect.Effect<
    | { readonly commandId: CommandId; readonly principal: Extract<Principal, { kind: "person" }> }
    | undefined,
    EngineStoreError
  >;
  /** The Board task's current take and whether its brief reached the agent. */
  readonly taskTake: (
    taskId: string,
    conversationId?: ConversationId,
  ) => Effect.Effect<
    | {
        readonly conversationId: ConversationId;
        readonly runId: RunId;
        readonly started: boolean;
        readonly take?: number;
      }
    | undefined,
    EngineStoreError
  >;
  /** The taken Board tasks whose brief never reached the agent, one whose Try again works on it aside. */
  readonly unbegunTakes: Effect.Effect<ReadonlyArray<string>, EngineStoreError>;
  /**
   * A conversation's durable events after a cursor, oldest first, a page at most: what the crew's
   * observer reads instead of the bus. Gapless, so a cursor never misses one.
   */
  readonly eventsAfter: (
    conversationId: ConversationId,
    afterSeq: number,
    limit?: number,
  ) => Effect.Effect<ReadonlyArray<EngineEvent>, EventsUnreadable>;
  /**
   * A registered owner kind's door (the crew's): its commands, state and events. None when the
   * engine does not run here.
   */
  readonly owner: <
    S extends { readonly headSeq: number },
    C extends { readonly _tag: string },
    E extends OwnerEvent,
    D,
  >(
    domain: Domain<S, C, E, D>,
  ) => Option.Option<OwnerHandle<S, C, E>>;
  /**
   * The session generation a conversation runs on now (its provider thread is `<conv>/s/<n>`);
   * none when the engine cannot say.
   */
  readonly generation: (conversationId: ConversationId) => Effect.Effect<number | undefined>;
  /**
   * The latest run a wake started, the one a provider turn belongs to, a task's latest in its
   * conversation (a person may have run more there since), or the latest a Mate's message started
   * there (a continuation of it included), ended or not. A Mate message's work goes on past a run
   * a session's end cut (`goesOnIn`): its restart's continuation, or the run its person's answer
   * to the question it asked again by message starts, is its run then.
   */
  readonly runOf: (
    find:
      | { readonly wakeId: WakeId }
      | { readonly providerTurnId: string }
      | { readonly conversationId: ConversationId; readonly taskId: string }
      | { readonly conversationId: ConversationId; readonly messageId: string },
  ) => Effect.Effect<
    | {
        readonly runId: RunId;
        readonly end: RunEnd | null;
        /** A Stop was asked of it. */
        readonly stopAsked?: true;
        readonly source: RunEndSource | null;
        /** Whose authority it runs for: a task's names the task, in the one conversation of many. */
        readonly principal: Principal;
        /**
         * Whether its words reached the agent: it started (`true`), provably never (`false`: never
         * sent, or every send refused undelivered), or a send may have (`unknown`).
         */
        readonly reachedAgent: boolean | "unknown";
        /**
         * A Mate message's runs only: the agent's last words in them and the runs carrying its work
         * on, said whole — what its asker hears back — and the note that said them. Absent: it said
         * none.
         */
        readonly lastWords?: {
          readonly itemId: ItemId;
          readonly text: string;
          /** The pictures its words show, kept with its note. */
          readonly pictures: ReadonlyArray<NotePicture>;
        };
        /**
         * A Mate message's runs only: whether this run is the one the message itself opened (its
         * trigger is the message), not a continuation of it; and whether any run of it reached
         * the agent.
         */
        readonly message?: { readonly opened: boolean; readonly reached: boolean };
        /**
         * A Mate message's runs only: a session's end cut it while it waited on a question, asked
         * again by message, that still waits for its person: their answer's run carries it on.
         */
        readonly awaitsAnswer?: true;
      }
    | undefined
  >;
  /**
   * The run a comment's message went into, by the message's id, and those a restart or a usage limit went on with, with
   * the agent's last words there; `alone` while they answer the comment alone, and whole; `replyTo` the comment whose
   * reply was asked for with it. None while no run holds it.
   */
  readonly replyRun: (find: {
    readonly conversationId: ConversationId;
    readonly messageId: string;
  }) => Effect.Effect<
    | {
        readonly ended: boolean;
        readonly endedAt: number | null;
        readonly completed: boolean;
        readonly alone: boolean;
        readonly replyTo?: string;
        readonly lastWords?: string;
      }
    | undefined
  >;
  /**
   * The agent's own turns on the work a Mate's message started (`cause: "self"` runs under its
   * principal), ended, oldest first, each with its last words said whole and the note that said
   * them: what goes back to an answered ask's asker as follow-ups.
   */
  readonly followUpRuns: (find: {
    readonly conversationId: ConversationId;
    readonly messageId: string;
  }) => Effect.Effect<
    ReadonlyArray<{
      readonly runId: RunId;
      readonly lastWords?: {
        readonly itemId: ItemId;
        readonly text: string;
        /** The pictures its words show, kept with its note. */
        readonly pictures: ReadonlyArray<NotePicture>;
      };
    }>
  >;
}

export class MateEngine extends Context.Service<MateEngine, MateEngineService>()(
  "t3/engine/MateEngine",
) {}
