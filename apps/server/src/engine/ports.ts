/**
 * What the Mate engine needs from the product around it, as ports: who may
 * start a run (`RunAdmission`), what the platform says about the last
 * restart (`RestartEvidence`), where a conversation's agent works
 * (`AgentWorkspace`), how a call's pictures are claimed (`MessagePictures`), what a
 * session of a thread resumes (`ThreadResume`) and what each provider
 * reports of its signed-in account's usage (`ProviderUsageFeed`) and how an archived conversation's
 * branch goes back to its pool (`LeaseRelease`), the task zcp keeps on a lease (`LeaseTask`), what HQ
 * is told of a taken task (`TakenTasks`), where the work stands (`WorkWhere`, `OpenCrewRuns`), and
 * which design files the Mate's own agent changed (`AgentDesignWrites`).
 * The engine imports these ports and `ProviderService`.
 * `zerops/engineAdapters.ts` implements them, and outside Zerops they allow
 * and read nothing.
 *
 * @module engine/ports
 */
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import type * as Effect from "effect/Effect";
import type * as Stream from "effect/Stream";
import type {
  DRAFT_MERGED_WAKE,
  DrewHow,
  LeaseReleaseResult,
  LeaseTaskResult,
  MateRestart,
  OriginAnsweredResult,
  RunAdmissionRefusal,
  ValueDeclinedResult,
} from "@t3tools/contracts";
import type {
  ChatAttachment,
  UploadChatImageAttachment,
  ConversationId,
  Principal,
  RunTrigger,
  RuntimeMode,
} from "@t3tools/contracts";

import type { HqTaskClaimRequest, HqTaskProgressState } from "@t3tools/shared/hqIntake";
import type { TaskPictureFetch } from "@t3tools/shared/taskPictures";

import type { ConversationState } from "./domain/state.ts";
import type { ProviderUsageReport } from "./domain/command.ts";

/**
 * A wake's kind: today's triggers that start a run with no person at the keyboard. The
 * engine's own `watchdog` is never asked for; stored wakes keep any kind a newer build wrote.
 */
export type WakeKind =
  | "standup"
  | "check"
  | "usage-resume"
  | "restart-continuation"
  | "report"
  | "self"
  | "crew"
  | typeof DRAFT_MERGED_WAKE
  | "mcp-ready";

/** A run its principal may not start, in the sentence the person reads, and whose login it was. */
export class RunRefused extends Data.TaggedError("RunRefused")<{
  readonly message: string;
  readonly admission?: RunAdmissionRefusal;
  /**
   * The door could not say now — HQ silent on whether the person may still run here — so the run
   * is asked again over minutes, as a wait on something outside the engine, before it fails.
   */
  readonly undetermined?: boolean;
  /** A verdict that holds only for now. */
  readonly forNow?: boolean;
}> {}

/**
 * Whose login a run spends: its person's Zerops id, `token` for the project's own, `none` for one
 * that holds nothing. `undefined` where nothing says: an agent with no sign-in, or outside Zerops.
 */
export type WhoseLogin = string | undefined;

/**
 * The engine's D6 door: asked at every run's admitted transition, for every trigger. A run is
 * for its principal (a person, or the principal its wake names; a continuation inherits the one
 * it continues), and its trigger says whether that person is at the keyboard (`person`) or not
 * (a `wake` of some cause).
 */
export class RunAdmission extends Context.Service<
  RunAdmission,
  {
    readonly admit: (input: {
      readonly briefLogin?: string;
      readonly instanceId: string;
      readonly principal: Principal;
      readonly trigger: RunTrigger;
    }) => Effect.Effect<WhoseLogin, RunRefused>;
    /**
     * Asked of somebody already admitted, as their session opens: fails when the login has a
     * credential that is another person's by now. Read here alone: nothing it asks is far away.
     */
    readonly keeps: (input: {
      readonly instanceId: string;
      readonly principal: Principal;
      readonly trigger: RunTrigger;
    }) => Effect.Effect<WhoseLogin, RunRefused>;
  }
>()("t3/engine/ports/RunAdmission") {}

/**
 * What the platform recorded about this container's restart, read once per
 * boot: the container actions (raw, as the platform lists them) and when the
 * container started. The restart reconcile words a cut-off run from it.
 */
export interface RestartFacts {
  readonly name: string;
  readonly projectId: string;
  readonly serviceId: string;
  readonly processes: ReadonlyArray<unknown>;
  readonly containerStartedAt: string | null;
}

/**
 * The restart's evidence, or `null` where there is none to read, and the structured cause of a run the
 * restart cut: what happened to the Mate between the run's last sign of life and the boot.
 */
export class RestartEvidence extends Context.Service<
  RestartEvidence,
  {
    readonly read: Effect.Effect<RestartFacts | null>;
    readonly explain: (
      facts: RestartFacts | null,
      window: { readonly lastActivityAt: number; readonly bootAt: number },
    ) => MateRestart;
  }
>()("t3/engine/ports/RestartEvidence") {}

/** Where a conversation's agent works, and how freely: what a session opens with. */
export interface WorkspaceSetup {
  readonly cwd: string;
  readonly runtimeMode: RuntimeMode;
}

/**
 * A conversation's workspace that cannot be told now (a crewmate's copy unread): its session opens
 * nowhere else, and tries again.
 */
export class WorkspaceUnavailable extends Data.TaggedError("WorkspaceUnavailable")<{
  readonly message: string;
}> {}

export class AgentWorkspace extends Context.Service<
  AgentWorkspace,
  {
    readonly of: (
      conversation: ConversationId,
    ) => Effect.Effect<WorkspaceSetup, WorkspaceUnavailable>;
  }
>()("t3/engine/ports/AgentWorkspace") {}

/** A picture a call carries that could not be claimed, in the words V1 refuses it with. */
export class PicturesRefused extends Data.TaggedError("PicturesRefused")<{
  readonly message: string;
}> {}

/**
 * The pictures a person's call carries, claimed for a conversation before the step that records
 * them, as V1 claims a message's: a pending upload copied under the conversation's own id (the
 * client lets the upload go once the call is answered), or a picture's bytes stored (a task
 * brief's, read from HQ), within V1's limits; nothing claimed stays when one fails. `release`
 * lets go of a claim whose call was not taken.
 */
export class MessagePictures extends Context.Service<
  MessagePictures,
  {
    readonly path?: (conversation: ConversationId, attachment: ChatAttachment) => string | null;
    readonly claim: (
      conversation: ConversationId,
      attachments: ReadonlyArray<ChatAttachment | UploadChatImageAttachment>,
    ) => Effect.Effect<ReadonlyArray<ChatAttachment>, PicturesRefused>;
    readonly release: (claimed: ReadonlyArray<ChatAttachment>) => Effect.Effect<void>;
  }
>()("t3/engine/ports/MessagePictures") {}

/** What a session the picked instance opens on a thread resumes (`threadResumeOf`). */
export interface ThreadResumeState {
  /** The agent's saved conversation, the picked instance's own or another's handed over. */
  readonly resumes: boolean;
  /**
   * The resume state another instance of the same driver left, which a person's agent pick that
   * keeps the thread hands over: `undefined` when none is, and for the picked instance's own
   * binding, which `ProviderService` resumes itself.
   */
  readonly handedOver: unknown;
}

/**
 * What the conversation saved on a thread's binding (whose instance saved it, and its cursor)
 * gives the picked instance's next session, as `ProviderService` starts it: its own instance's is
 * resumed, another instance's is handed over.
 */
export const threadResumeOf = (
  saved: { readonly instanceId: string | undefined; readonly cursor: unknown } | undefined,
  instanceId: string,
): ThreadResumeState => {
  const held = saved !== undefined && saved.instanceId !== undefined && saved.cursor != null;
  return {
    resumes: held,
    handedOver: held && saved.instanceId !== instanceId ? saved.cursor : undefined,
  };
};

/** What a session of a thread resumes, read from the thread's binding as it opens. */
export class ThreadResume extends Context.Service<
  ThreadResume,
  {
    readonly of: (input: {
      readonly thread: string;
      readonly instanceId: string;
    }) => Effect.Effect<ThreadResumeState>;
  }
>()("t3/engine/ports/ThreadResume") {}

/** One provider instance's word on the usage of the account it is signed in to. */
export interface InstanceUsage {
  readonly instanceId: string;
  readonly usage: ProviderUsageReport;
}

/**
 * What each provider instance reports of its signed-in account's usage: the reports it holds now,
 * then the reports again each time one changes (a probe, a sign-in). A verified credential can report even when its account has no
 * subscription windows. A send takes the current fingerprint so its refusal names that credential.
 */
export class ProviderUsageFeed extends Context.Service<
  ProviderUsageFeed,
  {
    readonly reports: Stream.Stream<ReadonlyArray<InstanceUsage>>;
    readonly credentialOf: (instanceId: string) => Effect.Effect<string | null>;
  }
>()("t3/engine/ports/ProviderUsageFeed") {}

/**
 * The design files this Mate's own agent changed, as the designs' service tells them apart: a file
 * whose new content no person's hand edit wrote and no save taken in from git brought. Each is
 * offered once the service read it (seconds after it was written, possibly after its run ended),
 * with when the file was last written (`at`, epoch ms), so it lands on the runs that worked then; a
 * restart may offer it again with the same `at`. Outside Zerops no service offers any.
 */
export class AgentDesignWrites extends Context.Service<
  AgentDesignWrites,
  {
    readonly changes: Stream.Stream<{
      /** The design's folder name (`coffee-subscription`). */
      readonly design: string;
      /** The file in it (`home.v2.html`, `parts/button.html`). */
      readonly file: string;
      /** What became of the file since the change of it offered before. */
      readonly how: DrewHow;
      readonly at: number;
      /** The conversation whose copy it was written in: its owner, by the copy's folder. */
      readonly conversation?: string | undefined;
    }>;
  }
>()("t3/engine/ports/AgentDesignWrites") {}

/**
 * The pool's side of a lease: give an exact holding back through zcp. zcp keeps copies with
 * unsaved work or live sharers. An answer includes releases that were refused or failed;
 * `unanswered` asks again, so the conversation's log never hears it.
 */
export class LeaseRelease extends Context.Service<
  LeaseRelease,
  {
    readonly release: (input: {
      readonly leaseId: string;
    }) => Effect.Effect<
      LeaseReleaseResult | { readonly outcome: "unanswered"; readonly reason: string }
    >;
  }
>()("t3/engine/ports/LeaseRelease") {}

/**
 * Which HQ Mate message the agent's turn in a provider thread serves: zcp reads it when the agent
 * messages another Mate, so HQ counts that message in the chain it answers, and a turn serving no
 * message (`""`, a person's words or a task) starts a chain of its own. `asks`: the message is
 * another Mate's ask the turn answers, so nobody is at the keyboard to answer a card. `false`
 * when it could not be told: the turn must not start on what an earlier turn told.
 */
export class MateServing extends Context.Service<
  MateServing,
  {
    readonly tell: (input: {
      readonly thread: string;
      readonly message: string;
      readonly asks: boolean;
      readonly askedBy: string | null;
    }) => Effect.Effect<boolean>;
    readonly retain: (
      id: ConversationId,
      generation: number,
      askedBy: string | null,
      starting: boolean,
    ) => Effect.Effect<void>;
  }
>()("t3/engine/ports/MateServing") {}

/**
 * zcp hears that the person kept an address outside GitHub in Mate (`zcp origin answered`): HQ
 * records no origin there, so this answer is the only record of it, and zcp's ask of it ends.
 */
export class OriginAnswered extends Context.Service<
  OriginAnswered,
  {
    readonly tell: (input: {
      readonly repo: string;
      readonly url: string;
    }) => Effect.Effect<OriginAnsweredResult>;
  }
>()("t3/engine/ports/OriginAnswered") {}

/**
 * zcp hears that the person declined a value the agent asked them for (`zcp ask declined`), so no
 * Draft it hands over waits on it and no later request asks for it again, in the Mate's own project
 * or the stage or production `environment` names.
 */
export class ValueDeclined extends Context.Service<
  ValueDeclined,
  {
    readonly tell: (input: {
      readonly key: string;
      readonly service?: string;
      readonly environment?: string;
      readonly at: number;
    }) => Effect.Effect<ValueDeclinedResult>;
  }
>()("t3/engine/ports/ValueDeclined") {}

/** zcp keeps the task of this holding and includes it when opening the branch's Draft. */
export class LeaseTask extends Context.Service<
  LeaseTask,
  {
    readonly tell: (input: {
      readonly leaseId: string;
      readonly taskId: string;
    }) => Effect.Effect<LeaseTaskResult>;
  }
>()("t3/engine/ports/LeaseTask") {}

/**
 * HQ's answer to `POST /api/mate/tasks/:taskId/started`. A refusal has a status and HQ's reason (its code where it gives none).
 * An unreachable HQ can be told the same start again.
 */
export type TakenTaskAnswer =
  | { readonly outcome: "kept" }
  | { readonly outcome: "refused"; readonly status: number; readonly reason: string | null }
  | { readonly outcome: "unreachable"; readonly why: string };

/** A task a person took on this Mate, as HQ lists it now: taken here still, over, or HQ did not say. */
export type TakenStanding = {
  readonly kind: "taken" | "over" | "unread";
  readonly unbegunFor?: string;
};

/**
 * What HQ is told of a task a person took on this Mate: its start, once its brief reached the
 * agent in a conversation, so the Board reads it at work rather than next; and the progress of the
 * crew run for it (`progress`), its state and pieces done of all. And what the Mate reads of a
 * task: a picture its brief names (`picture`, HQ's id of it), and whether it is still taken on this
 * Mate (`stillTaken`). Absent outside Zerops: no HQ,
 * nothing told or read.
 */
export class TakenTasks extends Context.Service<
  TakenTasks,
  {
    readonly started: (input: {
      readonly taskId: string;
      readonly conversationId: string;
      /** The take number its brief came with. */
      readonly take?: number;
    }) => Effect.Effect<TakenTaskAnswer>;
    readonly progress: (input: {
      readonly taskId: string;
      readonly seq: number;
      readonly state: HqTaskProgressState;
      readonly done: number;
      readonly total: number;
      readonly take?: number;
    }) => Effect.Effect<TakenTaskAnswer>;
    readonly picture: (id: string) => Effect.Effect<TaskPictureFetch>;
    readonly claim?: (
      taskId: string,
      request: HqTaskClaimRequest,
    ) => Effect.Effect<"claimed" | "over" | "unknown">;
    readonly stillTaken: (taskId: string, take?: number) => Effect.Effect<TakenStanding>;
  }
>()("t3/engine/ports/TakenTasks") {}

/** The work's current orientation for a run, absent outside a Zerops project. */
export class WorkWhere extends Context.Service<
  WorkWhere,
  {
    readonly read: (leases: ReadonlyArray<string>) => Effect.Effect<string | null>;
    /** A person writes to these leases' conversation: their message's read is made now, unwaited. */
    readonly ahead: (leases: ReadonlyArray<string>) => Effect.Effect<void>;
  }
>()("t3/engine/ports/WorkWhere") {}

/**
 * The Mate's crews' open runs, a line each, as a run in one of the Mate's own conversations hears
 * them beside zcp's where; none in a crewmate's. Absent where no crew runs.
 */
export class OpenCrewRuns extends Context.Service<
  OpenCrewRuns,
  {
    readonly read: (conversationId: ConversationId) => Effect.Effect<ReadonlyArray<string>>;
  }
>()("t3/engine/ports/OpenCrewRuns") {}

/**
 * Items a conversation's window keeps in view whatever runs it holds: the card a live crew run was
 * started from, until that run ends. Absent where no crew runs: a window keeps only its runs.
 */
export class WindowPins extends Context.Service<
  WindowPins,
  {
    readonly itemsIn: (conversationId: ConversationId) => Effect.Effect<ReadonlyArray<string>>;
  }
>()("t3/engine/ports/WindowPins") {}

export class TurnsAsked extends Context.Service<
  TurnsAsked,
  {
    readonly hasWokenHelper: (id: ConversationId) => boolean;
    /** The one person every open turn is for, a helper's among them; none: nobody. */
    readonly openFor: (id: ConversationId) => Effect.Effect<string | null>;
    readonly send: <E>(
      id: ConversationId,
      run: string,
      load: Effect.Effect<ConversationState, E>,
      tell: (askedBy: string | null) => Effect.Effect<boolean>,
    ) => Effect.Effect<boolean>;
    readonly changed: (
      id: ConversationId,
      state: ConversationState,
      now: number,
      changes: {
        openings: readonly { run: string; from: number; filed?: boolean; restricted?: boolean }[];
        filedEnds: readonly string[];
        /**
         * What helpers reported and the words sent to them, in order. `by`: the helper that gave it;
         * none: the Mate, in its `active` turn. `run`: the one its item is filed under; `woken`:
         * that item had ended before.
         */
        helpers: readonly ({ by?: string; active: string | null } & (
          | { work: string; alive: boolean; run: string | null; woken: boolean }
          | { restricted: boolean }
        ))[];
        sessionClosed: boolean;
      },
      retain: (askedBy: string | null) => Effect.Effect<void>,
    ) => Effect.Effect<void>;
    readonly boot: <E>(
      now: number,
      load: (id: ConversationId) => Effect.Effect<ConversationState, E>,
    ) => Effect.Effect<void>;
  }
>()("t3/engine/ports/TurnsAsked") {}
