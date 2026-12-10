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
  EffectId,
  ItemActor,
  ItemBody,
  ItemId,
  PersonAttachment,
  Principal,
  ProviderInteractionMode,
  ProviderOptionSelection,
  RequestAsk,
  RequestId,
  RotateSessionReason,
  RunEnd,
  RunEndSource,
  RunId,
  RunState,
  RunTrigger,
  RuntimeMode,
  SessionCapabilities,
  SessionCloseReason,
  SessionId,
  ThreadLease,
  LeaseReleaseTarget,
  ThreadTokenUsageSnapshot,
  TurnHandle,
  WakeId,
} from "@t3tools/contracts";
import { isCardAsk } from "@t3tools/contracts";

import type { AwaitedAnswer } from "./mateAsks.ts";

/** How many ended runs the state keeps. */
export const KEPT_ENDED_RUNS = 16;

/**
 * Bumped whenever the shape changes: a snapshot of another version is ignored and refolded. 19
 * keeps the messages it sent other Mates that no answer met yet (`awaits`), the answers heard
 * (`answered`) and its latest Mate message's item (`lastMateItem`); 20 keeps on each run the
 * instance its latest admission ask was for (`preparedFor`) and how many it made (`prepareAsks`).
 * 21 keeps the last context reading recorded at a turn end. 22 keeps the usage refusal and its credential.
 * 23 drops the history import's progress. 24 keeps closed items by run. 25 refolds notices with
 * their failure sources after the stored events have been brought to the current shape. 26 keeps
 * every task taken into it (`takenTasks`). 28 keeps every lease bound to it, each with the task
 * whose run acquired it (`leases`). 29 projects each run's task from its message or the run it
 * joins, so a continuation keeps its task after older runs leave state. 30 holds the queue while the
 * crew the conversation set up starts (`heldBy`). 31 keeps, on a queued crew report's card, the
 * run and the card it reports on (`card.runEnd.run`, `card.runEnd.ask`). 33 keeps a check notice's
 * failing GitHub checks (`about.checks`). 34 takes the lead's message to a crewmate as a crew
 * card (`message`). 35 knows the crew's card asking its lead to describe its run's Draft
 * (`card.kind` "describe"). 36 keeps on a run the person's messages queued before it that go in
 * its turn (`folded`). 37 keeps on a run the gate's refusals its driver could not tell the
 * agent (`refused`). 38 keeps, on a queued crew report's card, where each landing of a run that
 * did not finish stands (`card.runEnd.places`). 39 drops a session's launch task and a run's
 * admitted follow-up task: the agent names a Draft's task itself. 40 knows the crew's card asking
 * the Mate to open a Draft of a builder's own piece (`card.kind` "draft"). 41 keeps, on a queued
 * crew report's card, the crew whose run it reports (`card.runEnd.crew`). 42 keeps the task of
 * the conversation's chapter (`chapter`), so it outlives its brief's run. 43 keeps on a run the
 * language of the person's app it was sent with (`locale`). 44 names the change a person's message
 * is about by its number alone (`about`, no `repo`).
 */
export const STATE_VERSION = 44;

export interface RunRecord {
  readonly id: RunId;
  readonly ordinal: number;
  /** Sequence of its `RunQueued`. */
  readonly seq: number;
  /** Sequence of its own person message, else of its `RunQueued`: a person message after it is newer. */
  readonly sinceSeq: number;
  readonly trigger: RunTrigger;
  readonly joins: RunId | null;
  readonly taskId: string | null;
  readonly principal: Principal;
  readonly maintenance: boolean;
  readonly text: string;
  readonly state: RunState;
  readonly sessionId: SessionId | null;
  readonly providerTurnId: string | null;
  /** The turn the run lives in, once it is sending or started. */
  readonly turn: TurnHandle | null;
  readonly waitingOn: RequestId | null;
  readonly stopAsked: { readonly by: Principal; readonly at: number } | null;
  readonly end: RunEnd | null;
  readonly endSource: RunEndSource | null;
  readonly queuedAt: number;
  readonly admittedAt: number | null;
  readonly startedAt: number | null;
  readonly endedAt: number | null;
  readonly lastActivityAt: number | null;
  readonly unresponsiveSince: number | null;
  readonly nextItemOrdinal: number;
  readonly nextRequestOrdinal: number;
  readonly sessionOpenAttempts: number;
  /** Sends asked for this run: a run requeued before its send started sends again. */
  readonly sendAttempts: number;
  /** Its admission (`run.prepare`): none asked, asked, or settled — the send waits on it. */
  readonly prepare: "none" | "asked" | "done";
  /** The agent instance its latest admission ask was for: an admission holds for that one only. */
  readonly preparedFor: string | null;
  /** Admission asks made for this run: one more each time it is asked for another instance. */
  readonly prepareAsks: number;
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
  /**
   * The person's messages queued in a row before its own that go in its turn, oldest first: each
   * one's run ended folded into this one (`RunEnd` "folded").
   */
  readonly folded: ReadonlyArray<FoldedMessage>;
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

/** A person's message that goes in a later run's turn: its own run, its item, what the agent is told. */
export interface FoldedMessage {
  readonly runId: RunId;
  readonly itemId: ItemId;
  readonly text: string;
  readonly body: PersonBody;
}

/** What the agent is told in a run's turn: the messages folded into it, then its own, in order. */
export const toldOf = (run: Pick<RunRecord, "folded" | "text">): string =>
  run.folded.length === 0
    ? run.text
    : [...run.folded.map((message) => message.text), run.text]
        .filter((text) => text.trim() !== "")
        .join("\n\n");

/** The files a run's turn carries: the folded messages' first, then its own. */
export const attachmentsOf = (
  run: Pick<RunRecord, "folded" | "personBody">,
): ReadonlyArray<PersonAttachment> => [
  ...run.folded.flatMap((message) => message.body.attachments),
  ...(run.personBody?.attachments ?? []),
];

/** Where the agent's words stood: an answer up to its last words, or a thought before any answer. */
export type LastSaid =
  | { readonly kind: "answer"; readonly tail: string }
  | { readonly kind: "thinking" };

/** How much of an answer's end a continuation quotes back to the agent. */
export const LAST_SAID_TAIL = 200;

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
}

/** An item the driver closed, kept by its key so a signal delivered again changes nothing. */
export interface ClosedItem {
  readonly itemId: ItemId;
  /** `contentDigest` of its body as recorded. */
  readonly digest: string;
  /** Background work's end, as first recorded: a later word on it keeps that time. */
  readonly endedAt?: number;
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
  readonly id: RequestId;
  readonly runId: RunId;
  readonly key: string;
  readonly answerable: boolean;
  readonly principal: Principal;
  /** Answers given so far: one the provider failed to take is given again as a new effect. */
  readonly answers: number;
  /** What it asks; absent in a snapshot taken before it was kept. */
  readonly kind?: RequestAsk["kind"];
  /** A question its agent does not wait on (asked by message): it may close unanswered. */
  readonly dismissible?: boolean;
  /** Asked by a helper: it outlives its run while the session that asked lives. */
  readonly byHelper?: true;
  /**
   * A question its agent waits on: its questions as asked, so a session's end can ask them again
   * by message (`endRun`). Absent in a snapshot taken before it was kept.
   */
  readonly asked?: ReadonlyArray<unknown>;
  /** A question asked by message: what it asks, by question id, to word the answer's message. */
  readonly questions?: ReadonlyArray<{ readonly id: string; readonly question: string }>;
  /** A value asked of the person: its key and vault, to word the agent's line on the answer. */
  readonly vault?: Pick<VaultAsk, "key" | "scope">;
  /** A secret asked for stage or production: its key, vault and environment, to settle and word it. */
  readonly secret?: Pick<SecretAsk, "key" | "scope" | "environment">;
  /** An origin asked of the person: its address and HQ repository, to word the agent's line. */
  readonly origin?: Pick<OriginAsk, "url" | "repo">;
  /** A repository asked to be connected to GitHub: its name, to word the agent's line. */
  readonly mirror?: Pick<MirrorAsk, "repo">;
  /** Where zcp offered to start: the question id and the versions it will take as an answer. */
  readonly start?: Pick<Extract<RequestAsk, { kind: "start" }>["start"], "id" | "candidates">;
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
export type BoardAsk = Extract<RequestAsk, { readonly kind: "board" }>;

export interface ArmedWake {
  readonly id: WakeId;
  readonly kind: string;
  readonly dueAt: number;
  readonly cron: string | null;
  readonly principal: Principal;
  readonly joins: RunId | null;
  readonly text: string | null;
  /** Sequence of its `WakeArmed`: a person message after it is newer work. */
  readonly armedSeq: number;
}

export interface EffectInFlight {
  readonly id: EffectId;
  readonly kind: string;
  readonly runId: RunId | null;
  readonly leaseRelease?: LeaseReleaseTarget;
}

export interface SessionRecord {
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
  readonly nativeRef: string | null;
  readonly capabilities: SessionCapabilities;
  /** Closes asked of it: one an idle check kept is asked again later as a new effect. */
  readonly closeAttempts: number;
}

export interface ConversationState {
  readonly conversationId: ConversationId;
  readonly headSeq: number;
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
  /** Sequence of the latest person message (a sent or steered one). */
  readonly lastPersonSeq: number;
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
  /**
   * The task whose work the agent's session holds: the last task's run sent on it, kept through a
   * person's, none once a fresh session opens on a thread of its own. Another task's run starts
   * afresh (`dispatch`).
   */
  readonly sessionTask: string | null;
  /**
   * The tasks of the Board a person took for this Mate into this conversation (each brief's
   * `taskId`, in a conversation that is not the Mate's tasks one), in the order of their latest
   * Take, from the Take on: a brief still queued behind a turn is listed.
   */
  readonly takenTasks: ReadonlyArray<string>;
  /**
   * The Board task whose chapter the conversation stands in: the task of the latest run sent with
   * one, kept after that run leaves the state, until HQ stops the task or puts it back. None before
   * the first Take and in the Mate's tasks conversation.
   */
  readonly chapter: ChapterTask | null;
  /**
   * A usage limit holds the queue until then; `"unknown"` until a probe or a known reset ends it,
   * or the person writes again.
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
  /** Answered requests whose answer the provider has not taken yet, by the answer's effect. */
  readonly answering: Readonly<Record<string, OpenRequest>>;
  readonly wakes: Readonly<Record<string, ArmedWake>>;
  /**
   * The Mate's finished background work whose result its agent has not taken yet: an agent that
   * opens its own turns (Claude) hands each over in a turn of its own, one per turn.
   */
  readonly reportsDue: number;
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
  awaits: [],
  answered: [],
  lastMateItem: null,
  session: null,
  closing: null,
  rotatingFrom: null,
  rotation: null,
  brief: null,
  lastNativeRef: null,
  sessionTask: null,
  takenTasks: [],
  chapter: null,
  pausedUntil: null,
  heldBy: null,
  usageLimit: null,
  usageProbeMs: null,
  items: {},
  closedItems: {},
  askedKeys: {},
  requests: {},
  answering: {},
  wakes: {},
  reportsDue: 0,
  effects: {},
});

export const activeRun = (state: ConversationState): RunRecord | undefined =>
  state.activeRunId === null ? undefined : state.runs[state.activeRunId];

/** A Board task whose chapter a run's turn stands in, and its title where its brief says. */
export interface ChapterTask {
  readonly id: string;
  readonly title: string | null;
}

/**
 * A lease bound to the conversation, with the task whose run acquired it, if any.
 */
export interface BoundLease {
  readonly lease: ThreadLease;
  readonly taskId: string | null;
}

/** The identity zcp gave this holding. A pool can lease the same alias again. */
export const leaseHoldingId = (lease: Pick<ThreadLease, "alias" | "acquiredAt">): string | null =>
  lease.acquiredAt === undefined ? null : `${lease.alias}/${lease.acquiredAt}`;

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
