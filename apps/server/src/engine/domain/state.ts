/**
 * A conversation's state: what `decide` reads and `evolve` folds. Plain JSON, so a snapshot is
 * `JSON.stringify` of it. It holds what the rules need, never the record: every run not ended
 * plus the last ended one, the open items and requests, the armed wakes and the effects in flight.
 *
 * @module engine/domain/state
 */
import type {
  ConversationAgent,
  ConversationId,
  DrewHow,
  EffectId,
  ItemActor,
  ItemBody,
  ItemId,
  PersonAttachment,
  Principal,
  ProviderApprovalOption,
  ProviderInteractionMode,
  ProviderOptionSelection,
  RequestAsk,
  RequestId,
  RotateSessionReason,
  RunAgent,
  RunDraft,
  RunEnd,
  RunEndSource,
  RunId,
  RunState,
  RunTrigger,
  SessionCapabilities,
  SessionCloseReason,
  SessionId,
  ThreadLease,
  LeaseReleaseTarget,
  ThreadTokenUsageSnapshot,
  TurnHandle,
  WakeId,
} from "@t3tools/contracts";
import { isCardAsk, RuntimeMode, sameRunDraft, WORK_ALIVE } from "@t3tools/contracts";

import type { AwaitedAnswer } from "./mateAsks.ts";
import type { Take } from "./takeTable.ts";

/** How many ended runs the state keeps beyond those that open items, runs or wakes still need. */
export const KEPT_ENDED_RUNS = 16;

export { HELD_FOR_SEND } from "@t3tools/contracts";

/**
 * A word naming the latest change that folds the same events into another state while the state's
 * shape stays. A stored snapshot is read only by a build whose state has its shape (hashed by the
 * build, `scripts/lib/state-shapes.ts`) and this word (`EngineStore`), so a change of shape needs
 * nothing here; a change of meaning alone writes a new word. A word, never a counter: two changes in
 * flight write different words and meet as a conflict.
 */
export const STATE_EPOCH = "try-again-keeps-its-task";

/** A file of the Mate's designs a run's agent changed, and what became of it over the run. */
export interface RunDrawn {
  readonly design: string;
  readonly file: string;
  readonly how?: DrewHow;
}

/**
 * A file a helper that `runId` started drew after that run had ended (`HelperDrew`): `own` is what that
 * run had made of it itself, null for nothing.
 */
export interface HelperDrawn {
  readonly runId: RunId;
  readonly design: string;
  readonly file: string;
  readonly how: DrewHow | null;
  readonly own: DrewHow | null;
  /** The helpers known to have written it, by key. */
  readonly helpers: ReadonlyArray<string>;
}

export interface StopRecovery {
  readonly runId: RunId;
  readonly items: ReadonlyArray<ItemId>;
}

export interface RunRecord {
  readonly recoveredHistory?: StopRecovery;
  readonly id: RunId;
  readonly ordinal: number;
  /** Sequence of its `RunQueued`. */
  readonly seq: number;
  /** Sequence of its own person message, else of its `RunQueued`: a person message after it is newer. */
  readonly sinceSeq: number;
  readonly askedBy: string | null;
  readonly trigger: RunTrigger;
  readonly joins: RunId | null;
  readonly taskId: string | null;
  /** On the run a taken brief began: the take number HQ sent with it. */
  readonly takeNumber?: number;
  readonly principal: Principal;
  readonly maintenance: boolean;
  readonly text: string;
  readonly state: RunState;
  readonly sessionId: SessionId | null;
  /** The agent it ran on (`RunAgent`): set once, when its message went to a session or the agent opened its turn. */
  readonly agent: RunAgent | null;
  readonly providerTurnId: string | null;
  /** The turn the run lives in, once it is sending or started. */
  readonly turn: TurnHandle | null;
  /**
   * Turns filed under it beside its own while a message was on its way (`TurnFiled`), with the
   * driver's id for each and whether the agent opened it itself (`own`), else a steer into it did:
   * their items are its, their ends are not.
   */
  readonly filed?: ReadonlyArray<{
    readonly turn: TurnHandle;
    readonly providerTurnId: string | null;
    readonly own: boolean;
    readonly restricted?: true;
  }>;
  readonly waitingOn: RequestId | null;
  /**
   * How long it waited on the person so far, from each `RunWaiting` to its `RunResumed`: not its
   * work, so the clock of how long it worked leaves it out (`ConversationRowState.workedFrom`).
   * Absent: it never waited.
   */
  readonly waitedMs?: number;
  /** While it waits on the person: since when (`RunWaiting`). */
  readonly waitingFrom?: number;
  readonly stopAsked: {
    readonly by: Principal;
    readonly at: number;
    /** In a crewmate's conversation: whether its crew asked; absent, it did (`RunStopAsked`). */
    readonly crew?: boolean;
  } | null;
  readonly end: RunEnd | null;
  readonly endSource: RunEndSource | null;
  readonly queuedAt: number;
  readonly admittedAt: number | null;
  readonly startedAt: number | null;
  readonly endedAt: number | null;
  readonly lastActivityAt: number | null;
  readonly unresponsiveSince: number | null;
  /** The files of the Mate's designs it shows as drawn (`RunDrew`), in that order. */
  readonly drew?: ReadonlyArray<RunDrawn>;
  readonly nextItemOrdinal: number;
  readonly nextRequestOrdinal: number;
  /** Where its last request sits among its items: the ordinal its next one had then, 0 before any. */
  readonly lastAskedBeforeItem: number;
  readonly sessionOpenAttempts: number;
  /** Sends asked for this run: a run requeued before its send started sends again. */
  readonly sendAttempts: number;
  /** What cut a send of its message that may have reached the agent (`RunRequeued`). */
  readonly resentAfter?: string;
  /** Its turn began with the brief a new agent gets (`BriefGiven`): one that goes again needs it again. */
  readonly briefed?: true;
  /** Its admission (`run.prepare`): none asked, asked, or settled — the send waits on it. */
  readonly prepare: "none" | "asked" | "done";
  /** The agent instance its latest admission ask was for: an admission holds for that one only. */
  readonly preparedFor: string | null;
  /** Admission asks made for this run: one more each time it is asked for another instance. */
  readonly prepareAsks: number;
  /**
   * Whose login its latest admission put it on, then the one its own session opened on
   * (`SessionRecord.login`). Absent where admission did not say.
   */
  readonly login?: string;
  /** What this run's latest admission read for the agent. */
  readonly where?: string;
  /** The language of the person's app when they sent its message (`RunQueued.locale`). */
  readonly locale?: string;
  /**
   * The gate's words on calls of the agent's that its driver refused without them, taken by this
   * run's latest admission: they go with this run's message.
   */
  readonly refused?: ReadonlyArray<string>;
  /** The person message that queued it, as the record shows it. */
  readonly personBody: PersonBody | null;
  /** The files it sends with a card (`RunQueued.attachments`); absent: none. */
  readonly attachments?: ReadonlyArray<PersonAttachment>;
  /**
   * Its own messages that name a Draft, in the order they came: its opening message's aim or
   * notice, then each aimed message steered into it, while it is delivered or being delivered (a
   * steer the agent refused names none; a message that folds into another names none: only typed
   * words fold).
   */
  readonly aimed: ReadonlyArray<AimedMessage>;
  /**
   * What the run it joins passes on (`passedOnAbout`), as it stood when this one was queued; nothing
   * when it joins only as the latest that ran (`RunQueued.joinsLatest`).
   */
  readonly joinedAbout: ReadonlyArray<RunDraft>;
  /** The Draft the wake that queued it names (`RunQueued.about`): a merged Draft's wake. */
  readonly wokeAbout: ReadonlyArray<RunDraft>;
  /**
   * What the run whose turn it started in was about, as it stood then: the turn a steer into
   * another run opened, filed under that run (`TurnFiled`), which its message then went into
   * (`RunStarted` in that turn). The agent's own turn filed there gives nothing: its message's run
   * is not known to go on with that work.
   */
  readonly takenAbout: ReadonlyArray<RunDraft>;
  /** The Drafts its own calls took the copy of or handed over (`RunNamedDraft`), in order; absent: none. */
  readonly named?: ReadonlyArray<RunDraft>;
  /**
   * The person's messages queued in a row before its own that go in its turn, oldest first: each
   * one's run ended folded into this one (`RunEnd` "folded").
   */
  readonly folded: ReadonlyArray<FoldedMessage>;
  /**
   * The widest mode it may run in: what the conversation had before another person changed it while
   * this one's message waited or worked. Its own person's next choice of a mode lifts it. A run
   * the engine queues to go on with it keeps it. Absent: the conversation's mode.
   */
  readonly modeAtMost?: RuntimeMode;
  /** The turn's interaction mode: `plan` asks the agent for a plan. */
  readonly interactionMode: ProviderInteractionMode;
  /**
   * Its turn sleeps on a question asked by message that the person dismissed (Codex waits for
   * input inside the turn): the person's next message goes into this turn, not after it.
   */
  readonly awaitsMessage: boolean;
  /**
   * The agent's latest words in this run as the person has them: what a continuation after a cut
   * tells the agent, whose own session may hold more than reached the person. None once the agent
   * went on to something else (a call), which the person saw whole.
   */
  readonly lastSaid: LastSaid | null;
}

/** A message of a run's that names a Draft (`messageAbout`): its item, and the Draft. */
interface AimedMessage {
  readonly itemId: ItemId;
  readonly draft: RunDraft;
}

/** A person's message that goes in a later run's turn: its own run, its item, what the agent is told. */
interface FoldedMessage {
  readonly runId: RunId;
  readonly itemId: ItemId;
  readonly text: string;
  readonly body: PersonBody;
}

/**
 * The Drafts a run works on (`Run.about`): what the run it joins works on, whatever kind of run that
 * is (a compaction, a withdrawn one), then the one the wake that queued it names, then those its
 * own messages name, then what the run whose filed turn its message went into was about, then those
 * its own calls name.
 */
export const runAbout = (
  run: Pick<RunRecord, "aimed" | "joinedAbout" | "wokeAbout" | "takenAbout" | "named">,
): ReadonlyArray<RunDraft> =>
  withAbout(run.joinedAbout, [
    ...run.wokeAbout,
    ...run.aimed.map((message) => message.draft),
    ...run.takenAbout,
    ...(run.named ?? []),
  ]);

/**
 * What a run that goes on with `run` works on. A message refused before its run began leaves that
 * run about nothing, but the run that goes on says the message again (`wordsOf`) and works on its Draft.
 */
export const passedOnAbout = (run: RunRecord): ReadonlyArray<RunDraft> => {
  const again =
    run.end?.kind === "failed" && run.personBody?.delivery.state === "refused"
      ? messageAbout(run.personBody)
      : undefined;
  return again === undefined ? runAbout(run) : withAbout(runAbout(run), [again]);
};

/**
 * The Draft a person's message names, with its application: the one it was aimed at, or a
 * notice's. An aim from a client that names no application names no Draft (`MessageAbout.appId`);
 * a notice's application and number are any string and integer on the wire, and one with no
 * application or a number below 1 names none (`RunAbout`).
 */
export const messageAbout = (body: Pick<PersonBody, "from">): RunDraft | undefined => {
  const notice =
    body.from.kind === "mate" && body.from.message.kind === "notice"
      ? body.from.message.about
      : undefined;
  const about =
    body.from.kind === "aimed"
      ? body.from.about?.kind === "change"
        ? body.from.about
        : undefined
      : notice !== undefined && !("service" in notice)
        ? notice
        : undefined;
  return about?.appId !== undefined && about.appId.trim() !== "" && about.number >= 1
    ? { appId: about.appId, number: about.number }
    : undefined;
};

/** `about` with `drafts` added, each once, in order. */
export const withAbout = (
  about: ReadonlyArray<RunDraft>,
  drafts: ReadonlyArray<RunDraft>,
): ReadonlyArray<RunDraft> => {
  const added = drafts.filter(
    (draft, index) =>
      !about.some((held) => sameRunDraft(held, draft)) &&
      drafts.findIndex((other) => sameRunDraft(other, draft)) === index,
  );
  return added.length === 0 ? about : [...about, ...added];
};

/** The files of a run's own message, or of the card it was sent as. */
export const ownFilesOf = (
  run: Pick<RunRecord, "personBody" | "attachments">,
): ReadonlyArray<PersonAttachment> => run.personBody?.attachments ?? run.attachments ?? [];

/** Where the agent's words stood: an answer up to its last words, or a thought before any answer. */
export type LastSaid =
  | { readonly kind: "answer"; readonly tail: string }
  | { readonly kind: "thinking" };

/** How much of an answer's end a continuation quotes back to the agent. */
const LAST_SAID_TAIL = 200;

/** The end of an answer as a continuation quotes it: its last words, whole words only. */
export const tailOf = (text: string): string => {
  const words = text.replace(/\s+/gu, " ").trim();
  if (words.length <= LAST_SAID_TAIL) return words;
  const end = words.slice(-LAST_SAID_TAIL);
  const space = end.indexOf(" ");
  return `…${space < 0 ? end : end.slice(space + 1)}`;
};

/** What an item of the agent's own says of where its words stand; undefined: it says nothing. */
export const lastSaidOf = (body: ItemBody): LastSaid | null | undefined => {
  switch (body.kind) {
    case "note":
      // A plan is said whole by its call: nothing of it is left to carry on.
      if (body.answer) return null;
      return body.text.trim() === ""
        ? { kind: "thinking" }
        : { kind: "answer", tail: tailOf(body.text) };
    case "thought":
      return { kind: "thinking" };
    case "call":
    case "work":
      return null;
    default:
      return undefined;
  }
};

export type PersonBody = Extract<ItemBody, { readonly kind: "person" }>;

export interface OpenItem {
  readonly id: ItemId;
  readonly runId: RunId | null;
  readonly key: string | null;
  readonly by: ItemActor;
  readonly body: ItemBody;
  /** The event that opened it, and when. */
  readonly seq: number;
  readonly at: number;
  /** As `RunRecord.modeAtMost`, for a person's message sent into another run. */
  readonly modeAtMost?: RuntimeMode;
}

/** An item the driver closed, kept by its key so a signal delivered again changes nothing. */
interface ClosedItem {
  readonly itemId: ItemId;
  /** `contentDigest` of its body as recorded. */
  readonly digest: string;
  /** Background work's end, as first recorded: a later word on it keeps that time. */
  readonly endedAt?: number;
  /** How a helper of the agent's ended, or its status since it woke. */
  readonly helper?: string;
  /** The latest run that tells of the helper, where its own had ended (`HelpersTold`). */
  readonly toldIn?: RunId;
  /** A driver's word about the turn (an error, a limit), which its agent never said. */
  readonly notAgents?: true;
}

/** A closed item found by the driver's key, and the run it closed in. */
export interface KeptClose {
  readonly runId: RunId;
  readonly item: ClosedItem;
}

/**
 * The closed item with the driver's key, in whichever kept run closed it (at most the kept ended
 * runs and the active one); the newest run's when two did.
 */
export const closedByKey = (state: ConversationState, key: string): KeptClose | undefined => {
  let found: KeptClose | undefined;
  let ordinal = -1;
  for (const runId of Object.keys(state.closedItems) as Array<RunId>) {
    const item = state.closedItems[runId]?.[key];
    if (item === undefined) continue;
    const at = state.runs[runId]?.ordinal ?? 0;
    if (at > ordinal) {
      found = { runId, item };
      ordinal = at;
    }
  }
  return found;
};

export interface OpenRequest {
  readonly opened?: { readonly seq: number; readonly at: number; readonly words: string | null };
  readonly reopenedAt?: number;
  readonly id: RequestId;
  readonly runId: RunId;
  readonly key: string;
  readonly answerable: boolean;
  readonly principal: Principal;
  /** Answers given so far: one the provider failed to take is given again as a new effect. */
  readonly answers: number;
  /** What it asks; absent in a snapshot taken before it was kept. */
  readonly kind?: RequestAsk["kind"];
  /** An approval's answers as its agent offered them: no other grant is taken. */
  readonly options?: ReadonlyArray<ProviderApprovalOption>;
  /** A question its agent does not wait on (asked by message): it may close unanswered. */
  readonly dismissible?: boolean;
  /** Asked by a helper: it outlives its run while the session that asked lives. */
  readonly byHelper?: true;
  /** The turn whose own call waits on the answer, parked until the person answers. */
  readonly parks?: TurnHandle;
  /**
   * A question its agent waits on: its questions as asked, so a session's end can ask them again
   * by message (`endRun`). Absent in a snapshot taken before it was kept.
   */
  readonly asked?: ReadonlyArray<unknown>;
  /** A question asked by message: what it asks, by question id, to word the answer's message. */
  readonly questions?: ReadonlyArray<{ readonly id: string; readonly question: string }>;
  /** A value asked of the person: its key and vault, to word the agent's line on the answer and to ask zcp whether it is there. */
  readonly vault?: Pick<VaultAsk, "key" | "scope" | "replace"> & {
    /** When its card opened: a decline is of the ask made by then. Absent in an older snapshot. */
    readonly askedAt?: number;
  };
  /** A secret asked for stage or production: its key, vault and environment, to settle and word it. */
  readonly secret?: Pick<SecretAsk, "key" | "scope" | "environment" | "restart"> & {
    /** When its card opened, as for `vault`. */
    readonly askedAt?: number;
  };
  /** An origin asked of the person: its address and HQ repository, to word the agent's line. */
  readonly origin?: Pick<OriginAsk, "url" | "repo">;
  /** A repository asked to be connected to GitHub: its name, to word the agent's line. */
  readonly mirror?: Pick<MirrorAsk, "repo">;
  /**
   * A change asked to be sent to GitHub once: its repository and number, to settle and word it,
   * and when its card opened: only a send that started since answers it.
   */
  readonly githubSend?: Pick<GithubSendAsk, "repo" | "change"> & { readonly askedAt: number };
  /**
   * Where zcp offered to start: the question id, the versions it will take as an answer, and the
   * repository and branch it asks about (branch absent from a zcp that names none).
   */
  readonly start?: Pick<
    Extract<RequestAsk, { kind: "start" }>["start"],
    "id" | "candidates" | "places" | "branch" | "repo"
  >;
  /** Work proposed for the Board: its title as proposed, to word the agent's line. */
  readonly board?: Pick<BoardAsk, "title">;
  /** A plan proposed for the Board: its tasks' titles as proposed, in order, for the agent's line. */
  readonly boardPlan?: { readonly titles: ReadonlyArray<string> };
}

/**
 * An ask the record keeps and no turn waits on: one on a card, or a question asked by message.
 * A restart loses nothing of it, so it never holds an update back.
 */
export const isRecordKeptAsk = (
  request: Pick<OpenRequest, "dismissible"> & { readonly kind?: string | undefined },
): boolean => request.dismissible === true || isCardAsk(request.kind);

/**
 * A question its agent waits on that a session's end asks again by message (`askAgainByMessage`):
 * a restart loses nothing of it, the person's answer goes on as their message.
 */
export const isAskedAgainByMessage = <R extends Pick<OpenRequest, "kind" | "asked" | "byHelper">>(
  request: R,
): request is R & { readonly asked: ReadonlyArray<unknown> } =>
  request.kind === "question" && request.asked !== undefined && request.byHelper !== true;

export type VaultAsk = Extract<RequestAsk, { readonly kind: "vault" }>;
export type SecretAsk = Extract<RequestAsk, { readonly kind: "secret" }>;
export type OriginAsk = Extract<RequestAsk, { readonly kind: "origin" }>;
export type MirrorAsk = Extract<RequestAsk, { readonly kind: "mirror" }>;
export type GithubSendAsk = Extract<RequestAsk, { readonly kind: "github-send" }>;
type BoardAsk = Extract<RequestAsk, { readonly kind: "board" }>;

export interface ArmedWake {
  readonly lostRuns?: ReadonlyArray<RunId | null>;
  readonly id: WakeId;
  readonly kind: string;
  readonly dueAt: number;
  readonly cron: string | null;
  readonly principal: Principal;
  readonly joins: RunId | null;
  readonly text: string | null;
  /** The Draft the run it starts works on (`WakeArmed.about`). */
  readonly about?: RunDraft;
  /** Sequence of its `WakeArmed`: a person message after it is newer work. */
  readonly armedSeq: number;
}

interface EffectInFlight {
  readonly id: EffectId;
  readonly kind: string;
  readonly runId: RunId | null;
  readonly leaseRelease?: LeaseReleaseTarget;
  /** The wake its outcome arms (`EffectRequested.wakes`). */
  readonly wakes?: HeldWake;
}

/** A wake held until an effect settles: armed then, due at once. */
export interface HeldWake {
  readonly wakeId: WakeId;
  readonly kind: string;
  readonly principal: Principal;
  readonly joins: RunId | null;
  readonly text: string;
  /** What the agent also hears when the tell it waits on was not taken; absent, the tell's own words. */
  readonly missed?: string;
}

export interface SessionRecord {
  readonly generation?: number;
  readonly id: SessionId;
  readonly driver: string;
  /** The model the engine asked for when it opened: what fit compares. */
  readonly requestedModel: string | null;
  /** The provider instance it was opened on; null for one opened before the engine said. */
  readonly instanceId: string | null;
  /** The model the driver reports, in its own spelling. */
  readonly model: string | null;
  /** The model options it opened with; null for one opened before the engine said. */
  readonly options: ReadonlyArray<ProviderOptionSelection> | null;
  /** The runtime mode it opened with; null for one opened before the engine said. */
  readonly runtimeMode: RuntimeMode | null;
  /** Whose login its agent was started on; absent where nothing said. */
  readonly login?: string;
  readonly nativeRef: string | null;
  readonly capabilities: SessionCapabilities;
  /** Closes asked of it: one an idle check kept is asked again later as a new effect. */
  readonly closeAttempts: number;
  /**
   * Its agent's tools were replaced since it opened (`SessionToolsReplaced`): it closes once at
   * rest. Read loosely: a record from before it carries none.
   */
  readonly toolsStale?: boolean;
}

export interface ConversationState {
  readonly conversationId: ConversationId;
  readonly headSeq: number;
  readonly observedAt?: number;
  readonly archive?: { readonly by: Principal; readonly at: number };
  readonly answerLine?: { readonly runId: RunId | null; readonly text: string };
  /** How the earlier (V1) record was left: its last run and the agent's last words. */
  readonly importedEnd?: {
    readonly run: Pick<
      RunRecord,
      "id" | "ordinal" | "trigger" | "principal" | "end" | "endedAt"
    > | null;
    readonly answer: { readonly runId: RunId | null; readonly text: string } | null;
  };
  readonly archived: boolean;
  /** The agent the conversation belongs to, once assigned. */
  readonly agent: ConversationAgent | null;
  readonly model: string | null;
  /** How freely the agent works, once a person set it; null: the workspace's mode. */
  readonly runtimeMode: RuntimeMode | null;
  /** The interaction mode of the person's latest message; null before one. */
  readonly interactionMode: ProviderInteractionMode | null;
  /**
   * Every pool container the agent leased that is still bound to it, in the order they were bound,
   * each with the task whose run acquired it.
   */
  readonly leases: ReadonlyArray<BoundLease>;
  /**
   * The generation of the conversation's provider thread: bumped when the conversation moves to
   * another instance or driver, whose saved resume state does not carry over, so its next session
   * starts fresh on a thread of its own.
   */
  readonly threadGeneration: number;
  readonly savedGeneration?: number;
  readonly recovery?: StopRecovery | null;
  readonly nextRunOrdinal: number;
  readonly runs: Readonly<Record<string, RunRecord>>;
  /** Queued runs, oldest first. */
  readonly queue: ReadonlyArray<RunId>;
  /** The run admitted, sending, running or waiting: one at a time. */
  readonly activeRunId: RunId | null;
  /** The last context reading recorded at a turn end, or null before one. */
  readonly context: ThreadTokenUsageSnapshot | null;
  readonly latestRunId: RunId | null;
  /** The latest ended runs, oldest first, kept so a wake or a self-started turn can join them. */
  readonly endedRuns: ReadonlyArray<RunId>;
  /** Each known turn's run: every turn-scoped signal is routed through it. Pruned with the runs. */
  readonly turns: Readonly<Record<string, RunId>>;
  /** Sequence of the latest message that replaces the work before it; one taken back unstarted does not. */
  readonly lastPersonSeq: number;
  /** The latest word on this agent since the last archive, including a steer or a withdrawn message. */
  readonly lastWordSeq: number;
  /** The messages it sent other Mates that no answer met yet, oldest first (`mateAsks`). */
  readonly awaits: ReadonlyArray<AwaitedAnswer>;
  /** The messages to other Mates whose answer it heard, newest last (`mateAsks`). */
  readonly answered: ReadonlyArray<string>;
  /** The item of the latest message another Mate sent it, ask or answer (`mateAsks`). */
  readonly lastMateItem: string | null;
  readonly session: SessionRecord | null;
  /** The close the engine asked of the session; nothing goes into it meanwhile. */
  readonly closing: {
    readonly sessionId: SessionId;
    readonly reason: SessionCloseReason;
    readonly effectId: EffectId;
  } | null;
  /** The session a model switch closed: the next one opened rotates from it. */
  readonly rotatingFrom: SessionId | null;
  /**
   * A rotation asked between turns (`RotateSession`): the open session closes before the next run
   * and the next one opens as it says. Cleared once that session has opened.
   */
  readonly rotation: {
    readonly reason: RotateSessionReason;
    readonly fresh: boolean;
    readonly seed: string | null;
  } | null;
  /**
   * Another agent took the started conversation over (`AgentAssigned.brief`): `due` until its
   * session opens and reads the record into a brief, then the brief, which goes before each message
   * sent until one starts a run (`BriefGiven`). Read loosely: a snapshot from before it carries
   * none.
   */
  readonly brief?: { readonly text: string } | "due" | null;
  /** The native thread of the last session, so the next one resumes it. */
  readonly lastNativeRef: string | null;
  /** The driver the latest run that reached an agent ran on: whether the next one switched. */
  readonly lastRunDriver: string | null;
  /**
   * The task whose work the agent's session holds: the last task's run sent on it, kept through a
   * person's, none once a fresh session opens on a thread of its own. Another task's run starts
   * afresh (`dispatch`).
   */
  readonly sessionTask: string | null;
  /**
   * The tasks of the Board a person took for this Mate into this conversation (each brief's
   * `taskId`, in a conversation that is not the Mate's tasks one), in the order of their latest
   * Take, from the Take on: a brief still queued behind a turn is listed. Each moves along its
   * table (`takeTable.ts`); the one in state `chapter` is the task each turn names.
   */
  readonly takes: ReadonlyArray<Take>;
  /**
   * A usage limit holds the queue until its wake fires or the pause lifts early.
   */
  readonly pausedUntil: number | "unknown" | null;
  /** The Mate's crew this conversation set up is starting: the queue waits for it. */
  readonly heldBy: "crew" | null;
  /** The refusal that holds the queue, even after its run leaves the bounded run history. */
  readonly usageLimit: {
    readonly at: number;
    readonly credentialFingerprint: string | null;
  } | null;
  /** The last usage probe's delay: the next one waits twice as long, up to an hour. */
  readonly usageProbeMs: number | null;
  readonly items: Readonly<Record<string, OpenItem>>;
  /**
   * Closed items of the kept runs, by run and then by the driver's key: closing one copies only its
   * run's items, never every kept run's. Read by key alone through `closedByKey`.
   */
  readonly closedItems: Readonly<Record<string, Readonly<Record<string, ClosedItem>>>>;
  /** Every request key the kept runs were asked, and its run: a request is asked once. */
  readonly askedKeys: Readonly<Record<string, RunId>>;
  readonly requests: Readonly<Record<string, OpenRequest>>;
  /** A save can finish after another tab declined the request. */
  readonly restartTargets: ReadonlyArray<Pick<OpenRequest, "id" | "vault" | "secret">>;
  /** Answered requests whose answer the provider has not taken yet, by the answer's effect. */
  readonly answering: Readonly<Record<string, OpenRequest>>;
  readonly wakes: Readonly<Record<string, ArmedWake>>;
  /**
   * The wake that fired last: the run it queues keeps the limit of the run that set it. A schedule
   * (`kind`) may share the agent's next turn of its own, so that turn is nobody's ask.
   */
  readonly firedWake: (Pick<ArmedWake, "id" | "joins" | "kind"> & { readonly seq: number }) | null;
  /**
   * The Mate's background work that finished between its agent's turns and whose result the agent
   * has not taken yet (`ReportDue`), by the run whose turn started each, oldest first: an agent
   * that opens its own turns (Claude) hands each over in a turn of its own, one per turn, and that
   * turn joins the run of the one it takes.
   */
  readonly reportsDue: ReadonlyArray<RunId>;
  /** What the kept runs' helpers drew after them, in that order; `tellDrawn` says which run shows it. */
  readonly helpersDrew: ReadonlyArray<HelperDrawn>;
  readonly effects: Readonly<Record<string, EffectInFlight>>;
}

export const initialState = (conversationId: ConversationId): ConversationState => ({
  conversationId,
  headSeq: 0,
  archived: false,
  agent: null,
  model: null,
  runtimeMode: null,
  interactionMode: null,
  leases: [],
  threadGeneration: 1,
  nextRunOrdinal: 1,
  runs: {},
  queue: [],
  activeRunId: null,
  context: null,
  latestRunId: null,
  endedRuns: [],
  turns: {},
  lastPersonSeq: 0,
  lastWordSeq: 0,
  awaits: [],
  answered: [],
  lastMateItem: null,
  session: null,
  closing: null,
  rotatingFrom: null,
  rotation: null,
  brief: null,
  lastNativeRef: null,
  lastRunDriver: null,
  sessionTask: null,
  takes: [],
  pausedUntil: null,
  heldBy: null,
  usageLimit: null,
  usageProbeMs: null,
  items: {},
  closedItems: {},
  askedKeys: {},
  requests: {},
  restartTargets: [],
  answering: {},
  wakes: {},
  firedWake: null,
  reportsDue: [],
  helpersDrew: [],
  effects: {},
});

export const activeRun = (state: ConversationState): RunRecord | undefined =>
  state.activeRunId === null ? undefined : state.runs[state.activeRunId];

/** Whether a run is a person's own message, whatever its state. */
export const ownWords = (run: RunRecord): boolean =>
  run.trigger.kind === "person" &&
  run.principal.kind === "person" &&
  !run.maintenance &&
  (run.personBody?.from.kind === "person" || run.personBody?.from.kind === "aimed");

/** Whether a run's message came back to its author and no composer took it yet. */
export const returnedWords = (run: RunRecord | undefined): boolean =>
  run?.personBody?.back !== undefined && run.personBody.takenBack === undefined;

/** Whether a run was stopped or taken back while it waited: nothing came of it. */
export const neverLetStart = (run: RunRecord): boolean =>
  run.end?.kind === "stopped" && run.admittedAt === null;

/**
 * A person's own message taken back before it was let start: nothing came of it, so what ended
 * before it stays the last that did.
 */
export const takenBackRun = (run: RunRecord | undefined): boolean =>
  run !== undefined && neverLetStart(run) && ownWords(run);

/** The run that ended last; one queued before it may have. One taken back only when nothing else ended. */
export const lastEndedRun = (state: ConversationState): RunRecord | null =>
  state.runs[
    state.endedRuns.findLast((id) => !takenBackRun(state.runs[id])) ?? state.endedRuns.at(-1) ?? ""
  ] ?? null;

/**
 * Every run in a crewmate's chat, whoever it ran for, is its crew's to carry on: the engine arms no
 * continuation, usage resume or lost-work turn for it. A person's message reaches it through its
 * crew, which holds it while the crew is paused or its copy frozen. A crew's report to another
 * conversation is not: the crew tells it once and tracks no run there, so that conversation's
 * engine carries it on as any other.
 */
export const crewCarriesOn = (state: ConversationState): boolean =>
  state.agent?.profile.kind === "crewmate";

const MODES = RuntimeMode.literals;

/** The stricter of two modes: the literals stand from asking for everything to full access. */
const stricter = (left: RuntimeMode, right: RuntimeMode): RuntimeMode =>
  MODES.indexOf(left) < MODES.indexOf(right) ? left : right;

/** How freely `run` works: as the conversation says, never wider than `RunRecord.modeAtMost`. */
export const modeFor = (state: ConversationState, run?: RunRecord): RuntimeMode | null =>
  state.runtimeMode === null || run?.modeAtMost === undefined
    ? state.runtimeMode
    : stricter(state.runtimeMode, run.modeAtMost);

/**
 * A run, or a message sent into one, once `by` changed the mode: a person's choice widens nobody
 * else's message. A run that ended keeps the limit too, for the run that goes on with it (a usage
 * limit, a restart), as a message does for the run it moves to unread.
 */
export const afterModeSet = <Asked extends { readonly modeAtMost?: RuntimeMode }>(
  state: ConversationState,
  asked: Asked,
  author: Principal,
  by: Principal,
): Asked => {
  if (by.kind !== "person" || author.kind !== "person") return asked;
  if (by.subject === author.subject) {
    if (asked.modeAtMost === undefined) return asked;
    const { modeAtMost: _, ...lifted } = asked;
    return lifted as Asked;
  }
  if (asked.modeAtMost !== undefined || state.runtimeMode === null) return asked;
  return { ...asked, modeAtMost: state.runtimeMode };
};

/** A person message sent after the run a wake continues: that message runs instead. */
export const newerPersonMessage = (
  state: ConversationState,
  wake: { readonly joins: RunId | null; readonly armedSeq: number },
): boolean => {
  const joined = wake.joins === null ? undefined : state.runs[wake.joins];
  return state.lastPersonSeq > (joined?.sinceSeq ?? wake.armedSeq);
};

/**
 * A lease bound to the conversation, with the task whose run acquired it, if any.
 */
interface BoundLease {
  readonly lease: ThreadLease;
  readonly taskId: string | null;
}

/** The identity zcp gave this holding. A pool can lease the same alias again. */
export const leaseHoldingId = (lease: Pick<ThreadLease, "alias" | "acquiredAt">): string | null =>
  lease.acquiredAt === undefined ? null : `${lease.alias}/${lease.acquiredAt}`;

/**
 * The run HQ's notice `messageId` opened, with its notice as the record shows it; none while the
 * notice opened no run.
 */
export const noticeOf = (state: ConversationState, messageId: string) => {
  for (const run of Object.values(state.runs)) {
    const from = run.personBody?.from;
    if (from?.kind === "mate" && from.message.kind === "notice" && from.message.id === messageId)
      return { run, item: from.message };
  }
  return undefined;
};

/** A short digest of a body's content: a signal delivered again carries the same one. */
export const contentDigest = (value: unknown): string => {
  const text = JSON.stringify(value) ?? "";
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}:${text.length}`;
};

/** The run a turn belongs to, while the state still keeps it. */
export const runOfTurn = (state: ConversationState, turn: string): RunRecord | undefined => {
  const id = state.turns[turn];
  return id === undefined ? undefined : state.runs[id];
};

/**
 * A call still running of a helper still at work: it runs on past the end of the turn that started
 * its helper, and closes as it returns or with its helper (`closeHelperCalls`).
 */
export const helperStillCalls = (
  state: ConversationState,
  { by, body }: { readonly by: ItemActor; readonly body: ItemBody },
): boolean =>
  by.kind === "helper" &&
  body.kind === "call" &&
  body.state === "running" &&
  Object.values(state.items).some(
    (item) =>
      item.key === by.helperId && item.body.kind === "work" && WORK_ALIVE.has(item.body.status),
  );
