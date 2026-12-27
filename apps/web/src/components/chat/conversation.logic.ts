/**
 * The conversation as the person reads it — the structure the timeline draws,
 * derived purely from the thread's entries.
 *
 * A turn is the person's messages, one work line after each of them, the
 * answer and the outcome. The person's messages never move or merge: every
 * message the person sent into a turn starts a new *stretch* of work, and each
 * stretch keeps one line. Only the last stretch of the running turn is live;
 * everything above the person's last message is frozen (the no-shift contract:
 * the timeline only grows at the bottom, rows keep their height, nothing seen
 * is merged away).
 *
 * Pure: no React, no clock except the `nowMs` a caller passes.
 */
import { designsDrawnIn, touchesDesigns } from "../zerops/designs/app/drawnFiles.logic";
import {
  bareStatus,
  type BareServiceWord,
  type ServiceStatus as PlatformServiceStatus,
} from "@t3tools/client-runtime/zerops/platformStatus";
import { oneOrMany } from "@t3tools/shared/listWords";
import { type VaultAsk, vaultAskOf } from "../zerops/vault/vaultRequest.logic";
import {
  projectLimitHistory,
  type HistoricalLimit,
  type EngineRunCard,
} from "@t3tools/client-runtime/data";
import {
  isEngineItemId,
  isRefusedAttempt,
  TurnId,
  type CrewCard as ContractCrewCard,
  type RunRecord,
} from "@t3tools/contracts";
import {
  browserCheckCaption,
  browserCheckUrl,
  DEPLOY_CANCELLED,
  devServerAction,
  envChangeWords,
  handedChangeOfCall,
  isGitPushOnly,
  isReadOperationKind,
  madeLater,
  servicesNamed,
  standupStepRole,
  type LeftDraft,
  type ZeropsOperation,
  type ZeropsOperationPullRequest,
  type ZeropsStandupStop,
} from "@t3tools/client-runtime/zerops/model";

import {
  checksPublishedPage,
  publishedPageFile,
} from "@t3tools/client-runtime/zerops/publishedPage";
import { stagesStoodIn, stoodDeploy } from "@t3tools/client-runtime/zerops/bootstrapStood";
import { placeWork } from "@t3tools/client-runtime/zerops/work/workPlacement";
import { turnSubject, type TurnDraft } from "@t3tools/client-runtime/zerops/work/turnSubject";
import {
  isActivityWork,
  workLogEntryIsToolLike,
  type TimelineEntry,
  type WorkLogEntry,
} from "../../session-logic";
import type { ChatMessage } from "../../types";
import {
  CREW_CARD_OPENER,
  IMAGE_ONLY_BOOTSTRAP_PROMPT,
  isCrewCard,
  isCrewReport,
  isSlashCommand,
  isUsageLimitResumePrompt,
} from "@t3tools/shared/userAsk";
import { lookedAt } from "~/zerops/runSteps/toolCalls";

export type MessageEntry = Extract<TimelineEntry, { kind: "message" }>;
type ChangeNoticeEntry = Extract<TimelineEntry, { kind: "change-notice" }>;

/** The one change notice a conversation draws: a comment someone made on a change. */
export type DrawnChangeNotice = Extract<ChangeNoticeEntry["event"], { phraseKey: "commented" }>;

/**
 * Whether the conversation draws a change notice as a row. How a change stands is said once,
 * where it was made: its box under its turn, or its task's heading, which follow it to its end. A
 * notice of its merge or drop stays the turn's fact (`isLandedNotice`) and draws nothing, so
 * nothing lands under a turn it isn't about and nothing arrives late at the end.
 */
export function drawsNotice(event: ChangeNoticeEntry["event"]): event is DrawnChangeNotice {
  return event.phraseKey === "commented";
}

/** HQ's notice that one of this Mate's changes merged: the turn it falls in produced it. */
export function isLandedNotice(entry: TimelineEntry): entry is ChangeNoticeEntry {
  return entry.kind === "change-notice" && entry.event.phraseKey === "merged";
}

interface TimelineLatestTurnLike {
  readonly turnId: TurnId;
  readonly state: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

/**
 * One duration format for the whole conversation: "42s", "1m 12s", "13m",
 * "2h 6m". Seconds only under ten minutes, no decimals, never under a second.
 * Floors, so a settled duration reads what the live counter last read.
 */
export function formatWorkDuration(ms: number): string {
  const totalSeconds = Number.isFinite(ms) ? Math.max(1, Math.floor(ms / 1000)) : 1;
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 10) {
    const seconds = totalSeconds % 60;
    return seconds === 0 ? `${totalMinutes}m` : `${totalMinutes}m ${seconds}s`;
  }
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    const minutes = totalMinutes % 60;
    return minutes === 0 ? `${totalHours}h` : `${totalHours}h ${minutes}m`;
  }
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours === 0 ? `${days}d` : `${days}d ${hours}h`;
}

function parseMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function laterIso(a: string | null, b: string | null): string | null {
  const aMs = parseMs(a);
  const bMs = parseMs(b);
  if (aMs === null) return b;
  if (bMs === null) return a;
  return bMs > aMs ? b : a;
}

/**
 * The latest end of `entries` (`timelineEntryEnd`), as folding them with
 * `laterIso` says it — each end read once, not again at every step;
 * `skipTaskReports`, a helper's or a task's report aside.
 */
function latestEndOf(
  entries: ReadonlyArray<TimelineEntry>,
  skipTaskReports: boolean,
): string | null {
  let end: string | null = null;
  let endMs: number | null = null;
  for (const entry of entries) {
    if (skipTaskReports && isTaskReport(entry)) continue;
    const at = timelineEntryEnd(entry);
    const atMs = parseMs(at);
    if (endMs === null || (atMs !== null && atMs > endMs)) {
      end = at;
      endMs = atMs;
    }
  }
  return end;
}

// ---------------------------------------------------------------------------
// What the person typed
// ---------------------------------------------------------------------------

export interface SlashCommand {
  readonly name: string;
  readonly args: string;
}

/**
 * `/compact`, `/model opus` — a command to the harness, never the person's
 * words to the Mate. What counts as one is the shared rule every surface reads
 * (`@t3tools/shared/userAsk`); this only splits it into its name and words.
 */
export function readSlashCommand(text: string): SlashCommand | null {
  const trimmed = text.trim();
  if (!isSlashCommand(trimmed)) return null;
  const [head = "", ...rest] = trimmed.slice(1).split(/\s+/);
  return { name: head.toLowerCase(), args: rest.join(" ").trim() };
}

/** The server's own message resuming a thread after a usage limit reset — never the person's. */
export function isResumePrompt(text: string): boolean {
  return isUsageLimitResumePrompt(text);
}

/** The task the server hands a crewmate, drawn as an event — never the person's bubble. */
export interface CrewCard {
  /** The card's first line. */
  readonly title: string;
  /** Its other lines. */
  readonly text: string;
  /** The engine's typed card, which the card is drawn from; absent on V1's text card. */
  readonly typed?: ContractCrewCard;
}

/**
 * The crew card a message opens its run with: the engine's typed card, or V1's text card read
 * from its words; null for anything else.
 */
export function crewCardOf(message: Pick<ChatMessage, "text" | "crewCard">): CrewCard | null {
  const typed = message.crewCard;
  if (typed !== undefined) return { title: typed.title, text: typed.why, typed };
  return readCrewCard(message.text);
}

/** A crew task card (`@t3tools/shared/userAsk`) split into its title and text, or null for anything else. */
function readCrewCard(text: string): CrewCard | null {
  if (!isCrewCard(text)) return null;
  const [title = "", ...rest] = text.trimStart().slice(CREW_CARD_OPENER.length).trim().split("\n");
  return { title: title.trim(), text: rest.join("\n").trim() };
}

/** The client's own placeholder for an image-only message: nothing the person wrote. */
export function isImageOnlyPlaceholder(text: string): boolean {
  return text.trim() === IMAGE_ONLY_BOOTSTRAP_PROMPT;
}

// ---------------------------------------------------------------------------
// Turns
// ---------------------------------------------------------------------------

export function timelineEntryTurnId(entry: TimelineEntry): TurnId | null {
  if (entry.kind === "message") {
    return entry.message.role === "assistant" || entry.message.role === "reasoning"
      ? (entry.message.turnId ?? null)
      : null;
  }
  if (entry.kind === "turn-plan") return entry.turnPlan.turnId;
  if (entry.kind === "proposed-plan") return entry.proposedPlan.turnId;
  if (entry.kind === "operation") {
    // `ZeropsOperation.turnId` is a plain string — the reducer's package is
    // platform-free (R1) and never imports the branded `TurnId` type.
    return entry.operation.turnId as TurnId | null;
  }
  return entry.kind === "work" || entry.kind === "generic-call"
    ? (entry.entry.turnId ?? null)
    : null;
}

/** A message the person wrote — narrowing only that, so an assistant message stays a message. */
type UserMessageEntry = MessageEntry & {
  readonly message: ChatMessage & { readonly role: "user" };
};

export function isUserMessageEntry(entry: TimelineEntry): entry is UserMessageEntry {
  return entry.kind === "message" && entry.message.role === "user";
}

/** A command to the harness the person typed — `/compact` — drawn as an event, never their words. */
function isCommandMessage(entry: MessageEntry): boolean {
  return (
    readSlashCommand(entry.message.text) !== null && (entry.message.attachments?.length ?? 0) === 0
  );
}

/** The last assistant message of each response: a turn's answer candidate. */
function deriveTerminalAssistantMessageIds(
  timelineEntries: ReadonlyArray<TimelineEntry>,
): ReadonlySet<string> {
  const lastByResponse = new Map<string, string>();
  let unkeyedIndex = 0;
  for (const entry of timelineEntries) {
    if (entry.kind !== "message") continue;
    const { message } = entry;
    if (message.role === "user") {
      unkeyedIndex += 1;
      continue;
    }
    if (message.role !== "assistant") continue;
    lastByResponse.set(
      message.turnId ? `turn:${message.turnId}` : `unkeyed:${unkeyedIndex}`,
      message.id,
    );
  }
  return new Set(lastByResponse.values());
}

/**
 * The session's running turn is authoritative when latestTurn briefly lags or
 * regresses behind it. Otherwise the latest turn counts as unsettled while it
 * runs (or has not recorded a completion) — keyed on the turn's lifecycle, not
 * the transient working state, so nothing flickers between a send and the
 * server creating the turn.
 */
function deriveUnsettledTurnId(
  latestTurn: TimelineLatestTurnLike | null,
  runningTurnId: TurnId | null,
): TurnId | null {
  if (runningTurnId !== null) return runningTurnId;
  if (!latestTurn) return null;
  const settled = latestTurn.completedAt !== null && latestTurn.state !== "running";
  return settled ? null : latestTurn.turnId;
}

/**
 * One provider turn: the message that opened it (if any), where it starts in
 * the timeline, and the entries it owns. A turn exists from the moment a
 * message is sent (before the server has named it) until forever.
 */
interface TurnSpan {
  readonly key: string;
  /** Null only between a send and the server creating the turn. */
  readonly turnId: TurnId | null;
  /** Its card's turn, the engine's: none between a send and its run's record. */
  readonly turnIds: ReadonlyArray<TurnId>;
  /**
   * Where it stands among the timeline's entries: its opener's or first entry's index; one the
   * page holds nothing of, half a step after the card before it in its runs' order.
   */
  readonly at: number;
  readonly opener: MessageEntry | null;
  readonly openerIndex: number | null;
  /** Timeline indexes of the turn's own entries, in order. */
  readonly entryIndexes: ReadonlyArray<number>;
  readonly terminalEntry: MessageEntry | null;
}

/**
 * The turn each call began in. Claude files a call's result as an update and
 * a completion, the completion now and then under a later turn: a call is its
 * starting turn's, never a turn of its own.
 */
function callTurns(entries: ReadonlyArray<TimelineEntry>): ReadonlyMap<string, TurnId> {
  const turns = new Map<string, TurnId>();
  for (const entry of entries) {
    if (entry.kind !== "work" && entry.kind !== "generic-call") continue;
    const call = entry.entry.toolCallId;
    const turnId = entry.entry.turnId;
    if (call !== undefined && turnId && !turns.has(call)) turns.set(call, turnId);
  }
  return turns;
}

/** The turn an entry is the Mate's work in: its call's, else its own. */
function entryTurnId(entry: TimelineEntry, calls: ReadonlyMap<string, TurnId>): TurnId | null {
  if (entry.kind === "work" || entry.kind === "generic-call") {
    const call = entry.entry.toolCallId;
    const began = call === undefined ? undefined : calls.get(call);
    if (began !== undefined) return began;
  }
  return timelineEntryTurnId(entry);
}

/**
 * The conversation's turns: one for each card the engine drew its runs on, and its own for a turn
 * the entries name that no card holds. A card's opener is the message its first run took up
 * (`openerMessageId`), else the person's message filed under it; its entries are those its runs
 * hold. Nothing is read off a clock: a card the page holds nothing of yet stands after the card
 * before it in its runs' order, and the person's message sent before any record names its run
 * opens the turn at work.
 */
function deriveTurnSpans(input: {
  readonly timelineEntries: ReadonlyArray<TimelineEntry>;
  readonly terminalAssistantMessageIds: ReadonlySet<string>;
  readonly runCards: Readonly<Record<string, EngineRunCard>>;
  readonly unsettledTurnId: TurnId | null;
  readonly isWorking: boolean;
}): TurnSpan[] {
  type MutableSpan = {
    key: string;
    turnId: TurnId | null;
    turnIds: TurnId[];
    opener: MessageEntry | null;
    openerIndex: number | null;
    entryIndexes: number[];
    terminalEntry: MessageEntry | null;
  };
  const entries = input.timelineEntries;
  const byTurnId = new Map<TurnId, MutableSpan>();
  const spans: MutableSpan[] = [];
  const open = (turnId: TurnId | null, opener: { entry: MessageEntry; index: number } | null) => {
    const span: MutableSpan = {
      key: opener ? `msg:${opener.entry.message.id}` : `turn:${turnId}`,
      turnId,
      turnIds: turnId === null ? [] : [turnId],
      opener: opener?.entry ?? null,
      openerIndex: opener?.index ?? null,
      entryIndexes: [],
      terminalEntry: null,
    };
    spans.push(span);
    if (turnId !== null) byTurnId.set(turnId, span);
    return span;
  };
  // The person's messages by id, and the first filed under each turn.
  const personAt = new Map<string, number>();
  const filedAt = new Map<TurnId, number>();
  for (const [index, entry] of entries.entries()) {
    if (!isUserMessageEntry(entry)) continue;
    personAt.set(String(entry.message.id), index);
    const turnId = entry.message.turnId ?? null;
    if (turnId !== null && !filedAt.has(turnId)) filedAt.set(turnId, index);
  }
  const personEntry = (index: number | undefined) => {
    const entry = index === undefined ? undefined : entries[index];
    return entry !== undefined && isUserMessageEntry(entry) ? { entry, index: index! } : null;
  };
  // The cards in their runs' order.
  const cards = Object.entries(input.runCards).toSorted(
    ([, left], [, right]) =>
      (left.runs[0]?.ordinal ?? Number.POSITIVE_INFINITY) -
      (right.runs[0]?.ordinal ?? Number.POSITIVE_INFINITY),
  );
  // A message the engine files under a card it holds is a line of that card (the card it waited
  // behind, CS-TAKENPLACE), so it opens no other card, even one whose run took it up.
  const ownCard = (index: number | undefined) => {
    const entry = index === undefined ? undefined : entries[index];
    const filed = entry !== undefined && isUserMessageEntry(entry) ? entry.message.turnId : null;
    return filed != null && input.runCards[filed] !== undefined ? filed : null;
  };
  for (const [id, card] of cards) {
    const turnId = TurnId.make(id);
    const named =
      card.openerMessageId === undefined ? undefined : personAt.get(card.openerMessageId);
    const filed = ownCard(named);
    const opener =
      personEntry(filed === null || filed === turnId ? named : undefined) ??
      personEntry(filedAt.get(turnId));
    open(turnId, opener);
  }
  const calls = callTurns(entries);
  for (const [index, entry] of entries.entries()) {
    if (isUserMessageEntry(entry)) continue;
    const turnId = entryTurnId(entry, calls);
    if (turnId === null) continue;
    const span = byTurnId.get(turnId) ?? open(turnId, personEntry(filedAt.get(turnId)));
    span.entryIndexes.push(index);
    if (entry.kind === "message" && input.terminalAssistantMessageIds.has(entry.message.id)) {
      span.terminalEntry = entry;
    }
  }
  // A turn's opener stands before its work: a message its run took up after the run drew a line
  // was sent into the run, and stands in it as such.
  for (const span of spans) {
    const first = span.entryIndexes[0];
    if (span.openerIndex === null || first === undefined || first > span.openerIndex) continue;
    span.opener = null;
    span.openerIndex = null;
    span.key = `turn:${span.turnId}`;
  }
  // The person's messages after everything a turn holds, none filed under a turn: the first of
  // them is the one the work now starting takes up, before any record names its run. One a turn's
  // entry follows was sent into that turn.
  const lastHeld = Math.max(
    -1,
    ...spans.flatMap((span) => [span.openerIndex ?? -1, ...span.entryIndexes]),
  );
  const waiting = [...personAt.values()]
    .toSorted((left, right) => left - right)
    .find(
      (index) =>
        index > lastHeld &&
        !isCommandMessage(entries[index] as MessageEntry) &&
        (entries[index] as MessageEntry).message.turnId == null,
    );
  // A run the engine's records hold no card of yet, which no message of the person's opened, waits
  // for them to say the card it goes on (the menu row names a run before the records do): a usage
  // resume joins its limited run's card, and drew a second card under it until they came.
  const awaitsItsCard = cards.length > 0 && waiting === undefined;
  if (input.unsettledTurnId !== null) {
    if (!byTurnId.has(input.unsettledTurnId) && !awaitsItsCard)
      open(input.unsettledTurnId, personEntry(waiting));
  } else if (input.isWorking && waiting !== undefined) {
    open(null, personEntry(waiting));
  }
  // A card the page holds nothing of yet (a closed run whose lines page in as it opens) stands
  // after the card before it in its runs' order.
  const placed = new Map<MutableSpan, number>();
  let after = -0.5;
  for (const span of spans) {
    const start = span.openerIndex ?? span.entryIndexes[0];
    if (start === undefined) {
      if (span.turnId !== input.unsettledTurnId) placed.set(span, after);
      continue;
    }
    after = Math.max(start, ...span.entryIndexes) + 0.5;
  }
  const startOf = (span: MutableSpan) =>
    placed.get(span) ?? span.openerIndex ?? span.entryIndexes[0] ?? Infinity;
  return spans
    .map((span) => ({ ...span, at: startOf(span) }))
    .toSorted((left, right) => left.at - right.at);
}

// ---------------------------------------------------------------------------
// Stretches
// ---------------------------------------------------------------------------

/**
 * The work between two of the person's messages inside one turn: the message
 * that started it (the turn's opener or a message sent into the running turn)
 * and the entries that came after it, until the person's next message.
 */
export interface Stretch {
  /** Stable for the stretch's life: its message, else its turn. */
  readonly key: string;
  readonly turnKey: string;
  readonly turnId: TurnId | null;
  readonly lead: MessageEntry | null;
  readonly leadIndex: number | null;
  /** A message the person sent into a running turn, not the one that opened it. */
  readonly aside: boolean;
  /** The stretch's own entries (never the person's messages), in timeline order. */
  readonly entries: ReadonlyArray<TimelineEntry>;
  readonly entryIndexes: ReadonlyArray<number>;
  /** The stretch's first timeline index — where the conversation draws it. */
  readonly anchorIndex: number;
  readonly startedAt: string;
  /** Null while live. */
  readonly endedAt: string | null;
  readonly live: boolean;
  /** The turn's last stretch: its answer and outcome follow it. */
  readonly last: boolean;
}

export interface ConversationTurn {
  readonly key: string;
  readonly turnId: TurnId | null;
  readonly span: TurnSpan;
  readonly stretches: ReadonlyArray<Stretch>;
  /** The Mate's answer: the turn's last message, once the turn has settled. */
  readonly answer: MessageEntry | null;
  /**
   * An engine card's earlier runs' answers, oldest first: each stays where the person read it,
   * under the card, as a run a job's end woke goes on in that card and answers below them
   * (Milo's third stress run: the reply under the folded card vanished into it at the wake).
   */
  readonly earlierAnswers: ReadonlyArray<MessageEntry>;
  /**
   * The words the Mate is writing while it runs that cannot be placed yet:
   * its last, nothing after them, not reading as its answer. A note if it
   * moves on, the answer if the run ends — drawn nowhere until then.
   */
  readonly writing: MessageEntry | null;
  readonly live: boolean;
  readonly run?: RunRecord;
  readonly interrupted: boolean;
  readonly interruption?: import("@t3tools/contracts").MateInterruption;
  /**
   * The run broke off on an error it did nothing after — its agent's process
   * died, or its turn failed: why, and on the latest run what to do next
   * (its run's end). Such a run
   * has no answer: its last words were on the way, never its last word.
   */
  readonly brokeOff: BrokeOff | null;
  /** A usage limit held its card and its own later runs went on: the limit is behind it. */
  readonly wentOn: boolean;
  /** Its run ended on a person's Stop (`RunEnd` stopped by a person), never the agent's own. */
  readonly stoppedByPerson: boolean;
  /** It is the conversation's latest turn: what to do next is offered on it alone. */
  readonly latest: boolean;
  /** The usage-limit notice the turn ended on, when it did. */
  readonly limit: HistoricalLimit | null;
  readonly answerIsRefusal: boolean;
  /** Nothing but a usage-limit notice: a turn a limit refused before it did anything. */
  readonly limitOnly: boolean;
  /** Its entries that say a usage limit in the provider's own words: its pause tells them. */
  readonly limitTold: ReadonlySet<object>;
  /**
   * When its engine first ran it, null off the engine: a message the usage limit held is picked
   * up then, not when the person sent it (Milo's run 4: sent at 8:47, picked up at 10:20).
   */
  readonly ranFrom: string | null;
  /** The turn's window on the clock, for placing landings. */
  readonly startMs: number | null;
  readonly endMs: number;
}

export interface ConversationStructure {
  readonly turns: ReadonlyArray<ConversationTurn>;
  /** Timeline indexes no turn owns (a loose message, a landing between turns). */
  readonly looseIndexes: ReadonlySet<number>;
  /** Which stretch owns each timeline index — the person's messages included. */
  readonly stretchByIndex: ReadonlyMap<number, Stretch>;
  readonly unsettledTurnId: TurnId | null;
}

/** When a turn's entry ended: a message at its last update, work at its latest activity, an operation as `lastToldAt` says. */
export function timelineEntryEnd(entry: TimelineEntry): string {
  switch (entry.kind) {
    case "message":
      return entry.message.updatedAt;
    case "work":
      return entry.entry.updatedAt ?? entry.createdAt;
    case "operation":
      return lastToldAt(entry.operation);
    default:
      return entry.createdAt;
  }
}

/**
 * The Mate's own entry: its words, a thought, a step. A plan update, a landing, a release ending, a message of
 * nothing, a background task reporting in, the context condensed, or a row that only tells is not.
 */
function isOwnEntry(entry: TimelineEntry): boolean {
  return (
    entry.kind !== "turn-plan" &&
    entry.kind !== "change-notice" &&
    entry.kind !== "release-ended" &&
    !(entry.kind === "message" && saysNothing(entry.message)) &&
    !(
      (entry.kind === "work" || entry.kind === "generic-call") &&
      (isTaskReport(entry) ||
        entry.entry.sourceActivityKind === "context-compaction" ||
        !workLogEntryIsToolLike(entry.entry))
    )
  );
}

/**
 * The words that stand under an engine card, oldest first: the answers of its runs whose turns are
 * over that nothing in the card follows — the tail of what it said. Words a step or a thought
 * follows are a note of the card where they were said, the work they announced under them (the
 * owner, 2026-10-12, twice: "Reading the docs:" stood under the card the reading went on in). What
 * the Mate asked the person for, or proposed, stands under its words and moves none into the card.
 * A running turn's words are its working row's until it ends (D4).
 */
function wordsUnderCard(
  entries: ReadonlyArray<TimelineEntry>,
  runs: ReadonlyArray<RunRecord>,
): ReadonlyArray<MessageEntry> {
  const answers = new Set(
    runs.flatMap((run) =>
      run.turnState === "running" || run.summary.answerItemId === null
        ? []
        : [String(run.summary.answerItemId)],
    ),
  );
  const under: MessageEntry[] = [];
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]!;
    if (!isOwnEntry(entry)) continue;
    if (
      entry.kind === "operation" &&
      (vaultAskOf(entry.operation) !== null || entry.operation.proposal !== undefined)
    )
      continue;
    if (entry.kind !== "message" || !answers.has(String(entry.message.id))) break;
    under.unshift(entry);
  }
  return under;
}

/**
 * The words a settled run broke off on, or null for one that ended by itself:
 * its last own entry is the server's record of the break (`runtime.error`) —
 * an agent's process that died, a turn that failed, in the turn's own words.
 * Any other failure the server notes after the Mate's last word (a
 * checkpoint it could not take, a Stop or an answer that did not reach the
 * agent) leaves the run finished. A usage limit is a pause, never a break.
 * Only the conversation's latest run says what to do next.
 */
/** Why a run broke off, and — the latest run only — what to do next. */
export interface BrokeOff {
  /** The runtime failure represented here, rather than repeated in the work log. */
  readonly entryId: string | null;
  /** Why, in the server's words; null where they name no cause (an empty reason). */
  readonly reason: string | null;
  readonly next: string | null;
  /** A refused attempt (`isRefusedAttempt`): a quiet record of it, never an alarm. */
  readonly quiet?: true;
  /** Its run holds nothing: it ended before it began (its admission refused), never "stopped". */
  readonly beforeStart?: true;
  /** It was HQ's notice of a change that needs it no more: nothing is left to try again. */
  readonly settled?: true;
  /** The run that broke off: what Try again goes on with (`ComposerSendIds.continues`). */
  readonly run?: string;
}

/**
 * A run admission refused over whose agent login it is. The engine keeps the words its sender was
 * told ("…only they can run it"), which read as addressed to whoever opens the conversation later,
 * the login's own signer included: every reader is told the fact, quietly, and the composer tells
 * the person writing now what stops them.
 */
const NOT_THE_SENDERS_LOGIN =
  "This message did not run: only the person signed in to this agent can run it.";

/**
 * A refused attempt's quiet line. A login nobody is on record for is no one's to run, which the
 * engine's own words say to every reader alike; somebody else's login gets the sentence above.
 */
const refusedAttemptWords = (end: Parameters<typeof isRefusedAttempt>[0]): string =>
  end?.kind === "failed" && end.admission?.reason === "unrecorded"
    ? end.reason
    : NOT_THE_SENDERS_LOGIN;

/** A background task or a helper reporting in: the task's word, never the Mate's step. */
function isTaskReport(entry: TimelineEntry): boolean {
  return (
    (entry.kind === "work" || entry.kind === "generic-call") &&
    entry.entry.sourceActivityKind?.startsWith("task.") === true
  );
}

/**
 * Whether an entry is the Mate's last word so far, for holding its words: a
 * plan update, a task's report and a message of nothing are not — the words
 * before them are still its last.
 */
function countsAsLastWord(entry: TimelineEntry): boolean {
  return (
    entry.kind !== "turn-plan" &&
    !isTaskReport(entry) &&
    !(entry.kind === "message" && saysNothing(entry.message))
  );
}

/**
 * A message of nothing: no words, and none on their way. An engine Mate's item still being
 * written is words all the same before its first one reaches its record (its leaf reads them from
 * the live text); a V1 message is born with its first delta and judged by it, as it always was.
 */
export function saysNothing(message: Pick<ChatMessage, "id" | "text" | "streaming">): boolean {
  if (message.streaming === true && isEngineItemId(message.id)) return false;
  return message.text.trim().length === 0;
}

/**
 * How long a running turn's last words wait, once finished, before they are
 * placed: the turn nearly always settles within it.
 */
export const LAST_WORDS_GRACE_MS = 1500;

/**
 * When a running turn's newest words finished, if they are the last thing
 * said and nothing followed them — the wait `LAST_WORDS_GRACE_MS` runs from
 * there, and the page derives again once it has run out.
 */
export function latestFinishedWordsAt(
  entries: ReadonlyArray<TimelineEntry>,
  isWorking: boolean,
): number | null {
  if (!isWorking) return null;
  const last = entries.findLast((entry) => !isUserMessageEntry(entry) && countsAsLastWord(entry));
  if (
    last === undefined ||
    last.kind !== "message" ||
    last.message.role !== "assistant" ||
    last.message.streaming === true
  )
    return null;
  return parseMs(last.message.updatedAt ?? last.createdAt);
}

/**
 * Whether work an engine conversation's runs started still runs after their turns: the composer
 * offers its Stop. A card whose work is over and whose agent's turn on it is due waits on nothing
 * the person could stop.
 */
export function engineWorkRunsOn(cards: Readonly<Record<string, EngineRunCard>>): boolean {
  return Object.values(cards).some((card) =>
    card.holdsWork === true
      ? card.waitsOn !== undefined
      : card.state?.kind === "working" && card.state.waitsOnHelpers,
  );
}

export function deriveConversationStructure(given: {
  readonly timelineEntries: ReadonlyArray<TimelineEntry>;
  readonly runCards: Readonly<Record<string, EngineRunCard>>;
  readonly latestTurn: TimelineLatestTurnLike | null;
  readonly runningTurnId: TurnId | null;
  readonly isWorking: boolean;
  readonly activeTurnStartedAt: string | null;
  readonly provider?: string | null | undefined;
  /** The clock the last words' wait is read against; without it nothing waits. */
  readonly nowMs?: number;
}): ConversationStructure {
  const entries = given.timelineEntries;
  const input = given;
  const unsettledTurnId = deriveUnsettledTurnId(input.latestTurn, input.runningTurnId);
  const terminalIds = deriveTerminalAssistantMessageIds(entries);
  const spans = deriveTurnSpans({
    timelineEntries: entries,
    terminalAssistantMessageIds: terminalIds,
    runCards: input.runCards,
    unsettledTurnId,
    isWorking: input.isWorking,
  });

  const liveSpan = input.isWorking
    ? (spans.find((span) => unsettledTurnId !== null && span.turnIds.includes(unsettledTurnId)) ??
      spans.find((span) => span.turnId === null))
    : undefined;
  const openerIndexes = new Set(
    spans.flatMap((span) => (span.openerIndex === null ? [] : [span.openerIndex])),
  );

  // Each turn's range on the timeline: from its opener (or first entry) to its
  // last entry — to the end while it is live. The person's messages inside a
  // range were sent into that turn.
  const ranges = spans.map((span) => ({
    span,
    start: span.openerIndex ?? span.entryIndexes[0] ?? entries.length,
    end: span === liveSpan ? Infinity : (span.entryIndexes.at(-1) ?? span.openerIndex ?? -1),
  }));
  const ownerOf = (index: number) => {
    let owner: (typeof ranges)[number] | undefined;
    for (const range of ranges) {
      if (range.start <= index && index <= range.end) {
        if (owner === undefined || range.start >= owner.start) owner = range;
      }
    }
    return owner?.span;
  };

  const membersBySpan = new Map<TurnSpan, number[]>();
  const looseIndexes = new Set<number>();
  const spanByTurnId = new Map(
    spans.flatMap((span) => span.turnIds.map((turnId) => [turnId, span] as const)),
  );
  // A call can be seen before the session names its turn — its start arrives
  // turnless, and was drawn as background work finishing "in the background"
  // over the run it began (Nova, 2026-09-28). The same call, reported with
  // its turn, says whose it is.
  // A call is its starting turn's: one seen before the session named its
  // turn, or filed under a later one, says whose it is by its call.
  const turnIdByCall = callTurns(entries);
  const turnIdOf = (entry: TimelineEntry): TurnId | null => entryTurnId(entry, turnIdByCall);
  for (const [index, entry] of entries.entries()) {
    let span: TurnSpan | undefined;
    if (isUserMessageEntry(entry)) {
      // A message the engine names a card for stands in that card, by the record and never by the
      // clock: one sent while the run's answer was already being written comes after that answer
      // began, outside the card's range, yet it is a line of the card all the same.
      const card = entry.message.turnId;
      span = openerIndexes.has(index)
        ? spans.find((candidate) => candidate.openerIndex === index)
        : ((input.runCards !== undefined && card != null && input.runCards[card] !== undefined
            ? spanByTurnId.get(card)
            : undefined) ?? ownerOf(index));
    } else {
      const turnId = turnIdOf(entry);
      span = turnId === null ? ownerOf(index) : spanByTurnId.get(turnId);
    }
    if (span === undefined) {
      looseIndexes.add(index);
      continue;
    }
    const members = membersBySpan.get(span);
    if (members) members.push(index);
    else membersBySpan.set(span, [index]);
  }

  const stretchByIndex = new Map<number, Stretch>();
  const turns: ConversationTurn[] = [];
  for (const [spanIndex, span] of spans.entries()) {
    const members = membersBySpan.get(span) ?? [];
    const cardRuns = span.turnIds.flatMap((id) => input.runCards[id]?.runs ?? []);
    const run = cardRuns.at(-1);
    // Any of its runs working: a message waiting behind the work is the card's last run, unstarted.
    // The person's message just sent, its Mate at work and no run of it named yet, is the live turn
    // too: its card stands under it from the send, never a moment later as a second move.
    const live =
      cardRuns.some((each) => each.turnState === "running") ||
      (cardRuns.length === 0 && span === liveSpan && spanIndex === spans.length - 1);
    const turnEntries = members
      .map((index) => entries[index]!)
      .filter((entry) => !isUserMessageEntry(entry));
    const noticeSettled = members.some((index) => {
      const entry = entries[index]!;
      const told = isUserMessageEntry(entry) ? entry.message.mateMessage : undefined;
      return told?.kind === "notice" && told.settled !== undefined;
    });
    const firstMember = members[0];
    const latestTurnId = input.latestTurn?.turnId ?? null;
    const isLatestTurn = latestTurnId !== null && span.turnIds.at(-1) === latestTurnId;
    const cutRun = cardRuns.findLast((run) => run.end?.kind === "cut-by-restart");
    const cut = cutRun?.end;
    const restart =
      cut?.kind === "cut-by-restart"
        ? {
            turnId: span.turnId!,
            restart: cut.restart ?? {
              cause: "restarted" as const,
              at: cutRun?.endedAt == null ? null : new Date(cutRun.endedAt).toISOString(),
            },
            continuation:
              cut.continuedBy !== null
                ? ("continued" as const)
                : cut.notContinued !== undefined
                  ? ("none" as const)
                  : ("automatic" as const),
          }
        : undefined;
    const interrupted =
      !live && (run?.end?.kind === "stopped" || run?.end?.kind === "cut-by-restart");

    // D4 (run 11): the answer is decided when the run ends. Until then its
    // words stream in the working row, however much they read as an answer:
    // drawn under a live card, an answer streamed "below while still writing"
    // and turned back into a note when a question followed.
    const refusal = projectLimitHistory({
      entries: turnEntries,
      answer: span.terminalEntry,
      live,
      driver: given.provider,
    });
    // A usage limit is a pause, never a break: a run the limit refused or cut is told by its
    // pause, never as a failure beside it (the audit: "Didn't start · The turn failed.", the
    // limit's words, then "The usage limit reset", three rows for one stop). A limit the card went
    // on past ended an earlier run of it: how the last one ended is that run's own to say.
    const wentOn =
      (input.runCards[span.turnId ?? ""]?.limitWaits.length ?? 0) > 0 &&
      run?.end?.kind !== "usage-limit";
    const pausedByLimit = refusal.limit !== null && !wentOn;
    const brokeOff =
      live || pausedByLimit
        ? null
        : isRefusedAttempt(run?.end)
          ? {
              entryId: null,
              reason: refusedAttemptWords(run?.end),
              next: null,
              quiet: true as const,
            }
          : run?.end?.kind === "failed" || run?.end?.kind === "crashed"
            ? {
                entryId: null,
                reason: run.end.reason.trim() === "" ? null : run.end.reason,
                next: run.end.kind === "failed" && isLatestTurn ? run.end.next : null,
                ...(run.summary.items === 0 ? { beforeStart: true as const } : {}),
                ...(noticeSettled ? { settled: true as const } : {}),
                run: run.id,
              }
            : null;
    // The words an engine card stands over: its runs' answers nothing in the card follows. The
    // engine names a run's last whole words its answer as they close, steps after them or not.
    const under = wordsUnderCard(turnEntries, cardRuns);
    const answer =
      live || brokeOff !== null
        ? null
        : (under.find((entry) => String(entry.message.id) === run?.summary.answerItemId) ?? null);
    const earlierAnswers = under.filter((entry) => entry !== answer);
    // Words still streaming, nothing after them: the working row's, as they
    // come. Anything after them — a step, a thought — makes them a note in
    // the record, and so does their end: Codex says nothing of a command
    // until it completes, so words held until a step came after them hid the
    // whole command long.
    const lastEntry = turnEntries.findLast(countsAsLastWord);
    // Words that have just finished wait a moment more: the turn nearly
    // always settles within it, and a short answer then goes straight under
    // the card instead of into the panel and out again.
    const terminal = span.terminalEntry;
    const justFinished =
      terminal !== null &&
      input.nowMs !== undefined &&
      input.nowMs -
        (parseMs(terminal.message.updatedAt ?? terminal.createdAt) ?? Number.NEGATIVE_INFINITY) <
        LAST_WORDS_GRACE_MS;
    const writing =
      live &&
      answer === null &&
      terminal !== null &&
      lastEntry === terminal &&
      (terminal.message.streaming === true || justFinished)
        ? terminal
        : null;
    const { limit, limitOnly, answerIsRefusal } = refusal;

    const firstRun = cardRuns[0];
    // When an engine card's runs began, by their records: a stretch nobody wrote to start begins
    // where its run did, never at its first held line — a closed card holds only the lines its
    // result draws, often a later one first.
    const runStarts = cardRuns.flatMap((each) => (each.startedAt === null ? [] : [each.startedAt]));
    /** The start of the latest of the card's runs to begin by `at`, else of its first. */
    const runStartBy = (at: string | undefined): string | null => {
      const by = at === undefined ? Number.POSITIVE_INFINITY : (parseMs(at) ?? Infinity);
      const began = runStarts.filter((start) => start <= by);
      const start = began.length > 0 ? Math.max(...began) : runStarts[0];
      return start === undefined ? null : new Date(start).toISOString();
    };
    const turnStart =
      span.opener?.createdAt ??
      (runStarts.length > 0 ? new Date(Math.min(...runStarts)).toISOString() : null) ??
      turnEntries[0]?.createdAt ??
      (live ? input.activeTurnStartedAt : null) ??
      // A card the page holds nothing of yet began where its first run did.
      (firstRun?.startedAt != null ? new Date(firstRun.startedAt).toISOString() : null);
    // Settled, a turn ends where the Mate's own entries did — whether it is
    // the latest or not, so its "worked for" never changes after the fact. A
    // helper or a background task it left working reports in on the turn,
    // but that is the task's time, not the Mate's.
    const turnEnd = live
      ? null
      : run?.endedAt != null
        ? new Date(run.endedAt).toISOString()
        : (latestEndOf(turnEntries, true) ?? turnStart);

    // Split at the person's messages.
    type Draft = { lead: MessageEntry | null; leadIndex: number | null; indexes: number[] };
    const drafts: Draft[] = [];
    for (const index of members) {
      const entry = entries[index]!;
      if (isUserMessageEntry(entry)) {
        drafts.push({ lead: entry, leadIndex: index, indexes: [] });
      } else if (drafts.length === 0) {
        drafts.push({ lead: null, leadIndex: null, indexes: [index] });
      } else {
        drafts.at(-1)!.indexes.push(index);
      }
    }
    if (drafts.length === 0) {
      // A live turn the server has named but that has produced nothing yet.
      drafts.push({ lead: span.opener, leadIndex: span.openerIndex, indexes: [] });
    }

    const stretches: Stretch[] = drafts.map((draft, position) => {
      const next = drafts[position + 1];
      const stretchEntries = draft.indexes.map((index) => entries[index]!);
      const last = position === drafts.length - 1;
      // A turn woken with nothing of it yet began once what came before it ended.
      const wokenAt =
        position > 0 && draft.lead === null && stretchEntries.length === 0
          ? laterIso(
              input.activeTurnStartedAt,
              latestEndOf(
                members.map((index) => entries[index]!),
                false,
              ),
            )
          : null;
      const startedAt =
        draft.lead?.createdAt ??
        (draft.lead === null && (position === 0 || stretchEntries.length > 0)
          ? position === 0
            ? turnStart
            : runStartBy(stretchEntries[0]?.createdAt)
          : null) ??
        stretchEntries[0]?.createdAt ??
        wokenAt ??
        turnStart ??
        input.activeTurnStartedAt ??
        "";
      const endedAt = last
        ? live
          ? null
          : (turnEnd ?? startedAt)
        : (next!.lead?.createdAt ??
          // As a run's own end: a helper reporting in is the helper's time.
          latestEndOf(stretchEntries, true) ??
          startedAt);
      const woke =
        draft.lead === null && position > 0
          ? stretchEntries[0] === undefined
            ? (span.turnIds.at(-1) ?? null)
            : turnIdOf(stretchEntries[0])
          : null;
      return {
        key: draft.lead
          ? `msg:${draft.lead.message.id}`
          : `turn:${woke ?? span.turnId ?? span.key}`,
        turnKey: span.key,
        turnId: span.turnId,
        lead: draft.lead,
        leadIndex: draft.leadIndex,
        aside: draft.lead !== null && draft.lead !== span.opener,
        entries: stretchEntries,
        entryIndexes: draft.indexes,
        anchorIndex: draft.leadIndex ?? draft.indexes[0] ?? firstMember ?? entries.length,
        startedAt,
        endedAt,
        live: live && last,
        last,
      };
    });
    for (const stretch of stretches) {
      if (stretch.leadIndex !== null) stretchByIndex.set(stretch.leadIndex, stretch);
      for (const index of stretch.entryIndexes) stretchByIndex.set(index, stretch);
    }

    turns.push({
      key: span.key,
      turnId: span.turnId,
      span,
      stretches,
      answer,
      earlierAnswers,
      writing,
      live,
      ...(run === undefined ? {} : { run }),
      interrupted,
      ...(restart === undefined ? {} : { interruption: restart }),
      brokeOff,
      wentOn,
      stoppedByPerson: run?.end?.kind === "stopped" && run.end.by.kind === "person",
      latest: isLatestTurn,
      limit,
      limitOnly,
      limitTold: new Set<object>(refusal.told),
      answerIsRefusal,
      ranFrom: cardRuns.reduce<string | null>(
        (first, each) =>
          each.startedAt === null || (first !== null && Date.parse(first) <= each.startedAt)
            ? first
            : new Date(each.startedAt).toISOString(),
        null,
      ),
      startMs: parseMs(turnStart),
      endMs: live ? Infinity : (parseMs(turnEnd) ?? parseMs(turnStart) ?? -Infinity),
    });
  }

  return { turns, looseIndexes, stretchByIndex, unsettledTurnId };
}

type ActivityAction =
  | "edit"
  | "command"
  | "read"
  | "look"
  | "code-search"
  | "search"
  | "fetch"
  | "other";

/** What a run's calls did, by kind: the effort its worked line counts. */
export type ActivityKind =
  | Exclude<ActivityAction, "other">
  /** Looks in the browser at the Mate's own designs, by the screens they showed. */
  | "design"
  | "browser"
  | "workflow"
  | "guides"
  | "tool"
  | "helpers";

/** One fixed order, so the effort's words never reorder. */
export const ACTIVITY_ORDER: ReadonlyArray<ActivityKind> = [
  "edit",
  // What it looked at of what it drew stands by what it drew.
  "design",
  // What the Mate checked in the browser is how it knows its work shows: said before its commands.
  "browser",
  "command",
  "read",
  "look",
  "code-search",
  "search",
  "fetch",
  "workflow",
  "guides",
  "tool",
  "helpers",
];

/** Zerops tools with no card of their own, counted by what they did. */
export const ZEROPS_TOOL_KIND: Readonly<Record<string, ActivityKind>> = {
  zerops_browser: "browser",
  zerops_workflow: "workflow",
  zerops_knowledge: "guides",
};

/** What a run's calls came to, one kind: "2 commands" is `{ kind: "command", count: 2 }`. */
export interface OutcomeActivity {
  readonly kind: ActivityKind;
  readonly count: number;
}

/**
 * The picture a call saw, when it is the Mate looking at one — most often a
 * screenshot it took of its own app — and it saw it: a look that failed saw
 * nothing.
 */
function pictureSeen(entry: WorkLogEntry): string | null {
  const looks = entry.itemType === "image_view" || entry.viewedImagePath !== undefined;
  if (!looks || !isActivityWork(entry) || entry.toolLifecycleStatus === "failed") return null;
  return lookedAt(entry);
}

export type WorkLineFace =
  | "working"
  | "idle"
  | "produced"
  | "failed"
  | "paused"
  | "stopped"
  /** The person's message came in while it worked: it took that up, not stopped. */
  | "interrupted"
  /** It broke off on an error it did nothing after: its agent died, or its turn failed. */
  | "brokeOff";

/**
 * A platform operation whose call never returned, as a step's words: what was
 * asked ("Deploy app"), never that it runs or how it came out. The record
 * says it once a newer batch left it behind, and "No result" once the run is
 * over (pass 35).
 */
export function operationUnreturnedWords(operation: ZeropsOperation): string {
  const { subject } = operation;
  switch (operation.kind) {
    case "deploy":
      return `Deploy ${subject}`;
    case "verify":
    case "browser":
      return `Check ${subject}`;
    case "import":
      return `Create ${subject}`;
    case "mount":
      return `Mount ${subject}`;
    case "subdomain":
      return `Update the subdomain of ${subject}`;
    case "delete":
      return `Delete ${subject}`;
    case "scale":
      return `Scale ${subject}`;
    case "manage":
      return `Manage ${subject}`;
    case "env":
      return operation.envChange === undefined
        ? `Update the environment of ${subject}`
        : envChangeWords(operation.envChange, "asked");
    case "devServer":
      return `Manage the dev server on ${subject}`;
    case "logs":
      return `Read the ${subject} log`;
    case "events":
      return `Read the events of ${subject}`;
    case "process":
      return `Follow ${subject}`;
    case "discover":
      return `Look at ${subject}`;
    case "bootstrap":
      return `Set up ${subject}`;
    case "standup":
      return `Stand ${subject} up`;
    case "proposal":
      return `Propose: ${subject}`;
    case "error":
      return operation.voice.replace(/\.$/, "");
  }
}

/** A setback the turn did not come back from, on the operation's own target. */
export function unrecoveredFailures(
  operations: ReadonlyArray<ZeropsOperation>,
): ReadonlyArray<ZeropsOperation> {
  return operations.filter((operation, index) => {
    if (operation.phase !== "failed") return false;
    const after = operations.slice(index + 1);
    if (operation.kind === "import" || operation.kind === "bootstrap")
      return !madeLater(operation, after);
    const target = operationTargetKey(operation);
    return !after.some(
      (later) =>
        later.phase === "done" &&
        operationTargetKey(later) === target &&
        (operation.kind !== "devServer" ||
          devServerTargetKey(later) === devServerTargetKey(operation)) &&
        (later.kind === operation.kind ||
          (operation.kind === "verify" && later.kind === "deploy") ||
          (operation.kind === "deploy" && later.kind === "verify")),
    );
  });
}

function operationTargetKey(operation: ZeropsOperation): string {
  return operation.target?.hostname ?? operation.subject;
}

/** The supervisor's server identity; display rows never decide which server a call acted on. */
export function devServerTargetKey(operation: ZeropsOperation): string {
  const hostname = operationTargetKey(operation);
  return JSON.stringify([hostname, operation.devServer?.name ?? hostname]);
}

/** Operations whose done phase means the turn produced something the person can use. */
const PRODUCING_KINDS: ReadonlySet<ZeropsOperation["kind"]> = new Set([
  "deploy",
  "import",
  "bootstrap",
  "subdomain",
]);

/**
 * A deploy as the person reads it: one service's. A batch deploy is one call
 * the Mate made for several services, and each of them deploys, succeeds or
 * fails on its own — so it becomes one deploy per service, named by it,
 * observed by its hostname, in the state its own step reached.
 */
export function splitBatchDeploy(operation: ZeropsOperation): ZeropsOperation[] {
  if (operation.kind !== "deploy" || operation.batch !== true || operation.steps.length === 0) {
    return [operation];
  }
  // What the batch said as a whole is no single service's: its closing, its
  // version, its reason (a service's own failure keeps its own).
  const { batch: _batch, version: _version, closing: _closing, explanation, ...shared } = operation;
  return operation.steps.map((step) => {
    // A batch reads failed by a service that failed; the end of one that did not is not known.
    const batchPhase = operation.phase === "failed" ? "uncertain" : operation.phase;
    const phase: ZeropsOperation["phase"] =
      step.state === "done" || step.state === "failed"
        ? step.state
        : batchPhase === "running" || batchPhase === "uncertain"
          ? batchPhase
          : "done";
    const reason = step.note ?? explanation?.reason;
    return {
      ...shared,
      key: `${operation.key}:${step.label}`,
      subject: step.label,
      kicker: `Deploy · ${step.label}`,
      target: { hostname: step.label },
      phase,
      statusWord:
        phase === "done"
          ? "Deployed"
          : phase === "failed"
            ? step.cancelled === true
              ? DEPLOY_CANCELLED
              : "Failed"
            : phase === "uncertain"
              ? "Unconfirmed"
              : step.state === "queued"
                ? "Waiting"
                : operation.statusWord,
      // Its own step alone: the bar reads its state, waiting or running.
      steps: [step],
      links: [],
      ...(phase === "failed" && reason !== undefined ? { explanation: { reason } } : {}),
    };
  });
}

/**
 * A settled stand-up as the deploys it made, one per service: each stands at
 * its address, or broken with its build's reason — the result reads them as
 * it reads any deploy. A running one is its bar's, not the result's.
 */
function splitStandup(operation: ZeropsOperation): ZeropsOperation[] {
  if (operation.kind !== "standup" || operation.phase === "running") return [operation];
  const { explanation: _explanation, closing: _closing, ...shared } = operation;
  // A stage the call queued or held back runs nothing yet; a build the call
  // stopped waiting for still runs — no address, no verdict.
  const parts = operation.steps
    .filter((step) => standupStepRole(step) === "own")
    .map((step): ZeropsOperation => {
      const phase: ZeropsOperation["phase"] =
        step.state === "failed" ? "failed" : step.state === "running" ? "running" : "done";
      const link = operation.links.find((candidate) => candidate.label === step.label);
      return {
        ...shared,
        key: `${operation.key}:${step.label}`,
        kind: "deploy",
        subject: step.label,
        kicker: `Deploy · ${step.label}`,
        target: { hostname: step.label },
        phase,
        statusWord: phase === "done" ? "Deployed" : phase === "failed" ? "Failed" : "Deploying",
        steps: [step],
        links: link === undefined || phase !== "done" ? [] : [{ label: "Open", url: link.url }],
        ...(phase === "failed" && step.note !== undefined
          ? { explanation: { reason: step.note } }
          : {}),
      };
    });
  // Nothing to split — a refusal before any service — stays the failure it is.
  return parts.length === 0 ? [operation] : parts;
}

function stretchOperations(stretch: Stretch): ZeropsOperation[] {
  return stretch.entries.flatMap((entry) => (entry.kind === "operation" ? [entry.operation] : []));
}

/** The face a work line wears: the stretch's state in one glyph. */
export function stretchFace(input: {
  readonly stretch: Stretch;
  readonly turn: ConversationTurn;
  readonly pausedHere: boolean;
}): WorkLineFace {
  const { stretch, turn } = input;
  if (stretch.live) return "working";
  if (turn.brokeOff !== null && turn.brokeOff.quiet !== true && stretch.last) return "brokeOff";
  if (turn.interruption?.continuation === "manual" && stretch.last) return "interrupted";
  if (turn.interrupted && stretch.last) return "stopped";
  if (input.pausedHere) return "paused";
  const operations = stretchOperations(stretch);
  if (unrecoveredFailures(operations).length > 0) return "failed";
  // An error the Mate did not work past: nothing but thinking came after it.
  const lastWord = stretch.entries.findLast(
    (entry) =>
      entry !== turn.answer && !(entry.kind === "message" && entry.message.role === "reasoning"),
  );
  if (
    turn.run === undefined &&
    stretch.last &&
    lastWord?.kind === "work" &&
    lastWord.entry.tone === "error"
  ) {
    return "failed";
  }
  if (
    operations.some(
      (operation) => operation.phase === "done" && PRODUCING_KINDS.has(operation.kind),
    ) ||
    stretch.entries.some(isLandedNotice)
  ) {
    return "produced";
  }
  return "idle";
}

// ---------------------------------------------------------------------------
// Browser checks and incidents
// ---------------------------------------------------------------------------

export type BrowserDevice = "desktop" | "tablet" | "phone";

/**
 * The device a check looked through: the device it emulated by name, else the
 * viewport it set (CSS pixels), else the picture it took — a phone's picture
 * is tall and, even at three device pixels per CSS pixel, under 1300 wide.
 */
export function browserCheckDevice(check: ZeropsOperation): BrowserDevice {
  const name = check.deviceName;
  if (name !== undefined) {
    if (/desktop/i.test(name)) return "desktop";
    return /ipad|tablet|\btab\b|kindle|nexus (7|9|10)/i.test(name) ? "tablet" : "phone";
  }
  const viewport = check.viewport;
  if (viewport !== undefined) {
    if (viewport.width <= 480) return "phone";
    return viewport.width <= 1024 && viewport.height > viewport.width ? "tablet" : "desktop";
  }
  const shot = check.screenshot;
  if (shot?.width !== undefined && shot.height !== undefined) {
    const tall = shot.height / shot.width;
    if (shot.width <= 480 || (tall >= 1.6 && shot.width < 1300)) return "phone";
    if (tall >= 1.15 && shot.width < 2100) return "tablet";
  }
  return "desktop";
}

/** The shape of a take's frame, width over height, by device: a thumbnail crops its picture to it. */
export const TAKE_ASPECT: Record<BrowserDevice, number> = {
  desktop: 1.6,
  tablet: 0.75,
  phone: 0.45,
};

/**
 * A check's picture's shape, width over height, before a byte of it: its own
 * size where zcp sent it, else the viewport the check set, else its device's
 * frame.
 */
function browserCheckShape(check: ZeropsOperation): number {
  const shot = check.screenshot;
  if (shot?.width !== undefined && shot.height !== undefined && shot.width > 0 && shot.height > 0) {
    return shot.width / shot.height;
  }
  const viewport = check.viewport;
  if (viewport !== undefined && viewport.width > 0 && viewport.height > 0) {
    return viewport.width / viewport.height;
  }
  return TAKE_ASPECT[browserCheckDevice(check)];
}

/**
 * A page as one device saw it — "host/path on iPhone 16", "host/path on a
 * desktop": what a picture is of, so a later look on another device takes
 * none of this one's.
 */
export function pageView(page: string, device: string | null): string {
  return `${page} on ${device ?? "a desktop"}`;
}

/** Which page a check looked at, for counting pages: its host and its path. */
export function browserCheckPage(operation: ZeropsOperation): string {
  const url = browserCheckUrl(operation);
  return url === null
    ? browserCheckCaption(operation)
    : `${url.host}${browserCheckCaption(operation)}`;
}

/** A check that did not show what it looked for: failed, or finished with errors. */
function browserCheckFailed(operation: ZeropsOperation): boolean {
  return (
    operation.phase === "failed" ||
    operation.browserSummary?.failedStep !== undefined ||
    (operation.browserSummary?.errorCount ?? 0) > 0
  );
}

/** Why a check failed, in words: the failed step, else the card's own closing. */
export function browserCheckFailure(operation: ZeropsOperation): string | null {
  if (!browserCheckFailed(operation)) return null;
  const step = operation.browserSummary?.failedStep;
  if (step) {
    // The step as a thing the check could not do. The tool's bare class of
    // error ("Other") tells a person nothing. Only zcp's own `open` loads the
    // page; any later step that timed out waited for something on a loaded one.
    const note = step.note?.trim() && !/^other$/i.test(step.note.trim()) ? step.note.trim() : null;
    // A step zcp did not run says why ("not run: the page answered 502"): that cause is the
    // failure, and the browser command it skipped ("get text body") is nothing a person reads.
    const skipped = note?.match(/^not run:\s*(.+)$/is)?.[1]?.trim();
    if (skipped !== undefined && skipped.length > 0) return skipped.replace(/\.$/, "");
    const label = step.label?.trim() ?? "";
    if (label.startsWith("open ") && /timeout|timed out/i.test(note ?? ""))
      return "timed out, the page never loaded";
    if (label.length === 0) return note ?? "failed";
    return note === null ? `couldn't ${label}` : `couldn't ${label}: ${note}`;
  }
  if ((operation.browserSummary?.errorCount ?? 0) > 0) {
    const count = operation.browserSummary!.errorCount;
    return oneOrMany(count, "1 error on the page", `${count} errors on the page`);
  }
  const closing = operation.closing?.trim();
  if (closing && /timeout|timed out/i.test(closing)) return "timed out, the page never loaded";
  return closing && closing.length > 0 ? closing.replace(/\.$/, "") : "failed";
}

/**
 * A check whose walk ended before it read the page's errors — zcp ended it at
 * a wedged browser, or its deadline cut it — and nothing it did read failed:
 * it neither passed nor failed.
 */
function browserCheckUnfinished(operation: ZeropsOperation): boolean {
  return (
    operation.phase === "done" &&
    !browserCheckFailed(operation) &&
    operation.browserSummary?.unfinished === true
  );
}

/** A check that showed what it looked for: it read the page through, and nothing failed. */
export function browserCheckPassed(operation: ZeropsOperation): boolean {
  return (
    operation.phase === "done" &&
    !browserCheckFailed(operation) &&
    operation.browserSummary?.unfinished !== true
  );
}

/** A later check of the same page passed: it settles this one. */
function settledLater(checks: ReadonlyArray<ZeropsOperation>, index: number): boolean {
  const page = browserCheckPage(checks[index]!);
  return checks
    .slice(index + 1)
    .some((later) => browserCheckPassed(later) && browserCheckPage(later) === page);
}

/**
 * The checks that failed and stayed failed: a failure a later check of the
 * same page passed is a retry — the Mate asked for a device the browser does
 * not know, or took the page before it was up — never the page's. A later
 * check that did not finish settles nothing.
 */
function unrecoveredCheckFailures(
  checks: ReadonlyArray<ZeropsOperation>,
): ReadonlyArray<ZeropsOperation> {
  return checks.filter((check, index) => browserCheckFailed(check) && !settledLater(checks, index));
}

/** The checks that did not finish and stayed so: a later check of the same page that passed settles one. */
export function unsettledUnfinishedChecks(
  checks: ReadonlyArray<ZeropsOperation>,
): ReadonlyArray<ZeropsOperation> {
  return checks.filter(
    (check, index) => browserCheckUnfinished(check) && !settledLater(checks, index),
  );
}

export type BrowserTakeState = "running" | "passed" | "retried" | "failed" | "unfinished";

/**
 * How a take ended, as its frame tells it — the same reading the heading and
 * the report count by: a failure a later take of the same page passed is a
 * retry, never the page's failure. A take that did not finish says so
 * whether or not a later one settled it: it alarms nobody either way, and
 * the counts take only the ones still standing.
 */
export function browserTakeState(
  check: ZeropsOperation,
  checks: ReadonlyArray<ZeropsOperation>,
): BrowserTakeState {
  if (check.phase === "running") return "running";
  if (browserCheckUnfinished(check)) return "unfinished";
  if (!browserCheckFailed(check)) return "passed";
  return unrecoveredCheckFailures(checks).includes(check) ? "failed" : "retried";
}

/** How many pages the checks looked at. */
function browserCheckViews(checks: ReadonlyArray<ZeropsOperation>): number {
  return new Set(checks.map(browserCheckPage)).size;
}

export interface BrowserStripModel {
  readonly key: string;
  readonly checks: ReadonlyArray<ZeropsOperation>;
  /** Distinct pages looked at. */
  readonly views: number;
  readonly failures: number;
  /** Checks that did not finish and no later check of their page settled. */
  readonly unfinished: number;
  readonly live: boolean;
}

/**
 * Browser checks made one after another, as the one row of the chat they
 * share: a page checked on a desktop and then on a phone is one row of takes.
 */
export function checksStrip(
  checks: ReadonlyArray<ZeropsOperation>,
  live: boolean,
): BrowserStripModel {
  return {
    key: `strip:${checks[0]!.key}`,
    checks,
    views: browserCheckViews(checks),
    failures: unrecoveredCheckFailures(checks).length,
    unfinished: unsettledUnfinishedChecks(checks).length,
    live,
  };
}

/**
 * What a row of checks came to, beside its words: the failures that stood,
 * else what passed and what did not finish — a check that never read the
 * page is never counted as one that passed. Null while one runs, and for one
 * check that passed: its words say it.
 */
export function checksVerdict(strip: BrowserStripModel): string | null {
  if (strip.checks.at(-1)?.phase === "running") return null;
  const settled = strip.checks.filter((check) => check.phase !== "running").length;
  if (strip.failures > 0) {
    return oneOrMany(strip.failures, "1 check failed", `${strip.failures} checks failed`);
  }
  if (strip.unfinished > 0) {
    if (settled === 1) return "not finished";
    const passed = settled - strip.unfinished;
    return passed === 0
      ? `${strip.unfinished} checks not finished`
      : `${passed} ${oneOrMany(passed, "check", "checks")} passed, ${strip.unfinished} not finished`;
  }
  return settled === 1 ? null : `${settled} checks passed`;
}

/** `rest`: not running where nothing is meant to run — said, never as a fault. */
type IncidentTone = "attention" | "ok" | "failed" | "rest";

export interface IncidentModel {
  readonly key: string;
  readonly hostname: string;
  /** Every state the service went through, oldest first: its history stays at its start. */
  readonly phases: ReadonlyArray<string>;
  readonly tone: IncidentTone;
  /** When the incident began: its first failure. */
  readonly appearedAt: string;
  /** What zcp held the service in place for, as the call that found it said (a stand-in). */
  readonly standIn?: { readonly for: string };
}

/** What a dev-server call found: running, not running, or nothing (still running, another kind). */
export function devServerRunning(operation: ZeropsOperation): boolean | null {
  if (operation.kind !== "devServer" || operation.phase === "running") return null;
  // A log read checks nothing about the server.
  if (devServerAction(operation) === "logs") return null;
  // A call zcp refused before reading any server found nothing; any other failure is a start that did not come up.
  if (operation.phase === "failed") return operation.refused === true ? null : false;
  if (operation.devServer?.running !== undefined) return operation.devServer.running;
  if (operation.statusWord === "Not running") return false;
  if (operation.statusWord === "Running") return true;
  const step = operation.steps[0];
  if (step === undefined) return null;
  return step.state === "done";
}

/** A selected stop says nothing against the sibling servers this same call read running. */
function hostDevServerRunning(operation: ZeropsOperation): boolean | null {
  if (operation.devServer?.servers?.some((server) => server.status === "running")) return true;
  return devServerRunning(operation);
}

function devServerFailurePhrase(operation: ZeropsOperation): string {
  const note = operation.steps[0]?.note;
  if (note && /^HTTP \d{3}$/.test(note)) return `stopped answering (${note.slice(5)})`;
  if (note && note.length > 0)
    return `not running · ${note.charAt(0).toLowerCase()}${note.slice(1)}`;
  return "not running";
}

/** The kinds that act on a service: after one of them, what was found of it before is old. */
const ACTING_KINDS: ReadonlySet<ZeropsOperation["kind"]> = new Set([
  "delete",
  "deploy",
  "devServer",
  "import",
  "manage",
  "scale",
  "standup",
]);

/**
 * The services an operation acts on: its target, or each a stand-up, an
 * import or a batch deploy names — a batch stays one call in the run's
 * entries, and every service it deploys is acted on.
 */
function actedOn(operation: ZeropsOperation): ReadonlyArray<string> {
  if (!ACTING_KINDS.has(operation.kind)) return [];
  if (
    operation.kind === "standup" ||
    operation.kind === "import" ||
    (operation.kind === "deploy" && operation.batch === true)
  ) {
    return operation.steps.map((step) => step.label);
  }
  return [operationTargetKey(operation)];
}

/**
 * What the dock under a live run's now line says of a service (K10) — one
 * rule for when it stands:
 *
 * - it appears when the latest thing done to a service is a dev-server call
 *   that found it not running (amber), or a start, a restart that failed
 *   (red);
 * - its source is that call's own finding, and nothing older: any later
 *   operation acting on the service — a deploy, a dev-server call, a
 *   stand-up, a restart — takes it down while it runs (the Mate is on it),
 *   and after it settles the dock says only what a dev-server call found
 *   since; a deploy's end leaves nothing to say until the Mate looks again;
 * - it clears once a later call finds the dev server running;
 * - the platform working on the service this moment stands it down too
 *   (`incidentsStanding`);
 * - it waits until the Mate moves on: while the finding is the record's
 *   latest line, it stands right above the now line already, and the dock
 *   would say it twice;
 * - it says the finding in words: "not running", "stopped answering (502)",
 *   "start failed".
 *
 * The run's record keeps the history (`stretchIncidents`); the dock keeps
 * only what is true now.
 */
export function standingIncidents(stretch: Stretch): IncidentModel[] {
  const latest = new Map<string, { hostname: string; operation: ZeropsOperation }>();
  for (const operation of stretchOperations(stretch)) {
    for (const hostname of actedOn(operation)) {
      if (operation.kind !== "devServer") {
        for (const [key, held] of latest) {
          if (held.hostname === hostname) latest.delete(key);
        }
      }
      const key = operation.kind === "devServer" ? devServerTargetKey(operation) : hostname;
      latest.set(key, { hostname, operation });
    }
  }
  const lineOf = (operation: ZeropsOperation) =>
    stretch.entries.findIndex(
      (entry) => entry.kind === "operation" && entry.operation.key === operation.key,
    );
  const movedOnFrom = (operation: ZeropsOperation) =>
    stretch.entries
      .slice(lineOf(operation) + 1)
      .some((entry) => !(entry.kind === "message" && entry.message.role === "reasoning"));
  return [...latest.values()].flatMap(({ hostname, operation }): IncidentModel[] => {
    if (operation.kind !== "devServer" || devServerRunning(operation) !== false) return [];
    if (devServerAction(operation) === "stop" && operation.phase === "done") return [];
    if (!movedOnFrom(operation)) return [];
    const failed = operation.phase === "failed";
    return [
      {
        key: `incident:${operation.key}`,
        hostname,
        phases: [
          failed
            ? `${devServerAction(operation) || "start"} failed`
            : devServerFailurePhrase(operation),
        ],
        tone: failed ? "failed" : "attention",
        appearedAt: lastToldAt(operation),
        ...(operation.standIn === undefined ? {} : { standIn: operation.standIn }),
      },
    ];
  });
}

/** The incidents that stand while the platform is not working on their service (`transient`). */
export function incidentsStanding(
  incidents: ReadonlyArray<IncidentModel>,
  transient: ReadonlySet<string>,
): ReadonlyArray<IncidentModel> {
  return incidents.some((incident) => transient.has(incident.hostname))
    ? incidents.filter((incident) => !transient.has(incident.hostname))
    : incidents;
}

/** What a service the platform holds nothing running on says instead of "not running", by its status. */
const AT_REST_WORDS: Partial<Record<BareServiceWord, string>> = {
  READY_TO_DEPLOY: "nothing deployed yet",
  STOPPED: "stopped",
};

/** A service as the platform and zcp state it now: its status, and what zcp holds it for, if anything. */
type ServiceNow = {
  readonly hostname: string;
  readonly status: PlatformServiceStatus;
  readonly standIn?: { readonly for: string };
};

/** Why nothing is meant to run on a service now, by its status; undefined where something is. */
function atRestWords(status: PlatformServiceStatus): string | undefined {
  const bare = bareStatus(status);
  return typeof bare === "string" ? AT_REST_WORDS[bare] : undefined;
}

/** What a stand-in is held for, in words, by what zcp names; a reason this build has no words for, as named. */
const STAND_IN_WORDS: Readonly<Record<string, string>> = {
  "pool-migrate": "moving onto dev pools",
};

function standInWords(standIn: { readonly for: string }): string {
  return STAND_IN_WORDS[standIn.for] ?? `held for ${standIn.for}`;
}

/** The services the topology lists, each with what zcp holds it for; undefined while unread. */
export function servicesWithStandIns(
  services:
    | ReadonlyArray<{ readonly hostname: string; readonly status: PlatformServiceStatus }>
    | undefined,
  standInOf: (hostname: string) => { readonly for: string } | undefined,
): ReadonlyArray<ServiceNow> | undefined {
  return services?.map(({ hostname, status }) => {
    const standIn = standInOf(hostname);
    return { hostname, status, ...(standIn === undefined ? {} : { standIn }) };
  });
}

/**
 * A dev server found not running is a fault only where something is meant to
 * run. The dock says nothing until the platform's state of the project is
 * read (`services` undefined) — never amber first — and nothing of a service
 * no longer in it. On a service the platform says holds nothing — never
 * deployed (a stand-in while services move, say) — or stopped, it reads at
 * rest and says why. A start that failed stays a failure.
 */
export function incidentsAtRest(
  incidents: ReadonlyArray<IncidentModel>,
  services: ReadonlyArray<ServiceNow> | undefined,
): ReadonlyArray<IncidentModel> {
  if (services === undefined) return [];
  return incidents.flatMap((incident) => {
    const service = services.find((one) => one.hostname === incident.hostname);
    if (service === undefined) return [];
    // A stand-in zcp holds is never a fault, whatever the platform says of it.
    const standIn = service.standIn ?? incident.standIn;
    const words =
      standIn !== undefined && incident.tone !== "ok"
        ? standInWords(standIn)
        : incident.tone === "attention"
          ? atRestWords(service.status)
          : undefined;
    return [words === undefined ? incident : { ...incident, tone: "rest", phases: [words] }];
  });
}

/**
 * The run's record of a dev server found not running, in its own words; its
 * colour says whether it still needs anyone: amber only on a service the
 * platform says is meant to run — never while its state is unread, once the
 * service is gone, or while it holds nothing or is stopped. A stand-in zcp
 * holds is never amber nor red, whatever the platform says of it.
 */
export function incidentToneNow(
  incident: IncidentModel,
  services: ReadonlyArray<ServiceNow> | undefined,
): IncidentModel {
  const service = services?.find((one) => one.hostname === incident.hostname);
  if (
    (incident.tone === "attention" || incident.tone === "failed") &&
    (service?.standIn ?? incident.standIn) !== undefined
  ) {
    return { ...incident, tone: "rest" };
  }
  if (incident.tone !== "attention") return incident;
  return service === undefined || atRestWords(service.status) !== undefined
    ? { ...incident, tone: "rest" }
    : incident;
}

/**
 * A service that stopped answering and what happened to it, as one line per
 * service and stretch — "nextstoredev · stopped answering (502) · restarted ·
 * running again" — rewritten in place as it resolves, never a card per call.
 * It starts at the first failure; a routine start on its own is no incident.
 */
export function stretchIncidents(stretch: Stretch): IncidentModel[] {
  const byHost = new Map<
    string,
    {
      hostname: string;
      phases: string[];
      tone: IncidentTone;
      appearedAt: string;
      key: string;
      standIn?: { readonly for: string };
    }
  >();
  for (const operation of stretchOperations(stretch)) {
    if (operation.kind !== "devServer") continue;
    const host = devServerTargetKey(operation);
    const running = devServerRunning(operation);
    if (devServerAction(operation) === "stop" && operation.phase === "done") {
      byHost.delete(host);
      continue;
    }
    const incident = byHost.get(host);
    if (incident === undefined) {
      if (running !== false) continue;
      byHost.set(host, {
        key: `incident:${operation.key}`,
        hostname: operationTargetKey(operation),
        phases: [devServerFailurePhrase(operation)],
        tone: "attention",
        appearedAt: lastToldAt(operation),
        ...(operation.standIn === undefined ? {} : { standIn: operation.standIn }),
      });
      continue;
    }
    if (operation.phase === "running") continue;
    if (operation.standIn !== undefined) incident.standIn = operation.standIn;
    const action = devServerAction(operation);
    if (running === true) {
      if (action === "restart") incident.phases.push("restarted");
      else if (action === "start") incident.phases.push("started");
      incident.phases.push("running again");
      incident.tone = "ok";
    } else if (running === false) {
      incident.phases.push(
        action === "status" ? "still not answering" : `${action || "start"} failed`,
      );
      incident.tone = operation.phase === "failed" ? "failed" : "attention";
    }
  }
  return [...byHost.values()].map((incident) => ({
    key: incident.key,
    hostname: incident.hostname,
    phases: dedupeAdjacent(incident.phases),
    tone: incident.tone,
    appearedAt: incident.appearedAt,
    ...(incident.standIn === undefined ? {} : { standIn: incident.standIn }),
  }));
}

function dedupeAdjacent(phases: ReadonlyArray<string>): string[] {
  return phases.filter((phase, index) => phase !== phases[index - 1]);
}

// ---------------------------------------------------------------------------
// The outcome
// ---------------------------------------------------------------------------

/** A dev server's word while it runs (`OutcomeService.word`). */
export const DEV_SERVER_RUNS = "Dev server running";

export interface OutcomeService {
  readonly hostname: string;
  /** As the run left it: running, not running, or still broken. */
  readonly tone: "ok" | "attention" | "failed";
  /** "Dev server running", "Deployed", "Healthy", "Build failing". */
  readonly word: string;
  readonly url: string | null;
  /** When the run last deployed, started or checked it: a version made after is someone else's. */
  readonly at: string;
  /** Still broken as the run left it: why, when, and what its log said last. */
  readonly failure: OutcomeFailure | null;
  /** The run's setup stood it up running main (`stagesStoodIn`): it follows main from then on. */
  readonly main?: true;
}

/** Why something is still broken: what its row says and a fix request carries (S6). */
interface OutcomeFailure {
  /** The failure's own words: "3 type errors in session.ts". */
  readonly reason: string;
  readonly at: string;
  /** The last lines of the log it left, oldest first. */
  readonly logLines: ReadonlyArray<string>;
  /** Only the person can fix it (a refused sign-in): its Mate is not asked. */
  readonly forPerson?: true;
}

/** Something the run set out to do and did not: a push, a service it could not create. */
export interface OutcomeNotDone {
  readonly key: string;
  /** What it was about: "db", "appdev". */
  readonly subject: string;
  /** "Import failed", "Push failed". */
  readonly word: string;
  readonly reason: string | null;
  /**
   * A stand-up zcp stopped before it touched anything, by zcp's code: nothing ran, so nothing
   * broke for its Mate to fix, and zcp's words are written for the agent, not the person.
   */
  readonly standupStop?: ZeropsStandupStop;
}

/**
 * What the runs after a run took over since it ended — its rows are theirs
 * now — and whether the person wrote again, which answers what waited on
 * them.
 */
export interface OutcomeLater {
  /** Services a later run deployed, started, stopped, created or removed. */
  readonly services: ReadonlyArray<string>;
  /** Crew tasks a later run worked, by number. */
  readonly tasks: ReadonlyArray<number>;
  /** Pages a later run checked, by host and path. */
  readonly pages: ReadonlyArray<string>;
  /** The same pages by the device each was seen on (`pageView`): what takes a picture over. */
  readonly views: ReadonlyArray<string>;
  /** Pictures a later run looked at, by path: the file shows what that run saw now. */
  readonly files: ReadonlyArray<string>;
  /** The Mate's designs, by folder name, a later run drew in; absent: none. */
  readonly designs?: ReadonlyArray<string>;
  readonly answered: boolean;
}

/**
 * A picture a run took or looked at: a page as its browser check took it, or
 * a file the Mate looked at — most often a screenshot it took of its own app.
 */
export type OutcomePicture =
  | {
      readonly kind: "check";
      /** The take's key. */
      readonly key: string;
      readonly src: string;
      /** The page, as the person names it: "/status". */
      readonly caption: string;
      /** The page by host and path: what a later run checking it again takes over. */
      readonly page: string;
      /** The device the check emulated, where it named one. */
      readonly device: string | null;
      /** Its check stayed failed. */
      readonly failed: boolean;
      /** Its shape, width over height, known before it loads (`browserCheckShape`). */
      readonly ratio: number;
    }
  | {
      readonly kind: "file";
      readonly key: string;
      readonly dimensions?: { readonly width: number; readonly height: number };
      /** Where the Mate's workspace keeps it. */
      readonly path: string;
      /** The file's name: "home-mobile.png". */
      readonly name: string;
      /**
       * The page of the browser look it belongs to: the browser tool's own shot, opened after
       * that look in the same turn (`turnPictures`).
       */
      readonly look?: string;
    };

export interface OutcomeModel {
  readonly key: string;
  /** The turn it reports on. */
  readonly turnKey: string;
  readonly live: ReadonlyArray<OutcomeService>;
  /** Changes that merged while it ran. */
  readonly landed: ReadonlyArray<{
    readonly key: string;
    readonly number: number;
    readonly line: string;
    readonly title: string;
  }>;
  readonly checks: {
    readonly count: number;
    readonly views: number;
    readonly failures: number;
    /** Every check, in order: the result finds each page's verdict in them. */
    readonly takes: ReadonlyArray<ZeropsOperation>;
  } | null;
  /**
   * Its pictures, in the order they were taken: each page's last screenshot
   * its checks took, and each picture the Mate looked at — each once, where
   * it was taken last.
   */
  readonly pictures: ReadonlyArray<OutcomePicture>;
  readonly created: ReadonlyArray<string>;
  readonly notDone: ReadonlyArray<OutcomeNotDone>;
  /** Steps of its plan it did not finish. */
  readonly planLeft: ReadonlyArray<string>;
  /** The changes it left for the person, each once, in the order it last touched them. */
  readonly changes: ReadonlyArray<ZeropsOperationPullRequest>;
  /** The crew task it worked, as its card named it. */
  readonly crewTask: { readonly number: number; readonly title: string } | null;
  /** What its calls came to, by kind: the effort its worked line counts (`runEffortWords`). */
  readonly activity: ReadonlyArray<OutcomeActivity>;
  readonly later: OutcomeLater;
  /** How long its run worked, as its line says: what a change it opened took to build. */
  readonly workedMs?: number;
  /** The changes whose work cards stand under it (`conversationWorkPlacement`). */
  readonly cards?: ReadonlyArray<ZeropsOperationPullRequest>;
  /** The values it asked the person for (`zerops_env action=request`): each answer is a row. */
  readonly asks?: ReadonlyArray<VaultAsk>;
  /**
   * The files its calls wrote, as the calls named them, in the order first written: a design's
   * screens among them stand under its words (`TurnDesigns`). Absent where it wrote none.
   */
  readonly wrote?: ReadonlyArray<string>;
  /**
   * The files of the Mate's designs its agent changed while it worked, however it wrote them (a
   * command, a subagent), as the server observed them (`EngineRunCard.drew`). Absent where it drew none.
   */
  readonly drew?: ReadonlyArray<DesignDrawn>;
  /**
   * When its turn ended, ISO: what a design's saved history is read against for the pages as the
   * turn left them (`pagesThen`). Absent where the turn's end is not known.
   */
  readonly endedAt?: string;
}

/**
 * A file of the Mate's designs a run's agent changed (`EngineRunCard.drew`): its design's folder
 * name, the file, and what became of it over the turn; no `how`: a turn from before its Mate told it.
 */
export interface DesignDrawn {
  readonly design: string;
  readonly file: string;
  readonly how?: "added" | "changed" | "removed";
}

function failureWords(operation: ZeropsOperation): string {
  const reason = operation.explanation?.reason ?? operation.closing ?? operation.statusWord;
  return reason.replace(/\.$/, "");
}

/** The pipeline's build steps: a deploy that failed in one of them has a build that fails. */
const BUILD_STEP_IDS: ReadonlySet<string> = new Set(["INIT_BUILD_CONTAINER", "RUN_BUILD_COMMANDS"]);

/** zcp's checks of an address: inside the project, its subdomain, its domain. */
const HTTP_CHECK_IDS: ReadonlySet<string> = new Set([
  "http_internal",
  "http_public",
  "public_domain",
]);

/**
 * A failed check that got no answer in its time: zcp's probe gives up after
 * five seconds (`probeHTTP`), and a dev server compiling its first page takes
 * longer. No answer is no word on how the service runs — an address that
 * answers a server error, or refuses, is.
 */
function unanswered(step: ZeropsOperation["steps"][number]): boolean {
  return (
    HTTP_CHECK_IDS.has(step.id) &&
    /request failed: .*(?:deadline exceeded|timeout)/iu.test(step.note ?? "")
  );
}

/**
 * The status an address check got, from its note: "403 · HTTP 403: …" as the
 * card writes it, or zcp's own "HTTP 403: …" (`probeHTTP`). Null where it got
 * none — refused, timed out.
 */
function answeredStatus(step: ZeropsOperation["steps"][number]): number | null {
  const match = /^(?:(\d{3}) · |HTTP (\d{3}))/u.exec(step.note ?? "");
  const code = match?.[1] ?? match?.[2];
  return code === undefined ? null : Number(code);
}

/**
 * A failed check that says nothing of how the service runs: its subdomain left
 * off, or a domain whose DNS points elsewhere yet — zcp's own words for both
 * (`verify_checks.go`) — or an address the running server answered short of a
 * server error. zcp probes `/` where the service declares no health path, and
 * fails a 4xx there (`probeHTTP`): an API with no home page answers it 404 (an
 * API stage read "Not healthy" with a fix to ask for, 2026-12-17), a dev
 * server's host check turns the project's own hostname away 403 (a Vite dev
 * server, 2026-10-02). An address that answers a server error, refuses or
 * gives no answer is no such check.
 */
function saysNothingOfRunning(step: ZeropsOperation["steps"][number]): boolean {
  const note = step.note ?? "";
  if (step.id === "http_public" && note.startsWith("subdomain access not enabled")) return true;
  if (step.id === "public_domain" && note.includes("DNS not pointing at Zerops yet")) return true;
  const status = HTTP_CHECK_IDS.has(step.id) ? answeredStatus(step) : null;
  return status !== null && status >= 400 && status < 500;
}

/**
 * Where a service stands after an operation, read by how it runs: a health
 * check whose every failure says nothing of how it runs found it healthy (the
 * owner, 2026-09-29: "fix the state", of a service with clean logs that read
 * "Not healthy" because its subdomain was off).
 */
function standingPhase(operation: ZeropsOperation): ZeropsOperation["phase"] {
  if (operation.kind !== "verify" || operation.phase !== "failed") return operation.phase;
  const failed = operation.steps.filter((step) => step.state === "failed");
  return failed.length > 0 && failed.every(saysNothingOfRunning) ? "done" : operation.phase;
}

/**
 * A failed check that says nothing against a dev server the run found
 * running: each failure went unanswered, or says nothing of how it runs. An
 * address that answers a server error, or refuses, does.
 */
function saysNothingAgainstDevServer(operation: ZeropsOperation): boolean {
  if (operation.kind !== "verify") return false;
  const failed = operation.steps.filter((step) => step.state === "failed");
  return (
    failed.length > 0 && failed.every((step) => unanswered(step) || saysNothingOfRunning(step))
  );
}

/** The dev-server calls that bring one up. */
const STARTS_DEV_SERVER: ReadonlySet<string> = new Set(["start", "restart"]);

/**
 * A service a failure left broken, in a few words: where it broke, not the call's status word.
 * "Build" only where the build was the step that failed: a failed call that named no phase marks
 * every step failed, and it never reached the build.
 */
function brokenWord(operation: ZeropsOperation): string {
  if (operation.kind === "verify") return "Not healthy";
  if (operation.kind === "devServer") return "Dev server not running";
  if (operation.statusWord === DEPLOY_CANCELLED) return "Deploy cancelled";
  const failed = operation.steps.filter((step) => step.state === "failed");
  return failed.length === 1 && BUILD_STEP_IDS.has(failed[0]!.id)
    ? "Build failing"
    : "Deploy failed";
}

/**
 * A deploy nothing confirmed: its call ended on the agent's client, not in
 * zcp, or its build could not be read. The build may have landed; no fix is asked.
 */
const DEPLOY_UNCONFIRMED = "Deploy unconfirmed";

/**
 * A wait on a service (`zerops_process service=…`) that returned the processes it followed: every
 * one finished settles a deploy nothing confirmed as deployed, one that failed as failed, in the
 * platform's reason. A wait still running settles nothing.
 */
function waitedOn(operation: ZeropsOperation): boolean {
  return operation.target !== undefined && operation.phase === "done" && operation.steps.length > 0;
}

/** Its end; a deploy zcp answered before its end names none, so its call's return stands for it. */
function lastToldAt(times: {
  readonly anchorAt: string;
  readonly returnedAt?: string;
  readonly settledAt?: string;
}): string {
  return times.settledAt ?? times.returnedAt ?? times.anchorAt;
}

function failureOf(operation: ZeropsOperation): OutcomeFailure {
  return {
    reason: failureWords(operation),
    at: lastToldAt(operation),
    logLines: operation.explanation?.logTail ?? [],
    ...(operation.explanation?.forPerson === true ? { forPerson: true as const } : {}),
  };
}

/** What did not go through, by what it set out to do. */
const NOT_DONE_WORD: Partial<Record<ZeropsOperation["kind"], string>> = {
  deploy: "Push failed",
  import: "Import failed",
  delete: "Removal failed",
  subdomain: "Subdomain failed",
  mount: "Mount failed",
  scale: "Scaling failed",
  env: "Settings change failed",
  bootstrap: "Setup failed",
};

const NOTHING_LATER: OutcomeLater = {
  services: [],
  tasks: [],
  pages: [],
  views: [],
  files: [],
  answered: false,
};

/** The services a settled operation takes over: deployed, started, stopped, created or removed. */
function takenServices(operation: ZeropsOperation): string[] {
  if (operation.phase === "running") return [];
  switch (operation.kind) {
    case "deploy":
      return isGitPushOnly(operation) ? [] : [operationTargetKey(operation)];
    case "devServer":
      return ["start", "restart", "stop"].includes(devServerAction(operation))
        ? [operationTargetKey(operation)]
        : [];
    case "import":
    case "delete":
      return operation.phase === "done" ? servicesNamed(operation.subject) : [];
    default:
      return [];
  }
}

/** The crew task a turn worked: the one its card names — "#12 Camera rig · from you". */
function crewTaskOf(turn: ConversationTurn): { number: number; title: string } | null {
  const typed = turn.span.opener?.message.crewCard;
  if (typed !== undefined)
    return typed.number === null ? null : { number: typed.number, title: typed.title };
  const card = turn.span.opener === null ? null : readCrewCard(turn.span.opener.message.text);
  const match = card === null ? null : /^#(\d+)\s+(.+?)(?:\s+·\s+[^·]*)?$/u.exec(card.title);
  return match === null ? null : { number: Number(match[1]), title: match[2]!.trim() };
}

/** What one run took over, read off its settled work: the same run is asked by every run before it. */
interface TurnClaims {
  readonly services: ReadonlyArray<string>;
  readonly changes: ReadonlyArray<string>;
  readonly pages: ReadonlyArray<string>;
  readonly views: ReadonlyArray<string>;
  readonly files: ReadonlyArray<string>;
  readonly task: number | null;
  /** The person wrote it: not a command, not the server resuming after a limit. */
  readonly answers: boolean;
}

const claimsByTurn = new WeakMap<ConversationTurn, TurnClaims>();

export const turnChangeKey = (change: ZeropsOperationPullRequest) => `#${change.number}`;

/**
 * The changes a turn left for the person, in the order it left them: each its settled pushes
 * landed through, and each change zcp's handover named (`handedChangeOfCall`).
 */
function turnChanges(turn: ConversationTurn): ReadonlyArray<ZeropsOperationPullRequest> {
  const changes = turn.stretches
    .flatMap((stretch) => stretch.entries)
    .flatMap((entry) => {
      if (entry.kind === "operation")
        return splitBatchDeploy(entry.operation).flatMap((operation) =>
          operation.phase !== "running" && operation.pullRequest !== undefined
            ? [operation.pullRequest]
            : [],
        );
      if (entry.kind !== "generic-call") return [];
      const handed = handedChangeOfCall({
        toolName: entry.entry.label,
        input: entry.entry.toolInput,
        completed: entry.entry.toolLifecycleStatus === "completed",
        resultText: entry.entry.detail,
      });
      return handed === null ? [] : [handed];
    });
  const byKey = new Map<string, ZeropsOperationPullRequest>();
  for (const change of changes) {
    const key = turnChangeKey(change);
    byKey.delete(key);
    byKey.set(key, change);
  }
  return [...byKey.values()];
}

/** The Drafts a turn's zcp calls were refused on: what it was at when they failed. */
function turnRefusedDrafts(turn: ConversationTurn): ReadonlyArray<LeftDraft> {
  return turn.stretches
    .flatMap((stretch) => stretch.entries)
    .flatMap((entry) => {
      const work = entry.kind === "operation" ? entry.operation.changeRefused?.work : undefined;
      return work === undefined ? [] : [work];
    });
}

function turnClaims(turn: ConversationTurn): TurnClaims {
  const known = claimsByTurn.get(turn);
  if (known !== undefined) return known;
  const services: string[] = [];
  const changes = turnChanges(turn).map(turnChangeKey);
  const pages: string[] = [];
  const views: string[] = [];
  for (const operation of turn.stretches.flatMap(stretchOperations).flatMap(splitBatchDeploy)) {
    if (operation.phase === "running") continue;
    services.push(...takenServices(operation));
    if (operation.kind === "browser") {
      pages.push(browserCheckPage(operation));
      views.push(pageView(browserCheckPage(operation), operation.deviceName ?? null));
    }
  }
  const files = turn.stretches
    .flatMap((stretch) => stretch.entries)
    .flatMap((entry) => {
      if (entry.kind !== "work" && entry.kind !== "generic-call") return [];
      const path = pictureSeen(entry.entry);
      return path === null ? [] : [path];
    });
  const opener = turn.span.opener;
  const claims: TurnClaims = {
    services,
    changes,
    pages,
    views,
    files,
    task: crewTaskOf(turn)?.number ?? null,
    answers:
      opener !== null &&
      !isResumePrompt(opener.message.text) &&
      !isCrewReport(opener.message.text) &&
      !isCommandMessage(opener),
  };
  claimsByTurn.set(turn, claims);
  return claims;
}

/** What the runs after one took over, and whether the person wrote since. */
function laterClaims(
  turns: ReadonlyArray<ConversationTurn>,
  /** What the server saw later runs draw (`EngineRunCard.drew`). */
  laterDrew: ReadonlyArray<DesignDrawn> = [],
): OutcomeLater {
  if (turns.length === 0) return NOTHING_LATER;
  const designs = new Set(designsDrawnIn([], laterDrew));
  const services = new Set<string>();
  const tasks = new Set<number>();
  const pages = new Set<string>();
  const views = new Set<string>();
  const files = new Set<string>();
  let answered = false;
  for (const turn of turns) {
    const claims = turnClaims(turn);
    for (const host of claims.services) services.add(host);
    for (const page of claims.pages) pages.add(page);
    for (const view of claims.views) views.add(view);
    for (const file of claims.files) files.add(file);
    for (const design of designsDrawnIn(wroteOf(turn).wrote ?? [])) designs.add(design);
    if (claims.task !== null) tasks.add(claims.task);
    answered ||= claims.answers;
  }
  return {
    services: [...services],
    tasks: [...tasks],
    pages: [...pages],
    views: [...views],
    files: [...files],
    ...(designs.size === 0 ? {} : { designs: [...designs] }),
    answered,
  };
}

/**
 * Where the conversation's work cards stand (`placeWork`): the changes each turn's card carries,
 * by turn, where their work began, and the turn that holds the card of work with no Draft yet.
 */
export function conversationWorkPlacement(
  turns: ReadonlyArray<ConversationTurn>,
  /** Whether the turn changed files: the edits its effort counts, whichever driver ran it. */
  changedFiles: (turn: ConversationTurn) => boolean,
  /**
   * The turn's card (`EngineRunCard`): while it works or waits on the person, what its own runs
   * are about of what its conversation works on as its row says; once over, the Drafts the server says its runs
   * were about and those its helpers left.
   */
  cardOf: (turn: ConversationTurn) =>
    | {
        readonly workingOn?: ReadonlyArray<TurnDraft>;
        readonly about?: ReadonlyArray<TurnDraft>;
        readonly helpersLeft?: ReadonlyArray<LeftDraft>;
      }
    | undefined,
  /**
   * The application the conversation's Mate is in: a call that names none (a push) left a Draft
   * of it. None while it is unread: such a call names no Draft on the head.
   */
  appId: string | undefined,
): {
  readonly cards: ReadonlyMap<string, ReadonlyArray<ZeropsOperationPullRequest>>;
  /** For each turn holding cards, the turn the earliest of their works began: what they took. */
  readonly since: ReadonlyMap<string, string>;
  readonly draftless: string | null;
  /**
   * The Drafts each turn names on its head, each once: what it is known to have worked on, which a
   * Draft merged or dropped meanwhile never changes. While it works or waits on the person, its
   * own share of what every Draft's card reads (`EngineRunCard.workingOn`: its runs at work are
   * about them): a message aimed at one names it from its first second, a free one beside another
   * turn's running work names none, nor does one that handed a Draft over before it waits. Once
   * over, what its runs were about, then each change it and its helpers left (a Draft, a setup
   * change), in the order they left them, then each Draft its calls were refused on. A turn naming none is absent:
   * what it works on is not known, and no Draft is guessed for it.
   */
  readonly drafts: ReadonlyMap<string, ReadonlyArray<TurnDraft>>;
} {
  const left = turns.map((turn) => turnChanges(turn));
  const drafts = new Map<string, ReadonlyArray<TurnDraft>>();
  // A Draft a call left, in the application it named, else in the Mate's.
  const inApp = (draft: LeftDraft) => {
    const app = draft.appId ?? appId;
    return app === undefined ? [] : [{ appId: app, number: draft.number }];
  };
  turns.forEach((turn, index) => {
    const card = cardOf(turn);
    const subject =
      card?.workingOn !== undefined
        ? turnSubject(card.workingOn)
        : turnSubject([
            ...(card?.about ?? []),
            ...left[index]!.flatMap(inApp),
            ...(card?.helpersLeft ?? []).flatMap(inApp),
            ...turnRefusedDrafts(turn).flatMap(inApp),
          ]);
    if (subject.length > 0) drafts.set(turn.key, subject);
  });
  const placed = placeWork(
    turns.map((turn, index) => ({
      key: turn.key,
      changedFiles: changedFiles(turn),
      // A task's brief, delivered, opens its chapter: the task's work begins in its turns.
      opensTask:
        turn.span.opener?.message.task !== undefined && turn.span.opener.message.queued !== true,
      left: left[index]!.map(turnChangeKey),
      setup: left[index]!.filter((change) => change.setup === true).map(turnChangeKey),
    })),
  );
  const pulls = new Map(left.flat().map((pull) => [turnChangeKey(pull), pull] as const));
  const cards = new Map<string, ZeropsOperationPullRequest[]>();
  const since = new Map<string, string>();
  const order = new Map(turns.map((turn, index) => [turn.key, index] as const));
  for (const [key, turnKey] of placed.changes) {
    const pull = pulls.get(key);
    if (pull === undefined) continue;
    cards.set(turnKey, [...(cards.get(turnKey) ?? []), pull]);
    const began = placed.began.get(key) ?? turnKey;
    const held = since.get(turnKey);
    if (held === undefined || order.get(began)! < order.get(held)!) since.set(turnKey, began);
  }
  return { cards, since, draftless: placed.draftless, drafts };
}

/** The steps its plan still had open when the run ended: its last plan's. */
function planLeftOf(turn: ConversationTurn): string[] {
  const plan = turn.stretches
    .flatMap((stretch) => stretch.entries)
    .findLast((entry) => entry.kind === "turn-plan");
  return plan?.kind === "turn-plan"
    ? plan.turnPlan.plan.steps.flatMap((step) => (step.status === "completed" ? [] : [step.step]))
    : [];
}

/** A file's name, whatever separates its path. */
function fileName(path: string): string {
  return path.split(/[\\/]/u).findLast((part) => part.length > 0) ?? path;
}

/**
 * A shot the browser tool keeps itself: agent-browser's own folder, or the file zcp's browser
 * tool has it write. A check's record carries no file name, so a picture is tied to its look by
 * this folder and by coming after it.
 */
const BROWSER_SHOT =
  /(?:[\\/]\.agent-browser[\\/]tmp[\\/]screenshots[\\/][^\\/]+|(?:^|[\\/])zcp-browser-screenshot-[^\\/]*)$/u;

/** The page of the last browser look that settled by `at`. */
function lookBefore(
  looks: ReadonlyArray<{ readonly at: number | null; readonly page: string }>,
  at: number,
): string | null {
  let last: { readonly at: number; readonly page: string } | null = null;
  for (const look of looks) {
    if (look.at === null || look.at > at || (last !== null && look.at < last.at)) continue;
    last = { at: look.at, page: look.page };
  }
  return last?.page ?? null;
}

/**
 * The pictures a turn took and looked at, in the order they were taken — a
 * check's when it came back, a look's when the Mate saw it: each page's last
 * take with a picture on each device, and each file the Mate looked at. A picture taken
 * again — the same file, the same pixels — stands once, where it was taken
 * last. A look at a page the turn published is none: the page itself stands
 * whole above its answer.
 */
function turnPictures(
  turn: ConversationTurn,
  checks: ReadonlyArray<ZeropsOperation>,
): OutcomePicture[] {
  const entries = turn.stretches.flatMap((stretch) => stretch.entries);
  const published = new Set(
    entries.flatMap((entry) => {
      if (entry.kind !== "work" && entry.kind !== "generic-call") return [];
      if (entry.entry.publishedPage === undefined) return [];
      const file = publishedPageFile(entry.entry.detail);
      return file === null ? [] : [file];
    }),
  );
  const taken: Array<{
    readonly same: string;
    readonly at: number;
    readonly picture: OutcomePicture;
  }> = [];
  // Each page's last take on each device: a page seen on a desktop and on a
  // phone is two pictures.
  const lastByPage = new Map<string, ZeropsOperation>();
  for (const check of checks) {
    if (check.screenshot === undefined) continue;
    if (checksPublishedPage(check, published)) continue;
    lastByPage.set(pageView(browserCheckPage(check), check.deviceName ?? null), check);
  }
  for (const check of lastByPage.values()) {
    const src = check.screenshot!.src;
    taken.push({
      same: `src:${src}`,
      at: parseMs(check.settledAt ?? check.anchorAt) ?? 0,
      picture: {
        kind: "check",
        key: check.key,
        src,
        caption: browserCheckCaption(check),
        page: browserCheckPage(check),
        device: check.deviceName ?? null,
        failed: browserTakeState(check, checks) === "failed",
        ratio: browserCheckShape(check),
      },
    });
  }
  const looks = checks.map((check) => ({
    at: parseMs(check.settledAt ?? check.anchorAt),
    page: browserCheckPage(check),
  }));
  for (const entry of entries) {
    if (entry.kind !== "work" && entry.kind !== "generic-call") continue;
    const path = pictureSeen(entry.entry);
    if (path === null) continue;
    const at = parseMs(entry.entry.updatedAt ?? entry.entry.createdAt) ?? 0;
    const look = BROWSER_SHOT.test(path) ? lookBefore(looks, at) : null;
    taken.push({
      same: `path:${path}`,
      at,
      picture: {
        kind: "file",
        key: `file:${path}`,
        path,
        name: entry.entry.viewedImageName ?? fileName(entry.entry.callInput?.filePath ?? path),
        ...(entry.entry.viewedImageDimensions
          ? { dimensions: entry.entry.viewedImageDimensions }
          : {}),
        ...(look === null ? {} : { look }),
      },
    });
  }
  const last = new Map<string, (typeof taken)[number]>();
  for (const item of taken) {
    const known = last.get(item.same);
    if (known === undefined || item.at >= known.at) last.set(item.same, item);
  }
  return [...last.values()]
    .toSorted((left, right) => left.at - right.at)
    .map((item) => item.picture);
}

/** The turns after the one keyed `turnKey`: what its outcome follows. */
export function turnsAfter(
  structure: Pick<ConversationStructure, "turns">,
  turnKey: string,
): ReadonlyArray<ConversationTurn> {
  const index = structure.turns.findIndex((turn) => turn.key === turnKey);
  return index < 0 ? [] : structure.turns.slice(index + 1);
}

/**
 * What a settled turn left, each fact once: the services it left running or
 * broken — as the run left them, never a failure it came back from (the
 * owner, 2026-09-29: "it doesn't make sense to keep log of things that were
 * fixed later") — the changes that landed, the checks and the pictures it
 * took and looked at, what it created, what it could not do, and what its
 * calls came to. Built only from what the turn already carries — null when it
 * did nothing.
 */
export function deriveOutcome(input: {
  readonly turn: ConversationTurn;
  readonly landed: ReadonlyArray<ChangeNoticeEntry>;
  /** What its calls came to: its runs' summaries counted (`engineCardEffort`). */
  readonly activity?: ReadonlyArray<OutcomeActivity>;
  /** The conversation's turns after it (`turnsAfter`): what they took over since. */
  readonly later?: ReadonlyArray<ConversationTurn>;
  /** The conversation's turns whose setup stood a stage up, in it or in a later turn. */
  readonly stoodBy: ReadonlyArray<ConversationTurn>;
  /** The changes whose work cards stand at it (`conversationWorkPlacement`). */
  readonly cards?: ReadonlyArray<ZeropsOperationPullRequest> | undefined;
  /**
   * Its work is not all held (an engine run read for its closed card alone): its effort is
   * counted elsewhere (`withPagedEffort`), so it has an outcome however little is held.
   */
  readonly unheld?: boolean;
  /** What its runs drew in the Mate's designs (`EngineRunCard.drew`). */
  readonly drew?: ReadonlyArray<DesignDrawn>;
  /** What the runs after it drew (`EngineRunCard.drew` of `later`'s cards). */
  readonly laterDrew?: ReadonlyArray<DesignDrawn>;
}): OutcomeModel | null {
  const { turn } = input;
  // A run the limit refused before it did anything has no outcome; one whose work is not held
  // (a reload holds only its words, here the refusal) did work all the same.
  if (turn.live || (turn.limitOnly && input.unheld !== true)) return null;
  // What a setup stood up belongs to the turn zcp's answer came in, and any check of it is later.
  const window = { fromMs: parseMs(turn.ranFrom) ?? turn.startMs ?? -Infinity, toMs: turn.endMs };
  const setups = input.stoodBy.flatMap((each) => each.stretches).flatMap(stretchOperations);
  const stood = setups.flatMap((setup) =>
    stagesStoodIn(setup, window).map((stage) => ({ setup, stage })),
  );
  const standing = (serves: "main" | "placeholder") =>
    stood.flatMap(({ stage }) => (stage.serves === serves ? [stage.hostname] : []));
  const operations = [
    ...stood.flatMap(({ setup, stage }) =>
      stage.serves === "main" ? [stoodDeploy(setup, stage)] : [],
    ),
    ...turn.stretches.flatMap(stretchOperations).flatMap(splitBatchDeploy).flatMap(splitStandup),
  ];
  const settled = operations.filter((operation) => operation.phase !== "running");
  // A stage that shows zcp's own "not built yet" page runs nothing of the person's: a check that
  // the page answers makes it no result.
  const placeholders = new Set(standing("placeholder"));

  const services = new Map<string, OutcomeService>();
  // Services whose latest dev-server call found the dev server running: a
  // check after it that got no answer in its time leaves it there (the
  // stand-up of 2026-10-02: both dev servers started, the check after timed
  // out on their first pages, both answered 200 a minute later).
  const devServerRuns = new Set<string>();
  // Services whose dev server the run started, or found running: only there is one that does not
  // run at the end something the run came to.
  const devServerWasUp = new Set<string>();
  for (const operation of settled) {
    if (
      operation.kind !== "deploy" &&
      operation.kind !== "verify" &&
      operation.kind !== "devServer" &&
      operation.kind !== "process"
    )
      continue;
    // A git push says nothing of the service: the build after it, if any, does.
    if (isGitPushOnly(operation)) continue;
    const host = operationTargetKey(operation);
    if (operation.kind === "deploy") placeholders.delete(host);
    if (placeholders.has(host)) continue;
    const known = services.get(host);
    if (operation.kind === "process") {
      if (known?.word !== DEPLOY_UNCONFIRMED || !waitedOn(operation)) continue;
      const at = lastToldAt(operation);
      const failed = operation.steps.find((step) => step.state === "failed");
      if (failed !== undefined) {
        services.set(host, {
          ...known,
          tone: "failed",
          word: "Deploy failed",
          at,
          failure: {
            reason: (failed.note ?? `${failed.label} failed`).replace(/\.$/u, ""),
            at,
            logLines: [],
          },
        });
      } else if (operation.steps.every((step) => step.state === "done")) {
        services.set(host, { ...known, tone: "ok", word: "Deployed", at });
      }
      continue;
    }
    const serverAction = operation.kind === "devServer" ? devServerAction(operation) : null;
    // A call that found nothing of the server (a log read) leaves it as the run had it.
    const found = operation.kind === "devServer" ? hostDevServerRunning(operation) : null;
    if (found === true || (serverAction !== null && STARTS_DEV_SERVER.has(serverAction)))
      devServerWasUp.add(host);
    if (found === true) devServerRuns.add(host);
    else if (found === false) devServerRuns.delete(host);
    // A deploy replaces what ran: the dev server found before it is not what runs now.
    if (operation.kind === "deploy" && operation.phase === "done") devServerRuns.delete(host);
    const phase = standingPhase(operation);
    if (phase === "failed" && devServerRuns.has(host) && saysNothingAgainstDevServer(operation))
      continue;
    if (phase === "failed") {
      services.set(host, {
        hostname: host,
        tone: "failed",
        word: brokenWord(operation),
        url: known?.url ?? null,
        at: lastToldAt(operation),
        failure: operation.statusWord === DEPLOY_CANCELLED ? null : failureOf(operation),
      });
      continue;
    }
    if (operation.kind === "deploy" && phase === "uncertain") {
      services.set(host, {
        hostname: host,
        tone: "attention",
        word: DEPLOY_UNCONFIRMED,
        url: null,
        at: lastToldAt(operation),
        failure: null,
      });
      continue;
    }
    if (phase !== "done") continue;
    const url = operation.links[0]?.url ?? known?.url ?? null;
    if (operation.kind === "devServer") {
      // Stopped on purpose, it no longer runs because of the run.
      if (serverAction === "stop" && hostDevServerRunning(operation) !== true) {
        if (known?.word.startsWith("Dev server") === true) services.delete(host);
        continue;
      }
      if (
        found === null ||
        // A look at a dev server the run never had up: another may serve there, started by hand.
        (!found && !devServerWasUp.has(host)) ||
        (known?.tone === "ok" &&
          operation.statusWord === "Running" &&
          !known.word.startsWith("Dev server"))
      ) {
        continue;
      }
      const running = found;
      services.set(host, {
        hostname: host,
        tone: running ? "ok" : "attention",
        word: running ? DEV_SERVER_RUNS : "Dev server not running",
        url,
        at: lastToldAt(operation),
        failure: null,
      });
      continue;
    }
    services.set(host, {
      hostname: host,
      tone: "ok",
      word: operation.kind === "verify" ? "Healthy" : "Deployed",
      url,
      at: lastToldAt(operation),
      failure: null,
    });
  }

  for (const host of standing("main")) {
    const service = services.get(host);
    if (service !== undefined) services.set(host, { ...service, main: true });
  }
  // Main's stage already stands under the answer that brought the code in: a later turn that only
  // checked it, and found it well, left nothing new there (Hana, 12-22: one import, two tiles).
  const deployed = new Set(
    settled.flatMap((operation) =>
      operation.kind === "deploy" ? [operationTargetKey(operation)] : [],
    ),
  );
  for (const { hostname, serves } of setups.flatMap((setup) =>
    stagesStoodIn(setup, { fromMs: -Infinity, toMs: window.fromMs }),
  )) {
    if (serves === "main" && services.get(hostname)?.tone === "ok" && !deployed.has(hostname))
      services.delete(hostname);
  }

  const checks = settled.filter((operation) => operation.kind === "browser");
  const created = settled.flatMap((operation) =>
    operation.kind === "import" && operation.phase === "done" ? [operation.subject] : [],
  );
  // What the turn set out to do and did not: a push, a service it could not
  // create, remove or change. A call that failed on the way (the "error"
  // kind — a workflow asked for a service that is not there) is a stumble
  // the log keeps, never an outcome: the run went on past it. So is a value
  // zcp refused to ask the person for (a name it keeps for itself): nothing
  // was asked, and nothing waits on the person; and a request it could not close, whose card still waits.
  const notDone = unrecoveredFailures(settled)
    .filter(
      (operation) =>
        operation.envChange?.action !== "request" &&
        operation.envChange?.action !== "withdraw" &&
        (operation.kind !== "deploy" || isGitPushOnly(operation)) &&
        operation.kind !== "verify" &&
        operation.kind !== "devServer" &&
        operation.kind !== "browser" &&
        operation.kind !== "error" &&
        !isReadOperationKind(operation.kind),
    )
    .map((operation): OutcomeNotDone => ({
      key: operation.key,
      subject: operation.subject,
      word: NOT_DONE_WORD[operation.kind] ?? operation.statusWord,
      reason:
        operation.explanation?.reason.replace(/\.$/, "") ??
        operation.closing?.replace(/\.$/, "") ??
        null,
      ...(operation.standupStop === undefined ? {} : { standupStop: operation.standupStop }),
    }));

  const outcome: OutcomeModel = {
    key: `outcome:${turn.key}`,
    turnKey: turn.key,
    live: [...services.values()],
    landed: input.landed.map(({ event: { key, changeRef } }) => ({
      key,
      number: changeRef.number,
      line: `#${changeRef.number}`,
      title: changeRef.title,
    })),
    checks:
      checks.length > 0
        ? {
            count: checks.length,
            views: browserCheckViews(checks),
            failures: unrecoveredCheckFailures(checks).length,
            takes: checks,
          }
        : null,
    pictures: turnPictures(turn, checks),
    created,
    notDone,
    planLeft: planLeftOf(turn),
    changes: turnChanges(turn),
    crewTask: crewTaskOf(turn),
    activity: input.activity ?? [],
    later: laterClaims(input.later ?? [], input.laterDrew),
    ...(input.cards === undefined || input.cards.length === 0 ? {} : { cards: input.cards }),
    ...asksOf(settled),
    ...wroteOf(turn),
    ...(input.drew === undefined || input.drew.length === 0 ? {} : { drew: input.drew }),
    ...(Number.isFinite(turn.endMs) ? { endedAt: new Date(turn.endMs).toISOString() } : {}),
  };
  return outcome.activity.length === 0 && !outcomeDraws(outcome) && input.unheld !== true
    ? null
    : outcome;
}

/**
 * Whether a run's outcome draws anything under its line. What its calls came
 * to is said on the line itself (`runEffortWords`), so an outcome of that
 * alone draws nothing, and its card holds its line alone.
 */
/** The files a run's calls wrote, once each, on its outcome only when it wrote any. */
function wroteOf(turn: ConversationTurn): Pick<OutcomeModel, "wrote"> {
  const wrote = [
    ...new Set(
      turn.stretches
        .flatMap((stretch) => stretch.entries)
        .flatMap((entry) =>
          (entry.kind === "work" || entry.kind === "generic-call") &&
          entry.entry.toolLifecycleStatus !== "failed"
            ? (entry.entry.changedFiles ?? [])
            : [],
        ),
    ),
  ];
  return wrote.length === 0 ? {} : { wrote };
}

/** The values a run asked the person for, on its outcome only when it asked for any. */
function asksOf(operations: ReadonlyArray<ZeropsOperation>): Pick<OutcomeModel, "asks"> {
  const asks = operations.flatMap((operation) => vaultAskOf(operation) ?? []);
  return asks.length === 0 ? {} : { asks };
}

export function outcomeDraws(outcome: OutcomeModel): boolean {
  return (
    outcome.live.length > 0 ||
    outcome.landed.length > 0 ||
    outcome.checks !== null ||
    outcome.pictures.length > 0 ||
    outcome.created.length > 0 ||
    outcome.notDone.length > 0 ||
    outcome.planLeft.length > 0 ||
    outcome.changes.length > 0 ||
    (outcome.cards?.length ?? 0) > 0 ||
    outcome.crewTask !== null ||
    (outcome.asks?.length ?? 0) > 0 ||
    // Screens of the Mate's designs it drew stand under its words (`TurnDesigns`).
    touchesDesigns(outcome.wrote ?? [], [], outcome.drew)
  );
}

// ---------------------------------------------------------------------------
// Receipts
// ---------------------------------------------------------------------------

const NO_TURNS: ReadonlySet<string> = new Set();

/**
 * The runs a person's messages started that came: the latest turn's and every one a message
 * before it names. Only an engine Mate's message names its run; a run waiting in the queue comes
 * after the latest turn, so it is not among them.
 */
export function turnsThatCame(
  entries: ReadonlyArray<TimelineEntry>,
  latestTurn: { readonly turnId: string } | null,
): ReadonlySet<string> {
  if (latestTurn === null) return NO_TURNS;
  const named = entries.flatMap((entry) =>
    entry.kind === "message" && entry.message.role === "user" && entry.message.turnId != null
      ? [entry.message.turnId as string]
      : [],
  );
  const latestAt = named.lastIndexOf(latestTurn.turnId);
  return latestAt === -1 ? NO_TURNS : new Set(named.slice(0, latestAt + 1));
}

/**
 * Whether the Mate has read a message. The one that began a run is read once
 * the server has begun it: the run is the Mate reading it, however long it
 * thinks before a word shows. One sent into a running turn is read at the
 * Mate's model takes it (`takenAt`, the engine's word); while its turn runs without that word it
 * is only sent, and once the turn ended without it nothing says whether it was read: what came
 * after it in the turn is order, not the Mate reading it. One no run took, with a run
 * after it, says nothing: the Mate moved on without it, and "not read yet"
 * would promise a next step that never comes. One whose own run came (`turnsThatCame`) was
 * read, however that run ended — a Stop before a word draws no turn, yet the Mate had it.
 * One still in the engine's queue waits for its own run, whatever the agent: the work after it is
 * the turn it waits behind, never the Mate reading it.
 */
export function messageReceipt(
  message: ChatMessage,
  structure: ConversationStructure,
  index: number,
  came: ReadonlySet<string> = NO_TURNS,
): "sent" | "seen" | "queued" | null {
  if (message.queued === true) return "queued";
  const stretch = structure.stretchByIndex.get(index);
  if (stretch === undefined) {
    if (structure.turns.some((turn) => (turn.stretches[0]?.anchorIndex ?? -1) > index)) return null;
    return message.turnId != null && came.has(message.turnId) ? "seen" : "sent";
  }
  if (!stretch.aside && stretch.turnId !== null) return "seen";
  const turn = structure.turns.find((candidate) => candidate.key === stretch.turnKey);
  if (turn === undefined) return "sent";
  if (message.takenAt !== undefined) return "seen";
  return turn.live ? "sent" : null;
}
