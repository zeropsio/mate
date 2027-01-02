/**
 * What enters a conversation's actor, and what `decide` makes of it.
 *
 * People send `Send`, `Stop`, `Answer`, `Dismiss`, `Steer`, `SwitchModel`, `SetRuntimeMode`,
 * `ChooseAgent`, `PrepareSession`, `Archive`, `Unarchive`; the Zerops side tells `BindLease`, `LeaseReused` and `UnbindLease`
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
  CrewCard,
  CommandId,
  CommandResult,
  ConversationId,
  DrewHow,
  EffectId,
  EffectOutcome,
  EngineSendInput,
  ItemActor,
  ItemBody,
  ItemId,
  KnownEngineEvent,
  MateMessageFrom,
  MateSettledNoticeItem,
  ItemFrom,
  MessageAbout,
  RecordedCrewSeam,
  Principal,
  ProviderInteractionMode,
  ProviderOptionSelection,
  Rejection,
  RequestAsk,
  RequestId,
  RotateSession,
  RunId,
  RuntimeMode,
  SessionId,
  ThreadLease,
  ThreadTokenUsageSnapshot,
  TurnEndSource,
  TurnHandle,
  WakeId,
  RunDraft,
} from "@t3tools/contracts";

export type FailureClass = "provider" | "transport" | "permission" | "validation" | "unknown";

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
  | { readonly kind: "interrupt-failed"; readonly turn: TurnHandle }
  | {
      readonly kind: "turn-started";
      readonly openedAt?: number;
      readonly turn: TurnHandle;
      /** `self`: the agent opened it with no message from the engine (Claude's background results). */
      readonly origin: "engine" | "self";
      readonly providerTurnId: string | null;
      /** For a turn the agent started itself: the work whose end woke it, as the bridge saw it end. */
      readonly wokenBy?: ReadonlyArray<string>;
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
      readonly synthetic?: true;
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
      /** zcp says the value's request stands already: no ask of its own while its card is open. */
      readonly repeat?: true;
    }
  | {
      readonly kind: "request-closed";
      readonly key: string;
      readonly state: "answered" | "dismissed" | "lapsed";
    }
  | {
      /** The agent stored values in a vault itself: an ask for one of them is answered. */
      readonly kind: "vault-stored";
      readonly keys: ReadonlyArray<string>;
      readonly scope: Extract<RequestAsk, { readonly kind: "vault" }>["scope"];
    }
  | {
      /** The agent withdrew the ask of a value: its person refused it in the chat, or it was deleted. */
      readonly kind: "vault-withdrawn";
      readonly key: string;
      readonly scope: Extract<RequestAsk, { readonly kind: "vault" }>["scope"];
      /** The stage or production a secret was asked for; absent for the Mate's own vaults. */
      readonly environment?: string;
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
      /** zcp said the agent took back its ask to send change #`change` of `repo` to GitHub. */
      readonly kind: "github-send-withdrawn";
      readonly repo: string;
      readonly change: number;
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
       * is never an outcome; the run's end only keeps where it stood. Null when a compaction of
       * unknown size left no reading.
       */
      readonly context?: ThreadTokenUsageSnapshot | null;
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
      /** Its agent's own id for it, as its task events name it. */
      readonly native?: string;
      /** What it said as it ended, in a line. */
      readonly report?: string;
      /**
       * The Mate's own work ended while no turn of its agent was open: its result waits for a turn
       * the agent opens itself (one ended in a turn is folded into that turn).
       */
      readonly betweenTurns?: true;
    }
  /**
   * Words went to a helper: from the one named, else from the Mate in its turn. Who reads them is
   * not said.
   */
  | { readonly kind: "work-handed"; readonly turn?: TurnHandle; readonly helper?: string }
  /** A limit whose reset was unknown learned its reset time (the driver's rate-limit report). */
  | { readonly kind: "usage-reset-known"; readonly resetsAt: number }
  | { readonly kind: "session-exited"; readonly reason: string }
  /**
   * The agent is between turns with nothing waiting for it: every result of its finished work has
   * reached it, however many one turn took (Claude's idle, after it drained what it held).
   */
  | { readonly kind: "agent-caught-up" }
  /** A message steered into the running turn reached the model; `turn` is its send's handle, its item. */
  | { readonly kind: "message-taken"; readonly turn: TurnHandle }
  /** The agent refused a message steered into its turn: it will never read it there. */
  | { readonly kind: "message-dropped"; readonly turn: TurnHandle }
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
/**
 * One send of a Mate's change to GitHub as HQ's state shows it: the change, its code repository,
 * the commit sent, how it stands, when it started, and the pull request's address once it is done.
 */
export interface GithubSendTold {
  readonly change: number;
  readonly repo: string;
  readonly head: string;
  readonly state: string;
  readonly at: string;
  readonly url: string | null;
}

export interface HeldTask {
  readonly taskId: string;
  readonly title: string | null;
}

/** A person's pick of an agent as the engine takes it (`ChooseAgent`'s fields). */
type AgentPick = {
  readonly instanceId: string;
  readonly driver: string;
  readonly model: string;
  readonly options?: ReadonlyArray<ProviderOptionSelection>;
  readonly resumes: boolean;
};

/** What a message carries of the person's settings: its agent or model, and how freely it works. */
type TurnSettings = {
  readonly on?: AgentPick;
  readonly runtimeMode?: RuntimeMode;
};

export type Command =
  | {
      readonly _tag: "Send";
      readonly into?: NonNullable<EngineSendInput["into"]>;
      readonly text: string;
      /**
       * The agent, model and mode the person picked for this message, set in the same step before
       * it is taken (a ChooseAgent and a SetRuntimeMode): never set without the message.
       */
      readonly settings?: TurnSettings;
      /**
       * Pictures by reference, captured into the asset store before the command is told; files by
       * the id they were uploaded under.
       */
      readonly attachments?: ReadonlyArray<ChatImageAttachment | ChatFileAttachment>;
      /** What of `text` its author wrote, where a crew sent other words along: its item keeps it. */
      readonly own?: Extract<ItemBody, { readonly kind: "person" }>["own"];
      /** A maintenance command (`/compact`, `/logout`): never continued after a restart. */
      readonly maintenance?: boolean;
      /**
       * The crew's card this turn carries: the record opens the run on it, a `note` of the crew's,
       * never a person's message; the agent gets `text`.
       */
      readonly card?: CrewCard;
      /**
       * With `card`: the Draft the crew tells the Mate about, the one its run worked in. The run the
       * card opens works on it (`RunQueued.about`), as a wake's does.
       */
      readonly about?: RunDraft;
      /** `plan`: the agent plans the turn and changes nothing. Absent: default. */
      readonly interactionMode?: ProviderInteractionMode;
      /** What the agent hears with `text` that the person did not type (`toldWith`). */
      readonly context?: ReadonlyArray<string>;
      /** The language of the person's app (`PersonLocale`): the run's `<zerops-where>` names it. */
      readonly locale?: string;
      /**
       * Where the message came from (the person item's `from`): absent, typed by the person. A
       * Mate's message (`mate`) opens a run of its own behind whatever is on, never steered into
       * one, and lifts no usage pause: the person did not write.
       */
      readonly from?: ItemFrom;
      /** HQ confirmed a take on this Mate, so it can also open a new take after a release. */
      readonly takenFromHq?: true;
      /** The take number that take's brief came with. */
      readonly take?: number;
      /**
       * The run that broke off which the person's press goes on with (Try again, Continue after
       * a restart): the message's run joins it, or the press is refused (`continuable`).
       */
      readonly continues?: RunId;
      /**
       * What the agent hears in place of `text` and its context: a Mate's message framed for its
       * agent. The person item keeps `text`, the sending Mate's own words.
       */
      readonly told?: string;
    }
  /** Starts the brief an expired sign-in refused in `runId` again, for its numbered take. */
  | { readonly _tag: "StartBriefAgain"; readonly runId: RunId; readonly take: number }
  | { readonly _tag: "ReleaseTaskTake"; readonly taskId: string; readonly runId: RunId }
  | {
      readonly _tag: "Stop";
      readonly runId?: RunId;
      /** The turn the person saw (its first run; with `waiting`, the run itself): refused once a turn begun after it runs. */
      readonly expectTurnId?: RunId;
      /** The person's words the control drew waiting: taken back with the Stop, turn or none. */
      readonly waiting?: ReadonlyArray<RunId>;
      /**
       * From a crewmate's crew: whether it keeps what the agent had not read and says it again. Absent:
       * no crew asks.
       */
      readonly crew?: boolean;
      readonly settledNotice?: never;
    }
  | {
      readonly _tag: "Stop";
      readonly runId: RunId;
      /** Settles the notice in place if its run is still queued when the Stop is applied. */
      readonly settledNotice: MateSettledNoticeItem;
      readonly crew?: never;
    }
  /** Stops one piece of the agent's work (its `work` item) and what it started; its run goes on. */
  | { readonly _tag: "StopWork"; readonly itemId: ItemId }
  /** The person takes back their message while it still waits: refused once an agent has it. */
  | { readonly _tag: "Withdraw"; readonly runId: RunId }
  /**
   * A composer took the words of its author's message that no agent had: one whose run ended before
   * it (`back`), or one a Stop left unread in its turn (`delivery.unread`).
   */
  | { readonly _tag: "TakeBack"; readonly itemId: ItemId }
  /**
   * The agent moves a person's message sent into its running turn behind that turn
   * (`queue_after_this`): another task, run as a turn of its own when this one ends.
   */
  | { readonly _tag: "Requeue"; readonly itemId: ItemId }
  /**
   * The person asks the work a usage limit holds to try the provider now; `on`: on another agent
   * or model, picked as a ChooseAgent first, so the work goes on there in the same step.
   */
  | {
      readonly _tag: "Continue";
      readonly on?: AgentPick;
    }
  /** What the provider reports now of the usage of the account the agent is signed in to. */
  | { readonly _tag: "ProviderUsage"; readonly usage: ProviderUsageReport }
  /**
   * The designs' service saw a file of a design changed by this Mate's own agent (`AgentDesignWrites`),
   * last written at `at`: every run of the conversation at work then drew it, or the `helper`
   * whose call names the file, by its key, which may have outlived its run.
   */
  | {
      readonly _tag: "AgentDrew";
      readonly design: string;
      readonly file: string;
      readonly how: DrewHow;
      readonly helper?: string;
      readonly at: number;
    }
  | {
      readonly _tag: "Answer";
      readonly requestId: RequestId;
      readonly answer: unknown;
      /** What the record shows of the answer: never a vault value. */
      readonly summary: string;
      /** Said on a voice call: its words carry what that means for the agent (`calledWith`). */
      readonly call?: true;
    }
  /** Close a request unanswered: only one its agent does not wait on. The agent is not told. */
  | { readonly _tag: "Dismiss"; readonly requestId: RequestId }
  /** The boot's: closes the open ask where to start `requestId` that names no branch; any other is left. */
  | { readonly _tag: "CloseUnnamedStart"; readonly requestId: RequestId }
  | {
      readonly _tag: "Steer";
      readonly runId: RunId;
      readonly text: string;
      /** What the agent hears with `text` that the person did not type (`toldWith`). */
      readonly context?: ReadonlyArray<string>;
      /** As `Send`'s: only where the session's steer takes them (`steerAttachments`). */
      readonly attachments?: ReadonlyArray<ChatImageAttachment | ChatFileAttachment>;
      /** As `Send`'s: what of `text` its author wrote. */
      readonly own?: Extract<ItemBody, { readonly kind: "person" }>["own"];
      /** As `Send`'s: the run it steers into works on it until it ends. */
      readonly about?: MessageAbout;
      /** A page wrote it for the person: its item keeps it, as a send's does. */
      readonly panel?: true;
      /** Sent to be put on the Board (`/board`): its item keeps it, as a send's does. */
      readonly board?: true;
      /** Sent for the person on a voice call: its item keeps it, as a send's does. */
      readonly call?: true;
      /** As `Send`'s: the person's agent, model and mode for the next run, set in this step. */
      readonly settings?: TurnSettings;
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
  /** The person began writing: the session their message goes on starts now (`prepareSession`). */
  | { readonly _tag: "PrepareSession" }
  /** The conversation is given the agent it belongs to: instance, driver, model and profile. */
  | { readonly _tag: "AssignAgent"; readonly agent: ConversationAgent }
  /** Close the conversation's session from outside: the person signed out. */
  | { readonly _tag: "CloseSession"; readonly reason: "signed-out" }
  /** The agent's tools were replaced (a zcp commit): the session closes once at rest, never mid-turn. */
  | { readonly _tag: "ReplaceTools" }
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
   * The Zerops side's: a call of the agent's took the copy of an open Draft's branch, or handed the
   * Draft over. The run whose call it was works on that Draft.
   */
  | {
      readonly _tag: "CallNamedDraft";
      readonly draft: RunDraft;
      readonly providerTurnId?: string;
    }
  /**
   * The Zerops side's: the answer to a message this conversation sent another Mate was settled
   * where it did not open here (`MateAnswerHeard`); nothing where it no longer waits on it.
   */
  | { readonly _tag: "ForgetMateAnswer"; readonly messageId: string }
  /**
   * The Zerops side's: HQ's origin of the application's repository `repo` (its `origin`
   * delivery), `null` for none. The open origin and mirror asks of `repo` it settles are answered
   * from it; any other, and an ask already answered, is left as it is.
   */
  | {
      readonly _tag: "OriginTold";
      readonly repo: string;
      readonly origin: {
        readonly url: string;
        readonly mode: string;
        readonly main: string;
      } | null;
    }
  /**
   * The Zerops side's: the sends to GitHub HQ's state of the Mate's own changes shows (`githubSends`
   * on its change rows). An open send ask of a change and repository with a `done` send that
   * started since it opened is answered sent with the pull request's address; any other, and an ask
   * answered already, is left as it is.
   */
  | {
      readonly _tag: "GithubSendsTold";
      readonly sends: ReadonlyArray<GithubSendTold>;
    }
  /**
   * The Zerops side's, as the person who put it: HQ put the work of the board ask `requestId` on
   * the Board (its `board-put` delivery), as the tasks `taskIds` in the order asked. The open ask
   * is answered put with them; an ask answered already, or none, is left as it is.
   */
  | {
      readonly _tag: "BoardPutTold";
      readonly requestId: RequestId;
      readonly taskIds: ReadonlyArray<string>;
    }
  /**
   * The Zerops side's, as the person who saved: HQ ended the restarts of the person's save for the
   * vault or secret ask `requestId` (its `vault-restarted` delivery), in project `projectId`
   * after `keys` were written. Service ids, named by `names` where the ask carried them. The open
   * ask is answered saved with them; one HQ found nothing written for is left open.
   */
  | {
      readonly _tag: "VaultRestartedTold";
      readonly requestId: RequestId;
      readonly projectId: string;
      /** Whether `projectId` is the Mate's own project, where its vault asks' values live. */
      readonly ownProject: boolean;
      readonly keys: ReadonlyArray<string>;
      readonly restarted: ReadonlyArray<string>;
      readonly stopped: ReadonlyArray<string>;
      readonly failed: {
        readonly serviceId: string | null;
        readonly code: string;
        readonly left: ReadonlyArray<string>;
      } | null;
      readonly names: Readonly<Record<string, string>>;
    }
  /**
   * The Zerops side's: zcp reads that the value the vault or secret ask `requestId` asks for is
   * there, set by whomever, that a person said it stays empty (`empty`), or that it is not there
   * yet and main's recipe gives it (`recipe`). The open ask is answered with it; one answered
   * already, or none, is left as it is.
   */
  | {
      readonly _tag: "ValueHeldTold";
      readonly requestId: RequestId;
      readonly empty?: true;
      readonly recipe?: true;
    }
  /**
   * Records a settled change notice: in place where the notice opened a run that ended, else as an
   * item of its own without a run.
   */
  | { readonly _tag: "RecordSettledNotice"; readonly item: MateSettledNoticeItem }
  /**
   * The Zerops side's: the note that went back as the answer to another Mate's message, and that
   * Mate: a `mate.answer` marker, so every client draws the note as addressed to it, and names it
   * a follow-up where it went as one (`followUp`).
   */
  | {
      readonly _tag: "MarkMateAnswer";
      readonly messageId: string;
      readonly itemId: ItemId;
      readonly to: MateMessageFrom;
      readonly followUp?: true;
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
      /** The Draft the run it starts works on (`WakeArmed.about`). */
      readonly about?: RunDraft;
      /** Arms again only a wake still armed: one that fired or was cancelled since is refused. */
      readonly rearm?: true;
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

/** An owner's command as its caller addressed it: whose it is, who asks, and its number. */
export interface OwnerEnvelope<C> {
  /** The wire binds the request before it resolves settings or replaces uploads with claimed copies. */
  readonly requestKey?: string;
  readonly commandId: CommandId;
  /** The owner's id: a conversation's, or `crew/main`. */
  readonly conversationId: ConversationId;
  readonly principal: Principal;
  readonly command: C;
}

export type Envelope = OwnerEnvelope<Command> & {
  readonly wokenHelper?: boolean;
};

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
