/**
 * What enters a conversation's actor, and what `decide` makes of it.
 *
 * People send `Send`, `Stop`, `Answer`, `Dismiss`, `Steer`, `SwitchModel`, `SetRuntimeMode`,
 * `ChooseAgent`, `Archive`, `Unarchive`; the Zerops side tells `BindLease`, `LeaseReused` and `UnbindLease`
 * from its agent's `zerops_lease` results; the engine's own fibers tell `WakeFired` (scheduler), `EffectSettled` (worker), `ProviderSignals`
 * (the pump, boundaries only) and `Recovered` (boot). Every input carries a command id: a client's,
 * or one derived from its cause (`ids.ts`).
 *
 * @module engine/domain/command
 */
import type {
  BootId,
  CallRecord,
  ChatFileAttachment,
  MateRestart,
  ChatImageAttachment,
  ConversationAgent,
  CommandId,
  CrewCard,
  CommandResult,
  ConversationId,
  EffectId,
  EffectOutcome,
  ItemActor,
  ItemBody,
  ItemId,
  KnownEngineEvent,
  MateMessageFrom,
  MateMessageItem,
  MateSettledConflictNoticeItem,
  MateTaskMessage,
  MateTaskSource,
  MessageAbout,
  Principal,
  RecordedCrewSeam,
  ProviderInteractionMode,
  ProviderOptionSelection,
  Rejection,
  RequestAsk,
  RequestId,
  RequestState,
  RotateSession,
  RunId,
  RuntimeMode,
  SessionId,
  ThreadLease,
  ThreadTokenUsageSnapshot,
  TurnEndSource,
  TurnHandle,
  WakeId,
} from "@t3tools/contracts";

export type FailureClass =
  | "provider"
  | "transport"
  | "permission"
  | "validation"
  | "stalled"
  | "unknown";

/** One per turn. The engine maps it to a run end; the bridge never decides that. */
export type TurnOutcome =
  /** The driver's word for a normal end, when it gave one: end_turn, max_tokens, refusal… */
  | { readonly kind: "completed"; readonly reason?: string }
  | { readonly kind: "interrupted" }
  | {
      readonly kind: "failed";
      readonly class: FailureClass;
      readonly words: string;
      /** The driver's terminal reason, when it gave one: prompt_too_long, api_error… */
      readonly reason?: string;
    }
  | {
      readonly kind: "usage-limited";
      readonly credentialFingerprint?: string;
      readonly resetsAt: string | "unknown";
      readonly words?: string;
      /** The window that refused, as a person reads it ("7-day"), when the driver named one. */
      readonly window?: string;
    }
  | {
      readonly kind: "cut";
      readonly cause: "process-exit" | "session-closed";
      readonly words?: string;
    }
  /** The message never reached the agent; safe to send again on a new session. */
  | { readonly kind: "undelivered"; readonly words: string }
  /** The driver moved on without saying how this turn ended. */
  | { readonly kind: "unknown"; readonly words: string };

/**
 * What a driver reported at a boundary. Deltas never come here; they stay on the live plane. Every
 * turn-scoped signal names its turn, so a late signal lands on the run that turn belongs to and
 * never on whatever run is active; a signal for a turn the engine does not know is dropped.
 */
export type ProviderSignal =
  | {
      readonly kind: "turn-started";
      readonly turn: TurnHandle;
      /** `self`: the agent opened it with no message from the engine (Claude's background results). */
      readonly origin: "engine" | "self";
      readonly providerTurnId: string | null;
      /** For a turn the agent started itself: the run whose work it reports, when the bridge knows. */
      readonly reportsOn?: RunId | null;
    }
  | {
      readonly kind: "item-opened";
      readonly turn: TurnHandle;
      readonly key: string;
      readonly by: ItemActor;
      readonly body: ItemBody;
      readonly detail?: string;
      /** Arrived after its turn ended; filed under that turn's run, never reopening it. */
      readonly afterEnd?: true;
    }
  | {
      readonly kind: "item-updated";
      readonly turn: TurnHandle;
      readonly key: string;
      readonly body: ItemBody;
      /** A streaming item's words so far, when longer than its body holds. */
      readonly detail?: string;
      readonly afterEnd?: true;
    }
  | {
      readonly kind: "item-closed";
      readonly turn: TurnHandle;
      readonly key: string;
      readonly by?: ItemActor;
      readonly body: ItemBody;
      readonly detail?: string;
      /** A call's payload as its driver gave it: read by the step's own rules, never stored. */
      readonly data?: unknown;
      /** What the call wrote (`CallRecord`): the one part of it stored beside its item. */
      readonly record?: CallRecord;
      readonly afterEnd?: true;
    }
  | {
      readonly kind: "request-opened";
      /** Absent when the driver could not tie the request to a turn: the active run's. */
      readonly turn?: TurnHandle;
      /** Asked by a helper (or work after its turn): it outlives its run while its session lives. */
      readonly byHelper?: true;
      readonly key: string;
      readonly ask: RequestAsk;
      readonly answerable?: boolean;
      /** The agent's item that asked it: the request takes its place in the record. */
      readonly item?: string;
    }
  | {
      readonly kind: "request-closed";
      readonly key: string;
      readonly state: Exclude<RequestState, "open">;
    }
  | {
      /** The agent stored values in a vault itself: an ask for one of them is answered. */
      readonly kind: "vault-stored";
      readonly keys: ReadonlyArray<string>;
      readonly scope: Extract<RequestAsk, { readonly kind: "vault" }>["scope"];
    }
  | {
      /**
       * zcp said an origin the person was asked about needs their pick no more: its address
       * already is an origin in HQ for the repository `repo` asked about (`connected`), or the
       * agent withdrew the ask (`withdrawn`) — of the one repository `repo` names, else of every
       * repository asked about the address.
       */
      readonly kind: "origin-settled";
      readonly url: string;
      readonly how: "connected" | "withdrawn";
      readonly repo?: string;
    }
  | {
      /**
       * zcp said a repository the person was asked to connect to GitHub needs them no more: HQ
       * already shows its GitHub remote (`connected`), or the agent withdrew the ask (`withdrawn`).
       */
      readonly kind: "mirror-settled";
      readonly repo: string;
      readonly how: "connected" | "withdrawn";
    }
  | {
      /**
       * zcp answered a change open in HQ to the agent's `open-change`, on the turn whose call opened
       * it: its application, repository and number, the HQ its address is at, and its branch where
       * zcp named one.
       */
      readonly kind: "change-opened";
      readonly turn: TurnHandle;
      readonly hq: string;
      readonly appId: string;
      readonly repo: string;
      readonly number: number;
      readonly branch?: string;
    }
  | {
      readonly kind: "turn-ended";
      readonly turn: TurnHandle;
      readonly outcome: TurnOutcome;
      readonly source: TurnEndSource;
      /** What the turn cost, as its driver reported it. */
      readonly costUsd?: number;
      /**
       * The context the session held at the turn's end: the last gauge reading before it. A gauge
       * is never an outcome; the run's end only keeps where it stood.
       */
      readonly context?: ThreadTokenUsageSnapshot;
    }
  | {
      readonly kind: "usage-limit";
      readonly credentialFingerprint?: string;
      /** The turn the limit parked or ended; absent between turns. */
      readonly turn?: TurnHandle;
      readonly resetsAt: number | null;
      /** The window that refused, as a person reads it ("7-day"), when the driver named one. */
      readonly window?: string;
      /** The driver parked the turn (Claude): its session is closed, the resume reopens it. */
      readonly parks?: boolean;
    }
  /**
   * Background work the agent started (a helper, a shell, a monitor): an item under the run whose
   * turn started it, open until it ends — it may outlive that turn.
   */
  | {
      readonly kind: "work-upserted";
      readonly work: string;
      /** The turn that started it; `"unknown"` when the driver could not say. */
      readonly origin: TurnHandle | "unknown";
      readonly workKind: Extract<ItemBody, { readonly kind: "work" }>["workKind"];
      readonly status: Extract<ItemBody, { readonly kind: "work" }>["status"];
      readonly title?: string;
      /** The helper (its work's key) whose own tool started it; absent: the Mate's. */
      readonly helper?: string;
      /** The key of the call that started it. */
      readonly call?: string;
      /** What it said as it ended, in a line. */
      readonly report?: string;
    }
  /** A limit whose reset was unknown learned its reset time (the driver's rate-limit report). */
  | { readonly kind: "usage-reset-known"; readonly resetsAt: number }
  | { readonly kind: "session-exited"; readonly reason: string }
  /**
   * The agent is between turns with nothing waiting for it: every result of its finished work has
   * reached it, however many one turn took (Claude's idle, after it drained what it held).
   */
  | { readonly kind: "agent-caught-up" }
  /** Deltas flowed: the turn is alive. Throttled by `decide`, so the pump may send it per batch. */
  | { readonly kind: "activity"; readonly turn: TurnHandle };

/**
 * A provider's word on the signed-in account's usage: when it was asked, and each window it
 * keeps, how full and when it resets. An account that keeps no windows (an API key) reports none.
 */
export interface ProviderUsageReport {
  readonly credentialFingerprint: string | null;
  readonly checkedAt: number;
  readonly windows: ReadonlyArray<{
    readonly usedPercent: number;
    readonly resetsAt: number | null;
  }>;
}

/**
 * A task already working on a branch, by the title its own conversation heads it with; `null`:
 * this server holds no conversation bound to it.
 */
export interface HeldTask {
  readonly taskId: string;
  readonly title: string | null;
}

export type Command =
  | {
      readonly _tag: "Send";
      readonly text: string;
      /**
       * Pictures by reference, captured into the asset store before the command is told; files by
       * the id they were uploaded under.
       */
      readonly attachments?: ReadonlyArray<ChatImageAttachment | ChatFileAttachment>;
      /** A maintenance command (`/compact`, `/logout`): never continued after a restart. */
      readonly maintenance?: boolean;
      /**
       * The crew's card this turn carries: the record opens the run on it, a `note` of the crew's,
       * never a person's message; the agent gets `text`.
       */
      readonly card?: CrewCard;
      /** `plan`: the agent plans the turn and changes nothing. Absent: default. */
      readonly interactionMode?: ProviderInteractionMode;
      /** What the agent hears with `text` that the person did not type (`toldWith`). */
      readonly context?: ReadonlyArray<string>;
      /** A press on a page sent it for the person: never the conversation's subject. */
      readonly fromPanel?: true;
      /** Sent to be put on the Board: its bubble says so (the person item's `forBoard`). */
      readonly forBoard?: true;
      /** What a page wrote it about (the person item's `about`): the row's `workingOn`. */
      readonly about?: MessageAbout;
      /** A task's brief: the issue it brings, drawn as its card (the person item's `task`). */
      readonly task?: MateTaskSource;
      /** With `task`: the asker's own words (the person item's `taskAsk`); never the brief. */
      readonly taskAsk?: string;
      /** A follow-up told to a task's Mate: drawn as its author's (the person item's `taskMessage`). */
      readonly taskMessage?: MateTaskMessage;
      /** HQ's id of the task its brief or follow-up is for (the person item's `taskId`). */
      readonly taskId?: string;
      /**
       * A message another Mate of the same person sent (the person item's `mateMessage`): it opens
       * a run of its own behind whatever is on, never steered into one, and lifts no usage pause:
       * the person did not write.
       */
      readonly mateMessage?: MateMessageItem;
      /**
       * What the agent hears in place of `text` and its context: a Mate's message framed for its
       * agent. The person item keeps `text`, the sending Mate's own words.
       */
      readonly told?: string;
    }
  | { readonly _tag: "Stop"; readonly runId?: RunId; readonly settledConflict?: never }
  | {
      readonly _tag: "Stop";
      readonly runId: RunId;
      /** Settles the notice in place if its run is still queued when the Stop is applied. */
      readonly settledConflict: MateSettledConflictNoticeItem;
    }
  /** The person asks the work a usage limit holds to try the provider now. */
  | { readonly _tag: "Continue" }
  /** What the provider reports now of the usage of the account the agent is signed in to. */
  | { readonly _tag: "ProviderUsage"; readonly usage: ProviderUsageReport }
  | {
      readonly _tag: "Answer";
      readonly requestId: RequestId;
      readonly answer: unknown;
      /** What the record shows of the answer: never a vault value. */
      readonly summary: string;
    }
  /** Close a request unanswered: only one its agent does not wait on. The agent is not told. */
  | { readonly _tag: "Dismiss"; readonly requestId: RequestId }
  | {
      readonly _tag: "Steer";
      readonly runId: RunId;
      readonly text: string;
      /** What the agent hears with `text` that the person did not type (`toldWith`). */
      readonly context?: ReadonlyArray<string>;
      /** As `Send`'s: only where the session's steer takes them (`steerAttachments`). */
      readonly attachments?: ReadonlyArray<ChatImageAttachment | ChatFileAttachment>;
      /** As `Send`'s: the run it steers into works on it until it ends. */
      readonly about?: MessageAbout;
    }
  /** The next model and, when given, its options: they apply from the next run on. */
  | {
      readonly _tag: "SwitchModel";
      readonly model: string;
      readonly options?: ReadonlyArray<ProviderOptionSelection>;
    }
  /** How freely the agent works: from the next run on. */
  | { readonly _tag: "SetRuntimeMode"; readonly runtimeMode: RuntimeMode }
  /**
   * A person's pick of the conversation's agent: another provider instance. `resumes`: the
   * instance runs the current one's driver and its sessions resume the current one's.
   */
  | {
      readonly _tag: "ChooseAgent";
      readonly instanceId: string;
      readonly driver: string;
      readonly model: string;
      readonly options?: ReadonlyArray<ProviderOptionSelection>;
      readonly resumes: boolean;
    }
  /** The conversation is given the agent it belongs to: instance, driver, model and profile. */
  | { readonly _tag: "AssignAgent"; readonly agent: ConversationAgent }
  /** Close the conversation's session from outside: the person signed out. */
  | { readonly _tag: "CloseSession"; readonly reason: "signed-out" }
  /**
   * The crew's: close the session between turns and open the next one fresh (or resuming), told
   * the seed as it starts.
   */
  | RotateSession
  /** The crew's line between turns (a landing, a close, a save): a `crew.seam` marker. */
  | {
      readonly _tag: "MarkSeam";
      readonly seam: RecordedCrewSeam;
      /** The line's words; `null` leaves them to the reader. */
      readonly words: string | null;
    }
  | { readonly _tag: "Archive" }
  | { readonly _tag: "Unarchive" }
  /** The crew's: the crew this conversation set up starts (`true`) or has started (`false`). */
  | { readonly _tag: "HoldForCrew"; readonly held: boolean }
  /**
   * A pool container the conversation is bound to: one its agent leased, or the next lease of the
   * group of one of its leases that ended, which carries that lease's task (`task`, `null`: none);
   * absent, the task is the acquiring run's. `heldTasks` names tasks already working on its branch.
   */
  | {
      readonly _tag: "BindLease";
      readonly lease: ThreadLease;
      readonly task?: string | null;
      readonly providerTurnId?: string;
      readonly heldTasks?: ReadonlyArray<HeldTask>;
    }
  /** The agent acquired a branch whose leases zcp already held. */
  | {
      readonly _tag: "LeaseReused";
      readonly heldTasks: ReadonlyArray<HeldTask>;
      readonly providerTurnId?: string;
    }
  /**
   * The Zerops side's: the answer to a message this conversation sent another Mate was settled
   * where it did not open here (`MateAnswerHeard`); nothing where it no longer waits on it.
   */
  | { readonly _tag: "ForgetMateAnswer"; readonly messageId: string }
  /** Records a settled conflict notice as a conversation item without a run. */
  | {
      readonly _tag: "RecordSettledConflictNotice";
      readonly item: MateSettledConflictNoticeItem;
    }
  /**
   * The Zerops side's: the note that went back as the answer to another Mate's message, and that
   * Mate: a `mate.answer` marker, so every client draws the note as addressed to it.
   */
  | {
      readonly _tag: "MarkMateAnswer";
      readonly messageId: string;
      readonly itemId: ItemId;
      readonly to: MateMessageFrom;
    }
  /**
   * A lease ended — released, lost, no longer held, or acquired again by another conversation: the
   * conversation is unbound from it when it is one of its leases.
   */
  | { readonly _tag: "UnbindLease"; readonly ended: string }
  | {
      readonly _tag: "ArmWake";
      readonly kind: string;
      readonly key: string;
      /** Absent with a cron: the cron's next time. */
      readonly dueAt?: number;
      readonly cron?: string | null;
      readonly text?: string | null;
      readonly joins?: RunId | null;
    }
  | { readonly _tag: "CancelWake"; readonly wakeId: WakeId }
  | {
      readonly _tag: "WakeFired";
      readonly wakeId: WakeId;
      /** The arming the scheduler read; a fire of an older arming is refused. */
      readonly armedSeq?: number;
    }
  | { readonly _tag: "EffectSettled"; readonly effectId: EffectId; readonly outcome: EffectOutcome }
  | {
      readonly _tag: "ProviderSignals";
      readonly sessionId: SessionId;
      readonly signals: ReadonlyArray<ProviderSignal>;
    }
  | {
      readonly _tag: "Recovered";
      readonly bootId: BootId;
      /** Process-bound effects the restart cut while they were being tried. */
      readonly cutEffects: ReadonlyArray<EffectId>;
      /** Process-bound effects the restart found never tried: nothing of them happened. */
      readonly unstartedEffects?: ReadonlyArray<EffectId>;
      /** The platform's evidence of the restart, worded for the person. */
      readonly words?: string;
      readonly restart?: MateRestart;
      /**
       * The end of the latest answer the agent was writing, read whole from the record at boot: a
       * long answer's body holds only its first 16 KiB, so `lastSaid` cannot say how it ended.
       */
      readonly lastWords?: { readonly runId: RunId; readonly tail: string };
    };

export type CommandTag = Command["_tag"];

export interface Envelope {
  readonly commandId: CommandId;
  readonly conversationId: ConversationId;
  readonly principal: Principal;
  readonly command: Command;
}

type HeaderKey = "v" | "conversationId" | "seq" | "at" | "commandId";
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** An event before the store stamps its header (version, conversation, seq, time, command). */
export type EventDraft = DistributiveOmit<KnownEngineEvent, HeaderKey>;

/**
 * Where an effect queues; each owner's lane is FIFO, lanes run side by side. A conversation's:
 * `turn`: the session and what goes into it (open, send, steer) — a send settles once the driver
 * accepted it, so the lane frees while the turn runs. `control`: what must never wait behind a
 * send (interrupt, answer). `close`: a session's close, which never waits behind an interrupt the
 * driver does not answer (a second Stop closes the session). `side`: work beside the agent (the
 * run's admission). Another owner kind names its own (the crew's `git/<handle>`,
 * `check/<handle>`, `deliver/<handle>`, `host/<host>`).
 */
/** `workspace`: work on the pool's side (`lease.release`), run by the Mate-wide fibers. */
export type ConversationLane = "turn" | "control" | "close" | "side" | "workspace";
export type EffectLane = ConversationLane | (string & {});
/** Boot cuts a process-bound effect (its process is gone) and requeues a replay-safe one. */
export type EffectClass = "process-bound" | "replay-safe";

export interface EffectDraft {
  readonly effectId: EffectId;
  readonly kind: string;
  readonly lane: EffectLane;
  readonly class: EffectClass;
  readonly runId: RunId | null;
  readonly payload: unknown;
}

/** An item's full body, kept lazily beside its summary. */
export interface ItemDetailDraft {
  readonly itemId: string;
  readonly body: string;
}

/** What a call wrote, kept beside its item: never read by the rules, only by its readers. */
export interface ItemDataDraft {
  readonly itemId: string;
  readonly data: CallRecord;
}

export interface Step {
  readonly events: ReadonlyArray<EventDraft>;
  readonly effects: ReadonlyArray<EffectDraft>;
  readonly details: ReadonlyArray<ItemDetailDraft>;
  readonly data?: ReadonlyArray<ItemDataDraft>;
  readonly result: Extract<CommandResult, { _tag: "Accepted" }>;
}

export type Decision =
  | { readonly _tag: "Accept"; readonly step: Step }
  | { readonly _tag: "Reject"; readonly rejection: Rejection };
