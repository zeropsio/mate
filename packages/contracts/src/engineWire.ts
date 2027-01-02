/**
 * The Mate engine's conversation wire: what a client subscribes to and calls to show and drive a
 * conversation that runs on the engine (capability `mateEngine.protocol`).
 *
 * - **Records arrive ready to draw.** A run carries its summary, an item its body cut to the wire's
 *   budget (the whole part read on demand), a request what it asks; a client renders, never derives.
 * - **Revision** = the Mate's start epoch + the conversation's gapless sequence (`seq`, every
 *   record's `rev`), inside one sequence space (`origin`, the engine's tables). A subscribe returns
 *   a window snapshot, or resumes from a cursor with only what changed since; then `synchronized`,
 *   then changes as they commit.
 * - **Streamed text is never a record.** It rides `live.*` frames keyed by item, and the item's
 *   boundary record replaces it (`live.settle`).
 * - **Every union tolerates unknown members**: an unknown frame, record kind or literal decodes to
 *   its `unknown` member, a damaged record is dropped alone, never the frame.
 * - **Versioned.** Every input names the protocol it speaks; a server that cannot serve it answers
 *   `unserved` (`protocol`: route the person to update; `not-on-engine`: this Mate's conversation
 *   is on the V1 wire), never a failure.
 * - **Calls are idempotent by the engine's command id**: a retry returns the stored receipt; a send
 *   is confirmed when the engine accepts it.
 *
 * @module engineWire
 */
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import {
  CommandId,
  ForwardCompatibleArray,
  forwardCompatibleLiterals,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import {
  CommandResult,
  ConversationAgent,
  ConversationId,
  ConversationRow,
  ConversationStands,
  ConversationRunStatus,
  DrewHow,
  Item,
  ItemId,
  Millis,
  PersonLocale,
  Request,
  RequestId,
  Run,
  RunId,
  RunTurnState,
  forwardCompatibleUnion,
} from "./engine.ts";
import { ProviderOptionSelection } from "./model.ts";
import {
  ChatFileAttachment,
  ChatImageAttachment,
  ProviderApprovalDecision,
  ProviderInteractionMode,
  ProviderUserInputAnswers,
  RuntimeMode,
  UserInputAttachments,
} from "./orchestration.ts";
import { TakenTask } from "./mateTask.ts";
import { MessageAbout } from "./messageAbout.ts";
import { ThreadTokenUsageSnapshot } from "./providerRuntime.ts";

/** The protocols this build serves; a client speaks the highest it shares with the server. */
export const MATE_ENGINE_PROTOCOLS: ReadonlyArray<number> = [1];

/**
 * The encoder measures budgets in UTF-8 bytes unless stated otherwise.
 * It sends requests whole because a person approves the original by id and cannot fetch omitted text.
 * It splits changes between records and drops older groups from snapshots to save space.
 */
export const ENGINE_WIRE_BUDGETS = {
  /** An item's body besides its text. */
  itemBytes: 4 * 1024,
  /** A person's or the agent's words inline; the rest is read on demand. */
  itemTextBytes: 16 * 1024,
  runBytes: 8 * 1024,
  snapshotBytes: 256 * 1024,
  changesBytes: 256 * 1024,
  /** Run groups (a run and the wakes that join it) a snapshot opens with. */
  windowGroups: 10,
  earlierGroupsMax: 20,
  earlierBytes: 256 * 1024,
  /** The live run's newest items a window carries. */
  liveTailItems: 40,
  runPageItems: 200,
  runPageBytes: 512 * 1024,
  /**
   * A call's result whole in a run's page read for its closed card (`engine.readRun` with
   * `only: "outcome"`) up to this, a longer one cut as anywhere; the client reads the rest
   * (`engine.readDetail`).
   */
  outcomeResultBytes: 96 * 1024,
  /**
   * The closed cards (`RunSummary.cards`) of a snapshot or a page of earlier runs, newest run
   * first, within this budget and what its own budget leaves; each of their results' facts within `factsWordsBytes`
   * a text and `factsLines` the lines of a list.
   */
  cardsBytes: 64 * 1024,
  factsWordsBytes: 1024,
  factsLines: 40,
  detailBytes: 256 * 1024,
  liveFrameBytes: 4 * 1024,
  /** Records a resume may carry; past it the subscriber is reset to a fresh snapshot. */
  resumeRecords: 2_000,
} as const;

// ── records ─────────────────────────────────────────────────────────────────────────────────

/** What a run holds, counted by the server: a closed card draws from it alone. */
export const RunSummary = Schema.Struct({
  /** Items under the run: the card is whole once this many are held. */
  items: Schema.Int,
  /** Calls by step (`command`, `edit`, `web`, `look`, `helper`, `tool`, …). */
  calls: Schema.Record(Schema.String, Schema.Int),
  /**
   * The generic and MCP calls (`tool`, `mcp`) by the tool's name: a card counts some by what they
   * did ("Zerops guides read"), some not at all (a deploy is a row of its result).
   */
  tools: Schema.optionalKey(Schema.Record(Schema.String, Schema.Int)),
  /** The files its edits changed, each once, and one for each edit naming none. */
  edited: Schema.optionalKey(Schema.Int),
  /**
   * Its looks in the browser at the Mate's own designs, among its `zerops_browser` calls: how many
   * calls, and how many screens they showed (a whole design's sheet counts as one). Absent: none.
   */
  designLooks: Schema.optionalKey(Schema.Struct({ calls: Schema.Int, screens: Schema.Int })),
  /**
   * The files of the Mate's designs its own agent changed while the run worked (`RunDrew`), each
   * once in the order first seen: what its reply shows of its designs. `how`: what became of it from
   * before the run's first change of it to after its last, so a file the run made and took away
   * again is not here; absent: a run from before the Mate told it. What its helpers draw after it
   * ended is here too, until a later run's reply tells of them and shows it: then it is that run's.
   * Absent: none, or a Mate before.
   */
  drew: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        design: Schema.String,
        file: Schema.String,
        how: Schema.optionalKey(forwardCompatibleLiterals(DrewHow.literals)),
      }),
    ),
  ),
  /** The agent's last whole words in the run: its answer. */
  answerItemId: Schema.NullOr(ItemId),
  lastItemSeq: Schema.NullOr(Schema.Int),
  /**
   * What its closed card draws from, in a snapshot and in a page of earlier runs, kept
   * by the Mate once it was read after the run ended: the items `engine.readRun` reads with
   * `only: "outcome"`, each call's result as its facts (`cut.part: "facts"`: its document with
   * each long text and list shortened, `factsWordsBytes`, `factsLines`; the whole is read as
   * its card opens). `more`: the rest did not fit `cardsBytes`; it is read
   * (`engine.readRun` with `facts`) from the last of these. Absent: none read, or a Mate before.
   */
  cards: Schema.optionalKey(
    Schema.Struct({ items: ForwardCompatibleArray(Item), more: Schema.Boolean }),
  ),
});
export type RunSummary = typeof RunSummary.Type;

/** A run as the wire carries it. */
export const RunRecord = Schema.Struct({
  ...Run.fields,
  summary: RunSummary,
  turnState: Schema.optionalKey(RunTurnState),
});
export type RunRecord = typeof RunRecord.Type;

/** A mode a newer build may add: any this build does not know decodes as `unknown`. */
const TolerantRuntimeMode = forwardCompatibleLiterals(RuntimeMode.literals);
const TolerantInteractionMode = forwardCompatibleLiterals(ProviderInteractionMode.literals);

/**
 * What a message not yet with its agent waits for: `work` the current work, `messages` those sent
 * before it (`ahead`, also ones older than the window), `limit` the agent's usage limit (`until` its
 * reset, where known), `crew` its crew's setup, `restore` the conversation's archive, `agent` the
 * agent's session on its way, `restart` a restart cut its send and it goes again. A message whose
 * preparation nothing explains has no entry.
 */
export const MessageWait = Schema.Struct({
  runId: RunId,
  on: forwardCompatibleLiterals([
    "work",
    "messages",
    "limit",
    "crew",
    "restore",
    "agent",
    "restart",
  ]),
  until: Schema.NullOr(Millis),
  ahead: Schema.optionalKey(Schema.Int),
});
export type MessageWait = typeof MessageWait.Type;

/** The conversation's own facts: its agent, its session, what holds its queue. */
export const ConversationHeader = Schema.Struct({
  stands: Schema.optionalKey(ConversationStands),
  conversationId: ConversationId,
  agent: Schema.NullOr(ConversationAgent),
  archived: Schema.Boolean,
  /** Current run verdict and identities, from the same server projection as the menu row. */
  runStatus: Schema.optionalKey(ConversationRunStatus),
  activeRunId: Schema.optionalKey(Schema.NullOr(RunId)),
  latestRunId: Schema.optionalKey(Schema.NullOr(RunId)),
  model: Schema.NullOr(Schema.String),
  /** The session open now; `steer` says whether a message may go into a running turn. */
  session: Schema.NullOr(
    Schema.Struct({
      driver: Schema.String,
      model: Schema.NullOr(Schema.String),
      steer: Schema.Boolean,
      /** The steer carries pictures and files too. Absent (an older engine): words only. */
      steerAttachments: Schema.optionalKey(Schema.Boolean),
      /** Its driver reports when the agent takes a message sent into a turn. Absent: nothing says. */
      steerTaken: Schema.optionalKey(Schema.Boolean),
    }),
  ),
  /** What each waiting message waits for; the latest header's list replaces it. Absent: unsaid. */
  waits: Schema.optionalKey(ForwardCompatibleArray(MessageWait)),
  /** A usage limit holds the queue until then (`unknown`: until a probe or the person). */
  pausedUntil: Schema.NullOr(Schema.Union([Millis, Schema.Literal("unknown")])),
  /** Messages waiting their turn. */
  queued: Schema.Int,
  /** How freely the agent works, once a person set it; absent: the workspace's mode. */
  runtimeMode: Schema.optionalKey(TolerantRuntimeMode),
  /** The interaction mode of the person's latest message; absent: default. */
  interactionMode: Schema.optionalKey(TolerantInteractionMode),
});
export type ConversationHeader = typeof ConversationHeader.Type;

/** Where a subscriber stands: its sequence space, the epoch it was served in, its sequence. */
export const EngineCursor = Schema.Struct({
  epoch: Schema.Int,
  origin: Schema.String,
  seq: Schema.Int,
});
export type EngineCursor = typeof EngineCursor.Type;

const RunRecords = ForwardCompatibleArray(RunRecord);
const ItemRecords = ForwardCompatibleArray(Item);
const RequestRecords = ForwardCompatibleArray(Request);

/** The window a snapshot or a page covers: whether older run groups exist before it. */
export const EngineWindow = Schema.Struct({
  /** The oldest run ordinal held; none when the conversation has no run. */
  oldestOrdinal: Schema.NullOr(Schema.Int),
  earlier: Schema.Boolean,
});
export type EngineWindow = typeof EngineWindow.Type;

// ── frames ──────────────────────────────────────────────────────────────────────────────────

const Unserved = Schema.Struct({
  type: Schema.Literal("unserved"),
  /** `protocol`: update the app (or the Mate); `not-on-engine`: the V1 wire owns it. */
  reason: forwardCompatibleLiterals(["protocol", "not-on-engine"]),
  protocols: Schema.Array(Schema.Int),
  message: Schema.String,
});
export type EngineUnserved = typeof Unserved.Type;

const unknownFrame = Schema.Struct({ type: Schema.Literal("unknown"), was: Schema.String });
const toUnknownFrame = (_raw: Record<string, unknown>, was: string) => ({
  type: "unknown" as const,
  was,
});

const FRAME_TYPES = [
  "snapshot",
  "changes",
  "synchronized",
  "reset",
  "live.open",
  "live.append",
  "live.settle",
  "progress",
  "context",
  "context.cleared",
  "unserved",
  "unknown",
] as const;

/** One frame of a conversation's subscription. */
export const EngineConversationFrame = forwardCompatibleUnion({
  key: "type",
  known: FRAME_TYPES,
  members: [
    /** The window: the newest run groups, the live run's tail, every open request. */
    Schema.Struct({
      type: Schema.Literal("snapshot"),
      protocol: Schema.Int,
      epoch: Schema.Int,
      origin: Schema.String,
      head: Schema.Int,
      header: ConversationHeader,
      runs: RunRecords,
      items: ItemRecords,
      requests: RequestRecords,
      window: EngineWindow,
    }),
    /**
     * Every record that changed in `(from, to]`, whole, upserted by id. A split frame's parts
     * share `from`; all but the last say `to = from`, so a cursor moves only with the last.
     */
    Schema.Struct({
      type: Schema.Literal("changes"),
      epoch: Schema.Int,
      from: Schema.Int,
      to: Schema.Int,
      header: Schema.optionalKey(ConversationHeader),
      runs: RunRecords,
      items: ItemRecords,
      requests: RequestRecords,
    }),
    /** What the subscriber holds is the record at `head`: from here on, live. */
    Schema.Struct({ type: Schema.Literal("synchronized"), epoch: Schema.Int, head: Schema.Int }),
    /**
     * The cursor cannot resume: forget what is held of this conversation, the next frame is a
     * snapshot. `origin`: another sequence space; `epoch`: an epoch from ahead of the server's (a
     * restored state); `ahead`: a sequence past the head; `gap`: more changed than a resume carries.
     */
    Schema.Struct({
      type: Schema.Literal("reset"),
      reason: forwardCompatibleLiterals(["origin", "epoch", "ahead", "gap"]),
    }),
    /** An item's streamed text so far, replacing what the subscriber held of that stream. */
    Schema.Struct({
      type: Schema.Literal("live.open"),
      itemId: ItemId,
      stream: Schema.String,
      text: Schema.String,
    }),
    /** More streamed text, placed at `offset` (in UTF-16 code units) of the stream's text. */
    Schema.Struct({
      type: Schema.Literal("live.append"),
      itemId: ItemId,
      stream: Schema.String,
      offset: Schema.Int,
      text: Schema.String,
    }),
    /** The item's record is whole: drop its streamed text, draw the record. */
    Schema.Struct({ type: Schema.Literal("live.settle"), itemId: ItemId }),
    /** A running call's progress (`null`: none to show any more). */
    Schema.Struct({ type: Schema.Literal("progress"), itemId: ItemId, value: Schema.Unknown }),
    /** How full the agent's context is. */
    Schema.Struct({ type: Schema.Literal("context"), usage: ThreadTokenUsageSnapshot }),
    /**
     * The conversation holds no context reading (another agent took it over on a new thread):
     * drop the one held. A client before it decodes it as `unknown` and keeps its reading.
     */
    Schema.Struct({ type: Schema.Literal("context.cleared") }),
    Unserved,
  ],
  fallback: unknownFrame,
  toFallback: toUnknownFrame,
});
export type EngineConversationFrame = typeof EngineConversationFrame.Type;

/** One frame of a Mate's conversation rows (the menu). */
export const EngineRowsFrame = forwardCompatibleUnion({
  key: "type",
  known: ["snapshot", "row", "synchronized", "unserved", "unknown"],
  members: [
    Schema.Struct({
      type: Schema.Literal("snapshot"),
      protocol: Schema.Int,
      epoch: Schema.Int,
      rows: ForwardCompatibleArray(ConversationRow),
    }),
    Schema.Struct({ type: Schema.Literal("row"), row: ConversationRow }),
    Schema.Struct({ type: Schema.Literal("synchronized"), epoch: Schema.Int }),
    Unserved,
  ],
  fallback: unknownFrame,
  toFallback: toUnknownFrame,
});
export type EngineRowsFrame = typeof EngineRowsFrame.Type;

// ── inputs ──────────────────────────────────────────────────────────────────────────────────

const protocol = { protocol: Schema.Int };

export const EngineSubscribeInput = Schema.Struct({
  ...protocol,
  conversationId: ConversationId,
  /** Resume from here; absent: a fresh snapshot. */
  after: Schema.optionalKey(EngineCursor),
  /** Run groups the window opens with (default and cap: the budget's). */
  groups: Schema.optionalKey(Schema.Int),
});
export type EngineSubscribeInput = typeof EngineSubscribeInput.Type;

export const EngineSubscribeRowsInput = Schema.Struct({ ...protocol });
export type EngineSubscribeRowsInput = typeof EngineSubscribeRowsInput.Type;

/** Older run groups, whole: their runs, the person's messages, answers and requests. */
export const EngineReadEarlierInput = Schema.Struct({
  ...protocol,
  conversationId: ConversationId,
  beforeOrdinal: Schema.Int,
  groups: Schema.optionalKey(Schema.Int),
});
export type EngineReadEarlierInput = typeof EngineReadEarlierInput.Type;

/**
 * A run's items, the newest page first (`beforeSeq` pages back); with `afterSeq`, the oldest page
 * after it (`more`: later ones exist). `only: "outcome"` reads just the items a closed card draws
 * its result from: calls with a result or a picture looked at, and background work with the calls
 * that started it. With `tools`, a call's result counts only for the tools it names — those whose
 * results the client draws a closed card from; a name ending in `*` names every tool it begins —
 * and for every tool a call failed with in the runs its card draws with it: its failure, and the
 * calls that may have recovered from it. A server before `tools` ignores it and reads every
 * result, drawn the same. Such a page carries its results whole up to `outcomeResultBytes`, as
 * far as the page's budget carries; a server before that
 * cuts each at an item's budget, and the client reads it (`engine.readDetail`).
 */
export const EngineReadRunInput = Schema.Struct({
  ...protocol,
  conversationId: ConversationId,
  runId: RunId,
  beforeSeq: Schema.optionalKey(Schema.Int),
  afterSeq: Schema.optionalKey(Schema.Int),
  only: Schema.optionalKey(Schema.Literal("outcome")),
  tools: Schema.optionalKey(Schema.Array(Schema.String)),
  /** With `only`: each call's result as its facts, as a snapshot's `RunSummary.cards` carry it. */
  facts: Schema.optionalKey(Schema.Boolean),
  limit: Schema.optionalKey(Schema.Int),
});
export type EngineReadRunInput = typeof EngineReadRunInput.Type;

/**
 * An item's whole part: `text` (a cut message), `detail` (a thought's whole), `result` (a call's
 * result the wire cut). A range reads bytes from `from`; `tail` the last budget's worth.
 */
export const EngineReadDetailInput = Schema.Struct({
  ...protocol,
  conversationId: ConversationId,
  itemId: ItemId,
  part: Schema.String,
  range: Schema.optionalKey(
    Schema.Union([
      Schema.Struct({ from: Schema.Int, bytes: Schema.optionalKey(Schema.Int) }),
      Schema.Literal("tail"),
    ]),
  ),
});
export type EngineReadDetailInput = typeof EngineReadDetailInput.Type;

/**
 * The height a client laid a published page out at, at its frame's width: kept on the page so a
 * later view paints at it. The page's own claim, so the engine clamps it.
 */
export const EngineRecordPageHeightInput = Schema.Struct({
  ...protocol,
  conversationId: ConversationId,
  itemId: ItemId,
  width: Schema.Int,
  height: Schema.Int,
});
export type EngineRecordPageHeightInput = typeof EngineRecordPageHeightInput.Type;

/** Kept, or no page by that item in that conversation. */
export const EngineRecordPageHeightResult = Schema.Union([
  Schema.TaggedStruct("Recorded", {}),
  Schema.TaggedStruct("Missing", {}),
  Schema.TaggedStruct("Unserved", { unserved: Unserved }),
]);
export type EngineRecordPageHeightResult = typeof EngineRecordPageHeightResult.Type;

const call = { ...protocol, conversationId: ConversationId, commandId: CommandId };
export const EngineReceiptInput = Schema.Struct(call);
export type EngineReceiptInput = typeof EngineReceiptInput.Type;

export const EngineSettleInput = Schema.Struct({
  ...call,
  messageKey: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/))),
});
export type EngineSettleInput = typeof EngineSettleInput.Type;

/**
 * What the agent hears with a person's message that the person did not type — the changes merged
 * since it last spoke, the vault keys added or removed (names, never a value) — one fact a line.
 * The engine places it in front of the words for the agent alone: the person's message in the
 * record stays what they typed. Bounded on purpose: a handful of short lines, never a feed.
 */
export const ENGINE_SEND_CONTEXT_LIMITS = { lines: 5, lineChars: 240 } as const;
export const EngineSendContext = Schema.Array(
  TrimmedNonEmptyString.check(Schema.isMaxLength(ENGINE_SEND_CONTEXT_LIMITS.lineChars)),
).check(Schema.isMaxLength(ENGINE_SEND_CONTEXT_LIMITS.lines));
export type EngineSendContext = typeof EngineSendContext.Type;

const fitsContext = Schema.decodeUnknownOption(EngineSendContext);
const FittedContext = Schema.NullOr(EngineSendContext);

/**
 * A send's context as it arrives: one that does not fit the bound decodes as `null`, so the engine
 * delivers the person's words without it and says so in its log. Context never fails a send.
 */
export const EngineSendContextField = Schema.Unknown.pipe(
  Schema.decodeTo(
    FittedContext,
    SchemaTransformation.transform<typeof FittedContext.Encoded, unknown>({
      decode: (raw) => {
        const fitted = fitsContext(raw);
        return fitted._tag === "Some" ? fitted.value : null;
      },
      encode: (value) => value,
    }),
  ),
);

/** An agent and model a person picks, as `EngineAssignAgentInput` names them. */
const agentAsked = Schema.Struct({
  instanceId: Schema.String,
  model: Schema.String,
  options: Schema.optionalKey(Schema.Array(ProviderOptionSelection)),
});

/** What a person's message carries of their settings (`EngineSendInput.settings`). */
const turnSettings = Schema.Struct({
  on: Schema.optionalKey(agentAsked),
  runtimeMode: Schema.optionalKey(TolerantRuntimeMode),
});

/**
 * Pictures travel by reference and files by upload id. The agent hears `context` with the message.
 * With `plan`, the person asks the agent for a plan.
 */
export const EngineSendInput = Schema.Struct({
  ...call,
  /** With sendInto, auto lets the actor steer. Queue asks for a separate turn. */
  into: Schema.optionalKey(Schema.Literals(["auto", "queue"])),
  text: Schema.String,
  context: Schema.optionalKey(EngineSendContextField),
  attachments: Schema.optionalKey(
    Schema.Array(Schema.Union([ChatImageAttachment, ChatFileAttachment])),
  ),
  interactionMode: Schema.optionalKey(TolerantInteractionMode),
  /** A press on a page sent it for the person: never the conversation's subject. */
  fromPanel: Schema.optionalKey(Schema.Literal(true)),
  /** Sent to be put on the Board: its Mate proposes it as a task. Its bubble says so. */
  forBoard: Schema.optionalKey(Schema.Literal(true)),
  /** Sent on a voice call with the Mate, for the person: its bubble says so. */
  fromCall: Schema.optionalKey(Schema.Literal(true)),
  /** The Draft the person aimed it at (`MessageAbout`): its turn names it from its start. */
  about: Schema.optionalKey(MessageAbout),
  /**
   * The run that broke off which the person's press goes on with (Try again, Continue after a
   * restart): the message's run joins it, so it works on what that run worked on. Refused
   * (`run-continued`, `nothing-to-continue`) where a run already went on with it, it did not break
   * off, or newer work came after it: the press is never sent as a message of its own.
   */
  continues: Schema.optionalKey(RunId),
  /** The language of the person's app (`PersonLocale`): the agent hears it with the message. */
  locale: Schema.optionalKey(PersonLocale),
  /**
   * A task of the Board the person took for this Mate (HQ's `take` answered first): the message is
   * its brief, drawn as the task's card, into a new conversation or one under way, whose task in
   * hand it is from then on — a change the conversation opens is linked to it.
   */
  taken: Schema.optionalKey(TakenTask),
  /** The Mate applies the person's agent, model and mode in the same step as the message. */
  settings: Schema.optionalKey(turnSettings),
});
export type EngineSendInput = typeof EngineSendInput.Type;

/**
 * Try the work a usage limit holds now: the held message first, else the limited run's resume. A
 * provider that still refuses ends the try as a usage limit again.
 */
/** `on`: the work goes on on this agent and model, picked as an assignAgent would in the same step. */
export const EngineContinueInput = Schema.Struct({ ...call, on: Schema.optionalKey(agentAsked) });
export type EngineContinueInput = typeof EngineContinueInput.Type;

/**
 * Stop the run on (or the named one). `withdraw`: the person takes back their message still
 * waiting in the named run; refused once an agent has it, never a Stop of the agent's work.
 * `expectTurnId`: the turn the person saw when they pressed a conversation's Stop (its first
 * run; with `waiting`, the run itself); refused as `run-ended` once a turn begun after it ended is the one at work or the last to run,
 * never a Stop of a turn they did not see (a Stop delayed on the link while another device began
 * the next one). The engine reads the turn's runs by what they join.
 * `waiting`: the runs of the person's words the control drew waiting, and gives back: taken back
 * with the Stop also when no turn is at work, where no other words are.
 */
export const EngineStopInput = Schema.Struct({
  ...call,
  runId: Schema.optionalKey(RunId),
  expectTurnId: Schema.optionalKey(RunId),
  waiting: Schema.optionalKey(Schema.Array(RunId)),
  withdraw: Schema.optionalKey(Schema.Literal(true)),
  /**
   * With `withdraw`: the person takes back their message that no agent had in the named run: one
   * a Stop left unread (`delivery.unread`), or one whose words came back (`back`). An engine before this field reads it as a Withdraw of that ended run,
   * and refuses it.
   */
  itemId: Schema.optionalKey(ItemId),
  /**
   * Stop this one piece of work (a `work` item that says `stoppable`) and what it started; its run
   * goes on. Sent only for an item that says so: an engine before this field never does, and would
   * read the call as a Stop of the conversation.
   */
  work: Schema.optionalKey(ItemId),
});
export type EngineStopInput = typeof EngineStopInput.Type;

/** The person's answer to a request, as its kind takes it. */
export const EngineAnswer = forwardCompatibleUnion({
  key: "kind",
  known: ["approval", "input", "secret", "origin", "mirror", "github-send", "board", "unknown"],
  members: [
    Schema.Struct({ kind: Schema.Literal("approval"), decision: ProviderApprovalDecision }),
    Schema.Struct({
      kind: Schema.Literal("input"),
      answers: ProviderUserInputAnswers,
      /** The pictures attached to each question's answer, by reference (V1's shape). */
      attachmentsByQuestionId: Schema.optionalKey(UserInputAttachments),
    }),
    /**
     * A value asked of the person (a `vault` request): how it ended, never the value — the
     * person's client wrote that to the vault itself. Nothing else it carries decodes.
     */
    Schema.Struct({
      kind: Schema.Literal("secret"),
      outcome: Schema.Literals(["saved", "declined"]),
      /** Declined for good: the person wrote it empty, and the code is to work without it. */
      empty: Schema.optionalKey(Schema.Literal(true)),
      /**
       * A `secret` request (stage or production): the project the value was written to, which
       * must be the one asked for — an answer without it, or naming another, settles nothing.
       */
      projectId: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(64))),
      /** Saved, and the services the save restarted so they run it (at most 32). */
      restarted: Schema.optionalKey(
        Schema.Array(Schema.String.check(Schema.isMaxLength(64))).check(Schema.isMaxLength(32)),
      ),
      /** Saved, but a service did not restart: which, and Zerops' words. */
      notRestarted: Schema.optionalKey(
        Schema.Struct({
          hostname: Schema.String.check(Schema.isMaxLength(64)),
          reason: Schema.String.check(Schema.isMaxLength(280)),
        }),
      ),
    }),
    /**
     * An origin asked of the person (an `origin` request): where they keep the code, never a
     * token — `connected`, on GitHub, mounted in HQ by the person's client itself; `declined`, in
     * Mate, GitHub only followed. Nothing else it carries decodes.
     */
    Schema.Struct({
      kind: Schema.Literal("origin"),
      outcome: Schema.Literals(["connected", "declined"]),
    }),
    /**
     * A repository asked to be connected to GitHub (a `mirror` request): `connected`, with the
     * GitHub address HQ shows as its remote — the person's client set it itself; `declined`, not
     * now. Never a token.
     */
    Schema.Struct({
      kind: Schema.Literal("mirror"),
      outcome: Schema.Literals(["connected", "declined"]),
      url: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(512))),
    }),
    /**
     * A change asked to be sent to GitHub once (a `github-send` request): `sent`, with the address
     * of the pull request HQ's send opened or kept and the change's commit it sent; `declined`,
     * not now. Never a token.
     */
    Schema.Struct({
      kind: Schema.Literal("github-send"),
      outcome: Schema.Literals(["sent", "declined"]),
      url: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(512))),
      head: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(64))),
    }),
    /**
     * Work proposed for the Board (a `board` request): `put`, with HQ's id of the task the person's
     * client put on the Board as them; `declined`, not put. A plan (a `board-plan` request) is
     * answered the same way, put with its tasks' ids. Never a brief.
     */
    Schema.Struct({
      kind: Schema.Literal("board"),
      outcome: Schema.Literals(["put", "declined"]),
      taskId: Schema.optionalKey(TrimmedNonEmptyString.check(Schema.isMaxLength(128))),
      /** A `board-plan` request, put: HQ's ids of its tasks, in the plan's order (at most 20). */
      taskIds: Schema.optionalKey(
        Schema.Array(TrimmedNonEmptyString.check(Schema.isMaxLength(128))).check(
          Schema.isMaxLength(20),
        ),
      ),
    }),
  ],
  fallback: Schema.Struct({ kind: Schema.Literal("unknown"), type: Schema.String }),
  toFallback: (_raw, type) => ({ kind: "unknown" as const, type }),
});
export type EngineAnswer = typeof EngineAnswer.Type;

export const EngineAnswerInput = Schema.Struct({
  ...call,
  requestId: RequestId,
  answer: EngineAnswer,
  /** What the record shows of the answer: never a secret's value. */
  summary: Schema.String,
  /** Said on a voice call with the Mate: the agent hears it with what that means. */
  fromCall: Schema.optionalKey(Schema.Literal(true)),
});
export type EngineAnswerInput = typeof EngineAnswerInput.Type;

/**
 * Close a request unanswered: only one its agent does not wait on (`dismissible`), which ends
 * `dismissed`. The agent is not told, as with V1's dismissal.
 */
export const EngineDismissInput = Schema.Struct({ ...call, requestId: RequestId });
export type EngineDismissInput = typeof EngineDismissInput.Type;

/** A message into the running turn: only while the session says it can steer. */
export const EngineSteerInput = Schema.Struct({
  ...call,
  runId: RunId,
  text: Schema.String,
  context: Schema.optionalKey(EngineSendContextField),
  /** Only while the session's steer takes them (`steerAttachments`). */
  attachments: Schema.optionalKey(
    Schema.Array(Schema.Union([ChatImageAttachment, ChatFileAttachment])),
  ),
  /** As `EngineSendInput`'s: the run it steers into works on it until it ends. */
  about: Schema.optionalKey(MessageAbout),
  /** As `EngineSendInput`'s: a press on a page sent it for the person; the item keeps it. */
  fromPanel: Schema.optionalKey(Schema.Literal(true)),
  /** As `EngineSendInput`'s: sent to be put on the Board (`/board`); the item keeps it. */
  forBoard: Schema.optionalKey(Schema.Literal(true)),
  /** Sent on a voice call with the Mate, for the person: its bubble says so. */
  fromCall: Schema.optionalKey(Schema.Literal(true)),
  /** As `EngineSendInput`'s: set in the steer's own step. */
  settings: Schema.optionalKey(turnSettings),
});
export type EngineSteerInput = typeof EngineSteerInput.Type;

/**
 * The conversation's next model and its options (effort, fast mode, thinking), on the agent it
 * already runs. An option its session takes per turn goes with the next message; any other change
 * opens a new session that resumes this one, between runs.
 */
export const EngineSwitchModelInput = Schema.Struct({
  ...call,
  model: Schema.String,
  /** Absent: the options the conversation has. */
  options: Schema.optionalKey(Schema.Array(ProviderOptionSelection)),
});
export type EngineSwitchModelInput = typeof EngineSwitchModelInput.Type;

/** Archive a conversation or restore it, preserving its history. */
export const EngineSetArchivedInput = Schema.Struct({ ...call, archived: Schema.Boolean });
export type EngineSetArchivedInput = typeof EngineSetArchivedInput.Type;

/**
 * The person began writing: the conversation's agent starts its session now, so a message sent
 * after a pause waits for none. Told and forgotten: nothing in the conversation shows it.
 */
export const EnginePrepareSessionInput = Schema.Struct(call);
export type EnginePrepareSessionInput = typeof EnginePrepareSessionInput.Type;

/** How freely the agent works: from the next run on, in a session that resumes this one. */
export const EngineSetRuntimeModeInput = Schema.Struct({ ...call, runtimeMode: RuntimeMode });
export type EngineSetRuntimeModeInput = typeof EngineSetRuntimeModeInput.Type;

/**
 * The conversation's agent: another provider instance. Taken while the conversation has not
 * started; after that only an instance of its driver whose sessions resume the old one's.
 */
export const EngineAssignAgentInput = Schema.Struct({
  ...call,
  instanceId: Schema.String,
  model: Schema.String,
  options: Schema.optionalKey(Schema.Array(ProviderOptionSelection)),
});
export type EngineAssignAgentInput = typeof EngineAssignAgentInput.Type;

// ── results ─────────────────────────────────────────────────────────────────────────────────

/** A call's answer: the engine's receipt (accepted or refused by its rules), or unserved. */
export const EngineCallResult = Schema.Union([
  CommandResult,
  Schema.TaggedStruct("Unserved", { unserved: Unserved }),
]);
export type EngineCallResult = typeof EngineCallResult.Type;

/** A receipt looked up by command id: none when the engine never took that command. */
export const EngineReceiptResult = Schema.Union([
  Schema.TaggedStruct("Found", { result: CommandResult }),
  Schema.TaggedStruct("None", {}),
  Schema.TaggedStruct("Unserved", { unserved: Unserved }),
]);
export type EngineReceiptResult = typeof EngineReceiptResult.Type;

export const EngineSettleResult = Schema.Union([
  Schema.TaggedStruct("Settled", {
    became: Schema.Literal("done"),
    result: CommandResult.members[0],
  }),
  Schema.TaggedStruct("Settled", {
    became: Schema.Literal("refused"),
    result: CommandResult.members[1],
  }),
  Schema.TaggedStruct("Settled", { became: Schema.Literal("never_arrived"), result: Schema.Null }),
  Schema.TaggedStruct("Unserved", { unserved: Unserved }),
]);
export type EngineSettleResult = typeof EngineSettleResult.Type;

/** A page of records: older groups, or a run's items. */
export const EnginePage = Schema.Union([
  Schema.TaggedStruct("Page", {
    runs: RunRecords,
    items: ItemRecords,
    requests: RequestRecords,
    window: EngineWindow,
    /** For a run's page: older items exist before it. */
    more: Schema.Boolean,
  }),
  Schema.TaggedStruct("Unserved", { unserved: Unserved }),
]);
export type EnginePage = typeof EnginePage.Type;

export const EngineDetail = Schema.Union([
  Schema.TaggedStruct("Detail", {
    text: Schema.String,
    from: Schema.Int,
    to: Schema.Int,
    total: Schema.Int,
  }),
  Schema.TaggedStruct("Missing", {}),
  Schema.TaggedStruct("Unserved", { unserved: Unserved }),
]);
export type EngineDetail = typeof EngineDetail.Type;

/** The engine could not do what was asked now (its record unreadable): try again. */
export class EngineWireError extends Schema.TaggedError<EngineWireError>()("EngineWireError", {
  message: Schema.String,
}) {}
