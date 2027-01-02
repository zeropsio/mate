/**
 * An engine conversation as today's view reads a conversation: the engine's records projected
 * onto the thread the timeline, the composer and the approval panels already draw
 * (`OrchestrationThread`), and its rows onto the thread shells the menu draws. Records arrive
 * ready to draw; this only renames — the person's items are user messages under the id their send
 * was given (so a pending bubble is the same row), notes are the agent's messages, requests are
 * the asks the panels answer, calls are tool steps, the latest run is the latest turn.
 *
 * The view lane replaces this with timeline rows read straight from the records.
 *
 * @module data/projections/mateEngine
 */
import {
  CREW_SEAM_ACTIVITY_KIND,
  MATE_TASKS_CONVERSATION_ID,
  MessageId,
  PROVIDER_DISPLAY_NAMES,
  queuedBehind,
  STEP_ITEM_KINDS,
  TurnId,
  WORK_ALIVE,
  type ChatAttachment,
  type ConversationRow,
  type ConversationStands,
  type CrewCard,
  type MateMessageFrom,
  type NoteFilm,
  type NotePicture,
  type MateMessageItem,
  type MateTaskMessage,
  type CrewTakeRefused,
  type MateTaskSource,
  type MessageAbout,
  type CrewSeam,
  type ConversationHeader,
  type Item,
  type MessageWait,
  type ItemFrom,
  type OrchestrationLatestTurn,
  type OrchestrationMessage,
  type OrchestrationSession,
  type OrchestrationShellSnapshot,
  type OrchestrationThread,
  type OrchestrationThreadActivity,
  type OrchestrationThreadShell,
  type PersonAttachment,
  type Principal,
  type Request,
  type RequestAsk,
  type RuntimeMode,
  type ThreadCrewOrigin,
  DRAFT_MERGED_WAKE,
  SIGNED_IN_WAKE,
  type DrewHow,
  drewThen,
  type RunDraft,
  type RunRecord,
  isCardAsk,
  sameRunDraft,
  type ThreadMessagePreview,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";

import {
  EMPTY_ENVIRONMENT_THREAD_STATE,
  type EnvironmentThreadPageState,
  type EnvironmentThreadState,
} from "../../state/threadState.ts";
import type { EnvironmentShellState } from "../adapters/mateShellReplay.ts";
import {
  engineConversationId,
  engineConversationScopes,
  engineEarlierScope,
  engineFactId,
  engineRowsKey,
  type EngineConversationKey,
  type EngineFact,
} from "../families/mateEngine.ts";
import type { ProjectionReads, Projection } from "../store.ts";
import type { EngineWordsBack } from "./mate/index.ts";
import { crewSeamWords, crewSessionWord } from "../../zerops/crew/phrases.ts";
import {
  mateMessageAskedLine,
  mateMessageWordsOf,
  readMateMessageSent,
  type MateMessageSent,
} from "../../zerops/model/mateMessage.ts";
import { collectZeropsCalls } from "../../zerops/model/calls.ts";
import { draftLeftByCall, type LeftDraft } from "../../zerops/model/handedChange.ts";
import {
  conversationAtWork,
  conversationRunsOn,
  pausedOn,
  turnSubject,
  workingOn,
  type TurnDraft,
} from "../../zerops/work/turnSubject.ts";
import { rowStands, standsKind } from "@t3tools/shared/conversationKind";
import { asksPerson } from "@t3tools/shared/threadStatus";
import type { EngineShellWords } from "../../state/models.ts";
import { rowInterruption } from "./mate/agentActivity.ts";
import { placedMateName } from "./mate/mateName.ts";
import { agentNameOf } from "@t3tools/shared/threadStatus";
import { sameValue } from "./equal.ts";
import { liveRunActivity } from "../liveRunActivity.ts";
import { requestKindFromRequestType } from "../../pendingRequests.ts";
import { drawnItemId } from "@t3tools/shared/engineItems";
import { isSlashCommand } from "@t3tools/shared/userAsk";

const iso = (ms: number | null | undefined) =>
  DateTime.formatIso(DateTime.makeUnsafe(ms === null || ms === undefined ? 0 : ms));

const RUN_STATE_UNAVAILABLE =
  "This Mate does not provide the current run state this app needs. Update the Mate to continue.";

/** What the engine reader (the web and desktop, which load the hosted client) says: a reload fixes it. */
const UPDATE_WORDS =
  "This Mate speaks a newer conversation protocol. Reload or update this app to keep talking to it.";

function valuesOf<F extends "mateEngineRun" | "mateEngineItem" | "mateEngineRequest">(
  read: ProjectionReads,
  family: F,
  index: string,
  key: string,
) {
  const values: Array<
    F extends "mateEngineRun"
      ? EngineFact<RunRecord>
      : F extends "mateEngineItem"
        ? EngineFact<Item>
        : EngineFact<Request>
  > = [];
  for (const id of read.index(index, key)) {
    const fact = read.fact(family, id);
    if (fact.kind === "known") values.push(fact.value as (typeof values)[number]);
  }
  return values;
}

/**
 * The latest run as the turn the view reads: on its card, which a run that continues shares.
 * `settled`: it broke off on HQ's notice of a change that needs it no more, so no turn stands broken.
 */
const latestTurnOf = (
  run: RunRecord,
  card: RunRecord,
  settled: boolean,
): OrchestrationLatestTurn | null =>
  run.turnState == null || run.turnState === "unknown"
    ? null
    : {
        turnId: TurnId.make(card.id),
        state: settled && run.turnState === "error" ? "interrupted" : run.turnState,
        requestedAt: iso(card.queuedAt),
        startedAt:
          (card.startedAt ?? run.startedAt) === null ? null : iso(card.startedAt ?? run.startedAt),
        completedAt: run.endedAt === null ? null : iso(run.endedAt),
        assistantMessageId: run.summary
          .answerItemId as OrchestrationLatestTurn["assistantMessageId"],
      };

/** A run counts its work from its admission, as its card does: its session opening is its work. */
const runWorkedFrom = (run: RunRecord): string | null => {
  const from = run.admittedAt ?? run.startedAt;
  return from === null ? null : iso(from);
};

const storedAttachments = (attachments: ReadonlyArray<PersonAttachment>) =>
  attachments.filter(
    (attachment): attachment is Extract<ChatAttachment, { type: "image" | "file" }> =>
      attachment.type === "image" || attachment.type === "file",
  );

/** The message id a person's words go by: the send's own id, so its pending bubble is this row. */
const personMessageId = (item: Extract<Item, { kind: "person" }>) => drawnItemId(item);

/**
 * Where a person's message stands when not where it was sent: one queued, where its turn began;
 * one a Stop left unread, alone under that run's card (`runId` null, `stoppedIn`); one its agent
 * took into a later turn, in that turn (`runId`) at the time it took it.
 */
interface MessagePlace {
  readonly at: number;
  readonly runId?: string | null;
  /** Steered into this run, which the person stopped before its agent read it (`unread`). */
  readonly stoppedIn?: string;
  /** With `stoppedIn`: whose Stop that was (a person's subject). */
  readonly stoppedBy?: string;
}

/**
 * The card an item draws on: its run's, or — for a run that continues another (`joins`) — the
 * card of the run it continues, which they share while nothing on it has answered (`cardsOf`).
 */
type CardOf = (runId: string | null) => string | null;

/**
 * A message as the engine's record draws it: a crew card carries its typed card, so the timeline
 * draws the card from it and never reads the words the agent got.
 */
interface EngineMessage extends OrchestrationMessage {
  readonly crewCard?: CrewCard;
  /** A task's first message on an automated Mate: the issue it brings, drawn as its card. */
  readonly task?: MateTaskSource;
  /** With `task`: what its asker wrote where they asked, drawn as theirs; never the brief. */
  readonly taskAsk?: string;
  /** With `task`: why the crew its Take named did not take it. */
  readonly crewRefused?: CrewTakeRefused;
  /** Something said about a task its Mate took, told to it: drawn as its author's. */
  readonly taskMessage?: MateTaskMessage;
  /** Sent by another Mate of the person's: drawn as that Mate's row, never as the person's. */
  readonly mateMessage?: MateMessageItem;
  /** The Mate's note that went back as its answer to that Mate's message: drawn as addressed to it. */
  readonly mateAnswerTo?: MateMessageFrom;
  /** With `mateAnswerTo`: the note went as a later follow-up to that answer, named so. */
  readonly mateFollowUp?: true;
  /** The plan the agent proposed: an answer to the person by itself, whatever follows it. */
  readonly plan?: true;
  /** The pictures and films its words show, by the target they name. */
  readonly pictures?: ReadonlyArray<NotePicture | NoteFilm>;
  /** Sent by a press on a page (an ask a side panel wrote), never typed by the person. */
  readonly fromPanel?: true;
  /** Who sent it, as the engine recorded them (a person's subject); absent, no person it knows. */
  readonly by?: string;
  readonly about?: MessageAbout;
  /** Sent to be put on the Board (Put on board, `/board`): its bubble says so. */
  readonly forBoard?: true;
  /** Sent for the person on a voice call with the Mate: its bubble says so. */
  readonly fromCall?: true;
  /**
   * HQ's id of the task the message is for (its brief, a follow-up): every task of an automated
   * Mate runs in its one conversation. Absent on an older task's own conversation, which names it.
   */
  readonly taskId?: string;
  /** With `task`: the take its brief came with, which its card's presses name. */
  readonly taskTake?: number;
  /** The person's message waits in the engine's queue: no run has taken it yet. */
  readonly queued?: true;
  /** Moved by the agent behind the turn it was sent into (`queue_after_this`): it runs as its queued copy. */
  readonly movedBehind?: true;
  /** A queued message the agent moved here from the turn it was sent into. */
  readonly movedByAgent?: true;
  /** Steered into a running turn: when the agent's model took it (ISO). */
  readonly takenAt?: string;
  /**
   * Never shown reaching its agent: refused (it did not), or unknown (it may have), with the
   * driver's reason; `crew`: unread, and its engine says the crew sends it again.
   */
  readonly notDelivered?: {
    readonly state: "refused" | "unknown" | "crew";
    readonly why?: string;
  };
  /** When it was sent, where it stands later in the story than that (`createdAt`). */
  readonly sentAt?: string;
  /**
   * What it waits for, as its engine says in the conversation's header; `unsaid` where the engine
   * names the reasons and has none for it. Absent: an older engine, which never says.
   */
  readonly waitsFor?: MessageWaitsFor;
  /**
   * Its agent has it, as the message a run of its own began with. Steered into a run, only
   * `takenAt` says the agent's model took it.
   */
  readonly delivered?: true;
  /** Its run is one the agent opened by itself, and its words are not in that turn yet. */
  readonly inTurn?: true;
  /** Nothing will report when the agent takes a message sent into this turn: a page promises none. */
  readonly pickupUnreported?: true;
  /** A person's message no agent has yet, waiting or with its session still opening: the person may take it back. */
  readonly heldRunId?: string;
  /**
   * Steered into a turn the person stopped before its agent read it: not read, and nothing reads
   * it later (a Stop cancels what waits). They send it again or take it back (`TakeBack`).
   */
  readonly stoppedUnread?: {
    readonly runId: string;
    readonly itemId: string;
    /** The person may still take it back (`delivery.unread` `waits`); else a later run lapsed it. */
    readonly waits: boolean;
    /** Who pressed that Stop (a person's subject); absent, no person it knows. */
    readonly by?: string;
  };
}

/**
 * A Mate and its application named as the person's menu names them: "Sage" under "Acme Tea". HQ
 * names a Mate by its project's whole Zerops name ("Acme Tea - Sage") and no application, so the
 * rows take the menu's names wherever the navigation knows the project, and HQ's elsewhere.
 */
type MateNamesOf = (
  projectId: string,
) => { readonly mateName: string; readonly projectName: string } | undefined;

/** A Mate named as the menu names it, where the navigation knows its project; else as HQ does. */
const namedAsMenu = <
  T extends { readonly projectId: string; readonly mateName: string; readonly projectName: string },
>(
  mate: T,
  mateNamesOf: MateNamesOf,
): T => {
  const known = mateNamesOf(mate.projectId);
  return known === undefined ? mate : { ...mate, ...known };
};

/** A task's brief: the message that brings a task HQ names, never a word said on it. */
const isBrief = (from: ItemFrom): boolean => from.kind === "task" && from.taskId !== undefined;

/**
 * A person item's source (`ItemFrom`) as the keys the timeline draws its message by. A task source
 * of a kind this build does not know draws as the person's plain message, never none.
 */
const fromKeys = (from: ItemFrom, mateNamesOf: MateNamesOf): Partial<EngineMessage> => {
  switch (from.kind) {
    case "task":
      return {
        ...(from.source === undefined || from.source.kind === "unknown"
          ? {}
          : { task: from.source }),
        ...(from.ask === undefined ? {} : { taskAsk: from.ask }),
        ...(from.crewRefused === undefined ? {} : { crewRefused: from.crewRefused }),
        ...(from.taskId === undefined ? {} : { taskId: from.taskId }),
        ...(from.take === undefined ? {} : { taskTake: from.take }),
      };
    case "task-message":
      return {
        taskMessage: from.message,
        ...(from.taskId === undefined ? {} : { taskId: from.taskId }),
      };
    case "mate":
      return {
        mateMessage:
          from.message.kind === "notice" || "assistant" in from.message
            ? from.message
            : { ...from.message, from: namedAsMenu(from.message.from, mateNamesOf) },
      };
    case "aimed":
      return {
        ...(from.panel === true ? { fromPanel: true as const } : {}),
        ...(from.about?.kind === "change" ? { about: from.about } : {}),
        ...(from.board === true ? { forBoard: true as const } : {}),
        ...(from.call === true ? { fromCall: true as const } : {}),
      };
    default:
      return {};
  }
};

/** Whether a run ended without ever starting: its message never reached the agent. */
type NeverStarted = (runId: string | null) => boolean;

/**
 * A run whose message was taken back while it waited, by its person (Take it back, or their Stop
 * of the conversation) or by its sender (HQ's notice settled before its Mate read it), or HQ's
 * notice the engine sent back to wait for HQ's word. It draws no card and is never the latest turn.
 */
const withdrawnRun = (run: RunRecord): boolean =>
  stoppedUnstarted(run) &&
  ((run.end.by.kind === "engine" && run.principal.kind === "mate") ||
    ((run.end.by.kind === "person" || run.end.by.kind === "mate") && run.admittedAt === null));

/** A person's or a sender's message whose run was stopped before it began. */
const stoppedUnstarted = (
  run: RunRecord,
): run is RunRecord & { readonly end: Extract<RunRecord["end"], { kind: "stopped" }> } =>
  run.state === "ended" &&
  run.end?.kind === "stopped" &&
  run.trigger.kind === "person" &&
  run.startedAt === null;

type PersonItem = Extract<Item, { kind: "person" }>;

/** Whether a Stop or its author took the message back before any agent had it. */
const stoppedBack = (item: PersonItem): boolean =>
  item.back !== undefined && item.back.why !== "refused";

/** Whether the run's end came from the person who sent the message. */
const tookBack = (run: RunRecord, item: PersonItem): boolean =>
  run.end?.kind === "stopped" &&
  run.end.by.kind === "person" &&
  item.by.kind === "person" &&
  item.by.principal.kind === "person" &&
  run.end.by.subject === item.by.principal.subject;

/** Whose Stop ended the run, where a person's did. */
const stoppedByOf = (run: RunRecord): { readonly stoppedBy?: string } =>
  run.end?.kind === "stopped" && run.end.by.kind === "person"
    ? { stoppedBy: run.end.by.subject }
    : {};

/** The engine's start of a brief again, once its person signed in again (`SIGNED_IN_WAKE`). */
const afterSignIn = (run: RunRecord): boolean =>
  run.trigger.kind === "wake" && run.trigger.cause === SIGNED_IN_WAKE;

/** A press that goes on with a run that broke off (Try again, Continue). */
const goesOnByPress = (run: RunRecord): boolean =>
  run.trigger.kind === "person" && run.joins !== null;

/**
 * How the turn that says a refused message again has it: the Try again or the new sign-in that went
 * on with its run (`turnRun`), or a later one when that was refused too. None for a slash command or a message sent
 * into the turn while it ran, which the engine never says again (`wordsOf` in the server's
 * `decide.queue.ts`).
 */
function saidAgain(
  turnRun: RunRecord,
  message: PersonItem,
  runs: ReadonlyArray<RunRecord>,
  items: ReadonlyArray<Item>,
): PersonItem["delivery"] | undefined {
  if (isSlashCommand(message.text)) return undefined;
  const carried =
    message.runId !== turnRun.id ||
    (turnRun.trigger.kind === "person" && turnRun.trigger.itemId === message.id);
  if (!carried) return undefined;
  const next = runs.find(
    (run) => run.joins === turnRun.id && (goesOnByPress(run) || afterSignIn(run)),
  );
  if (next === undefined) return undefined;
  if (afterSignIn(next)) {
    if (next.startedAt !== null) return { state: "delivered", at: next.startedAt };
    return next.state === "ended"
      ? saidAgain(next, message, runs, items)
      : { state: "queued", at: null };
  }
  const again = items.find(
    (item): item is PersonItem =>
      item.kind === "person" && next.trigger.kind === "person" && item.id === next.trigger.itemId,
  );
  if (again === undefined) return undefined;
  return again.delivery.state === "refused" ? saidAgain(next, again, runs, items) : again.delivery;
}

/**
 * Where a person's message enters the conversation's story. The person's own words stand where
 * they were sent, steered into a run or waiting behind it: part of the work going on, above its
 * card and a line in it, for every agent (the owner, 2026-10-13, again 2026-11-28: "the original
 * intention was fine"). A task's brief is another task and never joins a turn under way: it stands
 * where its own run took it, under the turn before's answer; still waiting, it has no place yet
 * (null), and the conversation draws it under the working turn as the task next.
 */
export function personStoryAt(
  item: Pick<Extract<Item, { kind: "person" }>, "at" | "delivery" | "first" | "from">,
): number | null {
  if (!isBrief(item.from)) return item.first?.at ?? item.at;
  if (item.delivery.state === "queued") return null;
  const taken = item.delivery.at;
  return taken === null || taken < item.at ? item.at : taken;
}

/** An item's place in the conversation: a message sent again keeps its first one (`first`). */
const placeOf = (item: Item): number =>
  (item.kind === "person" ? item.first?.seq : undefined) ?? item.seq;

/** Words a person wrote themselves: never a brief, another Mate's message or the crew's. */
const ownWords = (from: Extract<Item, { kind: "person" }>["from"]): boolean =>
  from.kind === "person" || from.kind === "aimed";

/**
 * Where a message no agent has yet stands, by its run: in the queue, or with its session still
 * opening, which the engine lets its person take back as long as no other message joined it
 * (`withdraw` in the engine).
 */
const waitsIn =
  (
    byId: ReadonlyMap<string, RunRecord>,
    joined: ReadonlySet<string | null>,
  ): ((runId: string) => "queued" | "opening" | null) =>
  (runId) => {
    const run = byId.get(runId);
    if (run?.state === "queued") return "queued";
    const opening =
      run?.state === "admitted" &&
      run.trigger.kind === "person" &&
      run.principal.kind === "person" &&
      !joined.has(runId) &&
      !run.maintenance;
    return opening ? "opening" : null;
  };

/** What a message waits for, as its page draws it (`EngineMessage.waitsFor`). */
export interface MessageWaitsFor {
  readonly on: MessageWait["on"] | "unsaid";
  /** The usage limit's reset (ISO), where it is known. */
  readonly until?: string;
  /** How many messages go before it. */
  readonly ahead?: number;
}

/**
 * What each message its agent does not have waits for, by the header's list: its own run's entry,
 * or the one of the run whose turn it was folded into. None for a message whose run began.
 */
const waitsForIn = (
  header: ConversationHeader,
  turnRunOf: (runId: string | null) => string | null,
  startedAt: (runId: string) => number | null,
): ((item: PersonItem) => MessageWaitsFor | undefined) => {
  if (header.waits === undefined) return () => undefined;
  const waits = new Map(header.waits.map((wait) => [wait.runId as string, wait]));
  return ({ runId, delivery }) => {
    const turnRun = turnRunOf(runId);
    if (runId === null || turnRun === null || startedAt(turnRun) !== null) return undefined;
    if (delivery.state !== "queued" || delivery.inTurn === true) return undefined;
    const wait = waits.get(runId) ?? waits.get(turnRun);
    if (wait === undefined) return { on: "unsaid" };
    return {
      on: wait.on,
      ...(wait.until === null ? {} : { until: iso(wait.until) }),
      ...(wait.ahead === undefined ? {} : { ahead: wait.ahead }),
    };
  };
};

function messageOf(
  item: Item,
  cardOf: CardOf,
  neverStarted: NeverStarted = () => false,
  waitsOf: (runId: string) => "queued" | "opening" | null = () => null,
  wentBack: NeverStarted = () => false,
  mateNamesOf: MateNamesOf = () => undefined,
  answerTo: (
    itemId: string,
  ) => { readonly to: MateMessageFrom; readonly followUp: boolean } | undefined = () => undefined,
  runStartedAt: (runId: string) => number | null = () => null,
  placed: (item: Extract<Item, { kind: "person" }>) => MessagePlace | null = () => null,
): EngineMessage | null {
  const base = {
    turnId: cardOf(item.runId) as OrchestrationMessage["turnId"],
    createdAt: iso(item.at),
    updatedAt: iso(item.at),
  };
  switch (item.kind) {
    case "person": {
      // Refused before anything of its run ran (admission), or taken back while it waited: its
      // words go back to its sender. One whose words are not read whole goes nowhere: it stays here.
      const wordsBack = item.cut?.part !== "text";
      // One stopped as it waited in the agent's own turn goes back too, though that turn ran (`back`).
      const stopped = stoppedBack(item);
      // A crewmate's its crew sends again stays, and says so: it is in no composer.
      const cameBack = item.delivery.crew !== true && (stopped || wentBack(item.runId));
      if (wordsBack && item.delivery.state === "refused" && cameBack) return null;
      // Taken back after the Stop that left it unread: it never reached the agent. One refused in the
      // agent's own turn stays: nothing else there says why.
      if (wordsBack && item.takenBack !== undefined && item.back?.why !== "refused") return null;
      // Its session ended before the agent read it: it waits as its sender's own message, drawn once.
      if (item.movedTo !== undefined && item.delivery.state !== "steered") return null;
      // An answer to a question asked by message stands on that question, as every agent's does.
      if (item.from.kind === "answer") return null;
      // Its own run started: it waits no more, whatever its delivery says yet (it lags the run's
      // start by a moment). A Board brief into an idle Mate stood for 3 s as "Up next" under its own
      // run's card, then jumped above it.
      const started = item.runId === null ? null : runStartedAt(item.runId);
      const delivery =
        item.delivery.state === "queued" && item.delivery.inTurn !== true && started !== null
          ? ({ state: "delivered", at: started } as const)
          : item.delivery;
      // Queued behind a card that answered without it, it heads its own turn under that answer;
      // still waiting behind a run begun since it was sent, it stands under that run's head.
      // Steered into a run that ended before reading it, it goes with the turn that read it.
      const place = placed(item);
      const waits = delivery.state === "queued" && item.runId !== null ? waitsOf(item.runId) : null;
      const goesBack = waits !== null && ownWords(item.from);
      const storyAt = iso(place?.at ?? personStoryAt({ ...item, delivery }) ?? item.at);
      return {
        ...base,
        createdAt: storyAt,
        updatedAt: storyAt,
        ...(iso(item.at) < storyAt ? { sentAt: iso(item.at) } : {}),
        // Moved by the agent behind its turn (`queue_after_this`): its turn marks where it was sent,
        // and its words stand whole as the queued message.
        ...(item.movedTo === undefined ? {} : { movedBehind: true as const }),
        // Steered: when the agent's model took it, as its driver told the engine.
        ...(item.delivery.takenAt === undefined ? {} : { takenAt: iso(item.delivery.takenAt) }),
        // Steered and refused or unknown: it says so, never that the agent reads it.
        ...(item.delivery.crew === true
          ? { notDelivered: { state: "crew" as const } }
          : item.delivery.state === "refused" || item.delivery.state === "unknown"
            ? {
                notDelivered: {
                  state: item.delivery.state,
                  ...(item.delivery.why === undefined ? {} : { why: item.delivery.why }),
                },
              }
            : {}),
        // A message whose run ended before it began names no run, as a V1 message no run took.
        ...(neverStarted(item.runId) ? { turnId: null } : {}),
        ...(place?.stoppedIn === undefined
          ? {}
          : {
              stoppedUnread: {
                runId: place.stoppedIn,
                itemId: item.id as string,
                waits: item.delivery.unread === "waits",
                ...(place.stoppedBy === undefined ? {} : { by: place.stoppedBy }),
              },
            }),
        ...(place?.runId === undefined
          ? {}
          : {
              turnId: (place.runId === null
                ? null
                : cardOf(place.runId)) as EngineMessage["turnId"],
            }),
        // Queued while its run waits in the engine's queue, behind another run or a usage
        // limit: once admitted, the run is the Mate taking it up (its snapshot, its session).
        ...(waits === "queued" ? { queued: true as const } : {}),
        ...(delivery.state === "delivered" ? { delivered: true as const } : {}),
        ...(item.delivery.inTurn === true ? { inTurn: true as const } : {}),
        ...(goesBack && item.runId !== null ? { heldRunId: item.runId } : {}),
        id: MessageId.make(personMessageId(item)),
        role: "user",
        text: item.text,
        ...fromKeys(item.from, mateNamesOf),
        ...(item.by.kind === "person" && item.by.principal.kind === "person"
          ? { by: item.by.principal.subject }
          : {}),
        attachments: storedAttachments(item.attachments),
        streaming: false,
      };
    }
    case "note": {
      // The crew's card opens its run as V1's card message did, typed.
      if (item.card !== undefined)
        return {
          ...base,
          id: MessageId.make(item.id),
          role: "user",
          text: item.text,
          streaming: false,
          crewCard: item.card,
        };
      const to = answerTo(item.id);
      return {
        ...base,
        id: MessageId.make(item.id),
        role: "assistant",
        text: item.text,
        streaming: item.streaming,
        ...(item.answer ? { plan: true as const } : {}),
        ...(to === undefined ? {} : { mateAnswerTo: namedAsMenu(to.to, mateNamesOf) }),
        ...(to?.followUp === true ? { mateFollowUp: true as const } : {}),
        ...(item.pictures === undefined && item.films === undefined
          ? {}
          : { pictures: [...(item.pictures ?? []), ...(item.films ?? [])] }),
      };
    }
    case "thought":
      // A thought still being written is drawn from its first word, which the live text holds.
      return item.preview.length === 0 && !item.streaming
        ? null
        : {
            ...base,
            id: MessageId.make(item.id),
            role: "reasoning",
            text: item.preview,
            streaming: item.streaming,
          };
    default:
      return null;
  }
}

/** A call's state as V1's lifecycle says it. */
const CALL_STATUS: Readonly<Record<string, string>> = {
  running: "inProgress",
  done: "completed",
  failed: "failed",
  declined: "declined",
  stopped: "stopped",
  unreturned: "completed",
};

/** Background work's kind as V1's task lifecycle names it. */
const WORK_TASK_TYPES: Readonly<Record<string, string>> = {
  helper: "local_agent",
  shell: "local_bash",
  monitor: "monitor",
};

/**
 * Background work's end as V1's task lifecycle says it. `lost` is the engine's own word that its
 * session went before it reported — what V1 judges from the live set (`jobLost`), said outright.
 */
const WORK_END_STATUS: Readonly<Record<string, string>> = {
  completed: "completed",
  failed: "failed",
  stopped: "stopped",
  lost: "lost",
};

function activity(
  id: string,
  kind: string,
  summary: string,
  payload: Record<string, unknown>,
  runId: string | null,
  at: number,
  sequence: number,
  tone?: OrchestrationThreadActivity["tone"],
): OrchestrationThreadActivity {
  return {
    id: id as OrchestrationThreadActivity["id"],
    tone:
      tone ??
      (kind.startsWith("approval.") ? "approval" : kind.startsWith("tool.") ? "tool" : "info"),
    kind,
    summary,
    payload,
    turnId: runId as OrchestrationThreadActivity["turnId"],
    sequence,
    createdAt: iso(at),
  };
}

/** Who made an item, as V1 says it of a helper's own calls: they are the helper's, not the run's. */
const helperOf = (item: Item) =>
  item.by.kind === "helper" ? { agentId: item.by.helperId } : ({} as Record<string, never>);

/**
 * What a call's row reads, as V1's activity payload carries it: the facts the server read the
 * same way V1 does (`shows`) and its Zerops result; a record with no facts of its own is named
 * by its tool.
 */
function callData(
  item: Extract<Item, { kind: "call" }>,
  sent: MateMessageSent | undefined,
): Record<string, unknown> {
  const named =
    item.shows ??
    ({
      toolName: item.tool.name,
      ...(item.tool.server === undefined ? {} : { server: item.tool.server }),
    } as Record<string, unknown>);
  return {
    ...named,
    ...(item.result === undefined ? {} : { zerops: item.result }),
    // A message sent to another Mate, its project named: its row and the wait for its answer.
    ...(sent === undefined ? {} : { mateMessageSent: sent }),
  };
}

/**
 * A call's line before its input arrived: its tool's name and an empty input (`Bash: {}`), which
 * the agent's adapter writes while the input still streams. It says nothing; the row says what
 * the call is by its tool until the input comes (Milo's stress run's working line read "Bash: {}").
 */
const inputNotArrived = (line: string) => /^[\w.-]+:\s*\{\s*\}$/u.test(line.trim());

/**
 * A call as V1's tool lifecycle: its start (the anchor its row keeps), then its progress while it
 * runs or its completion once it ended, each with the call's line, facts and result. Its title is
 * the activity's summary, as V1's: a V1 tool payload carries none of its own.
 */
function callActivities(
  item: Extract<Item, { kind: "call" }>,
  cardOf: CardOf,
  /** The work it started was stopped: its call ended failed only as the stop broke it off. */
  workStopped = false,
  mateNamesOf: MateNamesOf = () => undefined,
): ReadonlyArray<OrchestrationThreadActivity> {
  // A message sent to another Mate is named by whom it went to, as the menu names that Mate.
  const said = readMateMessageSent(item.result?.toolName, item.result?.resultText);
  const words = said === undefined ? undefined : mateMessageWordsOf(item.input);
  const sent =
    said === undefined
      ? said
      : {
          ...said,
          to: namedAsMenu(said.to, mateNamesOf),
          ...(words === undefined ? {} : { words }),
        };
  const title =
    sent === undefined
      ? (item.words ?? item.presentation?.title ?? item.tool.name)
      : mateMessageAskedLine(sent);
  const payload = {
    itemType:
      STEP_ITEM_KINDS[item.step] ??
      (item.tool.server === undefined ? "dynamic_tool_call" : "mcp_tool_call"),
    toolCallId: item.id,
    ...(item.input === undefined || inputNotArrived(item.input) ? {} : { detail: item.input }),
    data: callData(item, sent),
    ...(item.presentation === undefined ? {} : { presentation: item.presentation }),
    ...helperOf(item),
  };
  const card = cardOf(item.runId);
  const started = activity(
    `${item.id}#started`,
    "tool.started",
    title,
    { ...payload, status: "inProgress" },
    card,
    item.at,
    item.seq,
  );
  if (item.state === "running")
    return [
      started,
      activity(
        `${item.id}#updated`,
        "tool.updated",
        title,
        { ...payload, status: "inProgress" },
        card,
        item.at,
        item.rev,
      ),
    ];
  return [
    started,
    activity(
      item.id,
      "tool.completed",
      title,
      {
        ...payload,
        status:
          workStopped && item.state === "failed"
            ? "stopped"
            : (CALL_STATUS[item.state] ?? "completed"),
        ...(item.state === "unreturned" ? { unreturned: true } : {}),
      },
      card,
      item.endedAt ?? item.at,
      item.rev,
    ),
  ];
}

/**
 * Background work as V1's task lifecycle: a helper on the helpers' surface, the rest jobs. A
 * helper's own work is the helper's, as V1 stamps it (`agentId`): never the Mate's row. The call
 * that started it is its tool use, as V1 names it: its job is that command's.
 */
function workActivities(
  item: Extract<Item, { kind: "work" }>,
  cardOf: CardOf,
): ReadonlyArray<OrchestrationThreadActivity> {
  const taskType = WORK_TASK_TYPES[item.workKind];
  const payload = {
    taskId: item.work,
    // A helper batches with the others its run started, never with a later run's on its card.
    ...(item.workKind === "helper"
      ? { agentKind: "agent", ...(item.runId === null ? {} : { spawnRunId: item.runId }) }
      : {}),
    ...(item.by.kind === "helper" ? { agentId: item.by.helperId } : {}),
    ...(taskType === undefined ? {} : { taskType }),
    ...(item.title === null ? {} : { title: item.title }),
    ...(item.call === undefined ? {} : { toolUseId: item.call }),
    ...(item.native === undefined ? {} : { nativeTaskId: item.native }),
  };
  const card = cardOf(item.runId);
  const summary = item.title ?? "Background task";
  const started = activity(
    `${item.id}#started`,
    "task.started",
    summary,
    payload,
    card,
    item.at,
    item.seq,
  );
  const end = WORK_END_STATUS[item.status];
  // When it came to rest; one waiting on the person has no such time.
  const restedAt = item.endedAt ?? item.at;
  // Resting or waiting on the person is no end: the helper reads so, never as working.
  if (end === undefined)
    return item.workKind === "helper" && (item.status === "idle" || item.status === "waiting")
      ? [
          started,
          activity(
            `${item.id}#${item.status}`,
            "task.updated",
            summary,
            { ...payload, status: item.status },
            card,
            restedAt,
            item.rev,
          ),
        ]
      : [started];
  return [
    started,
    activity(
      item.id,
      "task.completed",
      summary,
      { ...payload, status: end, ...(item.report === undefined ? {} : { detail: item.report }) },
      card,
      // When it ended, which says what its end woke; a record from before the engine kept it, when
      // it started.
      item.endedAt ?? item.at,
      item.rev,
      end === "failed" ? "error" : "info",
    ),
  ];
}

/** A marker in a run, as V1 draws the same event: a compaction, an error, a capture's gap. */
/** The activity kind of the line where the history import cut a conversation's earlier turns. */
export const HISTORY_CUT_KIND = "history.cut";
/** A Draft could not take the task of the run working on it. */
export const CHANGE_REFUSED_KIND = "change.refused";

function markerActivity(
  item: Extract<Item, { kind: "marker" }>,
  cardOf: CardOf,
): OrchestrationThreadActivity | null {
  const { marker } = item;
  const card = cardOf(item.runId);
  switch (marker.kind) {
    case "compacted":
      return activity(
        item.id,
        "context-compaction",
        "Context compacted",
        {},
        card,
        item.at,
        item.seq,
      );
    case "error":
      return activity(
        item.id,
        "runtime.error",
        "Runtime error",
        { message: marker.reason ?? "Something went wrong." },
        card,
        item.at,
        item.seq,
        "error",
      );
    case "warning":
      // V1 labels a warning by its own words.
      return marker.reason === undefined
        ? null
        : activity(
            item.id,
            "runtime.warning",
            marker.reason,
            { message: marker.reason },
            card,
            item.at,
            item.seq,
          );
    case "plan":
      // The plan's steps are the item's data, not its record: its words, as V1's update says them.
      return activity(
        item.id,
        "turn.plan.updated",
        "Plan updated",
        marker.reason === undefined ? {} : { explanation: marker.reason },
        card,
        item.at,
        item.seq,
      );
    case "runtime.note":
      return marker.reason === undefined
        ? null
        : activity(item.id, "runtime.note", marker.reason, {}, card, item.at, item.seq);
    case CHANGE_REFUSED_KIND:
      return marker.reason === undefined
        ? null
        : activity(item.id, marker.kind, marker.reason, {}, card, item.at, item.seq, "error");
    case "crew.seam": {
      const seam = marker.seam;
      if (seam === undefined || seam.seam === "unknown") return null;
      return activity(
        item.id,
        CREW_SEAM_ACTIVITY_KIND,
        marker.reason ?? crewSeamWords(seam),
        seam as CrewSeam as Record<string, unknown>,
        card,
        item.at,
        item.seq,
      );
    }
    case "session-rotated":
      // One conversation per crewmate: a new session is a line in it, never a link elsewhere. The
      // person who cleared it is named on its line (`by`), never taken to be the one looking.
      return activity(
        item.id,
        CREW_SEAM_ACTIVITY_KIND,
        crewSessionWord(marker.reason),
        {
          seam: "stint",
          previousThreadId: null,
          ...(marker.reason === "cleared" &&
          item.by.kind === "person" &&
          item.by.principal.kind === "person"
            ? { by: item.by.principal.subject }
            : {}),
        },
        card,
        item.at,
        item.seq,
      );
    case "history-cut":
      // Drawn by the timeline as a line at the conversation's top, never a step of its run.
      return activity(
        item.id,
        HISTORY_CUT_KIND,
        marker.reason ?? "Earlier turns stayed with the previous engine.",
        {},
        card,
        item.at,
        item.seq,
      );
    default:
      return null;
  }
}

/** An item of a newer build: its summary, when it gives one; nothing, when it does not. */
function unknownActivity(
  item: Extract<Item, { kind: "unknown" }>,
  cardOf: CardOf,
): OrchestrationThreadActivity | null {
  return item.summary === null
    ? null
    : activity(item.id, "engine.item", item.summary, {}, cardOf(item.runId), item.at, item.seq);
}

/**
 * What the engine says live of the conversation, as V1 records it: how full the context is (the
 * meter reads the latest), and each running call's progress (the stand-up's, by its call).
 */
function gaugeActivities(
  read: ProjectionReads,
  key: EngineConversationKey,
  cardOfCall: (itemId: string) => string | null,
  card: string | null,
  at: number,
  after: number,
): ReadonlyArray<OrchestrationThreadActivity> {
  const gauge = read.fact("mateEngineGauge", engineConversationId(key));
  if (gauge.kind !== "known") return [];
  const { usage, progress } = gauge.value;
  return [
    ...Object.entries(progress).map(([itemId, value], index) =>
      activity(
        `${itemId}#progress`,
        "tool.progress",
        "Progress",
        { toolCallId: itemId, zeropsStandUp: value },
        cardOfCall(itemId),
        at,
        after + 1 + index,
      ),
    ),
    ...(usage === null
      ? []
      : [
          activity(
            `${key.conversationId}#context`,
            "context-window.updated",
            "Context window updated",
            usage as unknown as Record<string, unknown>,
            card,
            at,
            after + 1 + Object.keys(progress).length,
          ),
        ]),
  ];
}

/**
 * A try a usage wake made (its resume at the reset, or a probe of a reset nobody knows) that the
 * limit refused before it did anything: its card says that limit and its wait already. A limit
 * with no known reset is tried again every hour until it lifts, so each refusal drawn again filled
 * the card for as long as the limit held.
 */
const refusedUsageTry = (run: RunRecord): boolean =>
  run.trigger.kind === "wake" &&
  (run.trigger.cause === "usage-probe" || run.trigger.cause === "usage-resume") &&
  run.end?.kind === "usage-limit" &&
  run.summary.answerItemId === null &&
  Object.keys(run.summary.calls).length === 0;

/**
 * Where a usage limit cut a card's work and the card went on, one wait each: from the run the limit
 * ended to the run that went on, the tries the limit refused again inside it, and the agent it went
 * on with where that was another agent than the one the limit held (`RunAgent.switched`).
 */
function limitWaitsOf(runs: ReadonlyArray<RunRecord>): ReadonlyArray<EngineLimitWait> {
  return runs.flatMap((run, index) => {
    if (refusedUsageTry(run) || run.end?.kind !== "usage-limit" || run.endedAt === null) return [];
    const next = runs.slice(index + 1).find((later) => !refusedUsageTry(later));
    if (next?.startedAt == null) return [];
    const on = next.agent?.switched === true ? agentNameOf(next.agent.driver) : null;
    return [
      {
        runId: next.id,
        from: run.endedAt,
        to: next.startedAt,
        ...(on === null ? {} : { on }),
      },
    ];
  });
}

/** The usage-limit notice still read by the separate limit presentation. */
function usageLimitActivity(run: RunRecord, card: string): OrchestrationThreadActivity | null {
  const end = run.end;
  if (end?.kind !== "usage-limit") return null;
  // Whose limit it was, on the record itself: never read later from the session or the composer.
  const provider =
    end.driver === undefined
      ? undefined
      : Object.entries(PROVIDER_DISPLAY_NAMES).find(([driver]) => driver === end.driver)?.[1];
  return activity(
    `${run.id}#limit`,
    "runtime.error",
    "Runtime error",
    {
      message: "The agent reached its usage limit.",
      turnEnd: "usage-limit",
      ...(provider === undefined ? {} : { provider }),
      ...(end.window === undefined ? {} : { window: end.window }),
    },
    card,
    run.endedAt ?? run.queuedAt,
    run.rev,
    "error",
  );
}

/** The activity a value asked of the person is: one card in its run, its state as it stands. */
export const VAULT_ASK_ACTIVITY_KIND = "vault.requested";

/**
 * What the card for a value asked of the person reads: the ask, and how it stands — open, saved
 * or declined (who and when), or closed some other way. Never a value: the engine holds none.
 */
export interface VaultAskActivityPayload {
  readonly requestId: string;
  readonly key: string;
  /** What it is, in people's words ("Stripe secret key"); `null` from an older zcp. */
  readonly label: string | null;
  readonly scope: Extract<RequestAsk, { readonly kind: "vault" }>["scope"];
  readonly sensitive: boolean;
  readonly reason: string | null;
  /**
   * The application's stage or production its vault is in (a `secret` request); absent for the
   * Mate's own (`vault`).
   */
  readonly environment?: Extract<RequestAsk, { readonly kind: "secret" }>["environment"];
  /** The services there its card restarts once it is saved. */
  readonly restart?: NonNullable<Extract<RequestAsk, { readonly kind: "secret" }>["restart"]>;
  /** A random secret's recipe: the card makes the value in the person's browser. */
  readonly generate?: string;
  readonly state: "open" | "saved" | "declined" | "closed";
  /**
   * Who answered and when; `there`, closed because zcp read the value as there, by no answer;
   * `empty`, declined and written empty for good;
   * `recipe`, closed with no value: main's recipe gives it, and it is not there yet;
   * `notRestarted`, a saved secret's service that did not restart.
   */
  readonly answer: {
    readonly by: Principal;
    readonly at: number;
    readonly there?: true;
    readonly empty?: true;
    readonly recipe?: true;
    readonly notRestarted?: string;
  } | null;
}

const VAULT_ASK_STATES: Readonly<Record<string, VaultAskActivityPayload["state"]>> = {
  open: "open",
  answered: "saved",
  declined: "declined",
};

/** The service the engine's record of a saved value says did not restart ("…; app didn't restart"). */
const NOT_RESTARTED = /; (.+) didn't restart$/u;
/** The engine's record of an ask closed because its value was there (`valueHeldTold`). */
const FOUND_THERE = "Already in ";
/** The engine's record of an ask whose value the person left empty (`LEFT_EMPTY`). */
const LEFT_EMPTY = "Left empty in ";
/** The engine's record of an ask closed because main's recipe gives the value (`RECIPE_GIVES`). */
const RECIPE_GIVES = "Given by the recipe in ";

function legacyValueEnding(summary: string) {
  const notRestarted = NOT_RESTARTED.exec(summary)?.[1];
  return {
    how: summary.startsWith(FOUND_THERE)
      ? "was-there"
      : summary.startsWith(LEFT_EMPTY)
        ? "left-empty"
        : summary.startsWith(RECIPE_GIVES)
          ? "recipe"
          : undefined,
    notRestarted,
  };
}

function vaultAskActivity(
  request: Request,
  ask: Extract<RequestAsk, { readonly kind: "vault" | "secret" }>,
  card: string | null,
): OrchestrationThreadActivity {
  const answer = request.answer;
  const ended =
    answer === undefined ? undefined : (answer.ended ?? legacyValueEnding(answer.summary));
  const payload: VaultAskActivityPayload = {
    requestId: request.id,
    key: ask.key,
    label: ask.label ?? null,
    scope: ask.scope,
    sensitive: ask.kind === "secret" ? true : ask.sensitive,
    reason: ask.reason,
    ...(ask.kind !== "secret"
      ? {}
      : {
          environment: ask.environment,
          ...(ask.restart === undefined ? {} : { restart: ask.restart }),
          ...(ask.generate === undefined ? {} : { generate: ask.generate }),
        }),
    state: ended?.how === "unknown" ? "closed" : (VAULT_ASK_STATES[request.state] ?? "closed"),
    answer:
      answer === undefined
        ? null
        : {
            by: answer.by,
            at: answer.at,
            ...(ended?.how === "was-there" ? { there: true } : {}),
            ...(ended?.how === "left-empty" ? { empty: true } : {}),
            ...(ended?.how === "recipe" ? { recipe: true } : {}),
            ...(ended?.notRestarted === undefined ? {} : { notRestarted: ended.notRestarted }),
          },
  };
  return activity(
    `${request.id}#vault`,
    VAULT_ASK_ACTIVITY_KIND,
    "Secret requested",
    { ...payload },
    card,
    request.at,
    request.seq,
  );
}

/** The activity an origin asked of the person is: one card in its run, its state as it stands. */
export const ORIGIN_ASK_ACTIVITY_KIND = "origin.requested";

/**
 * What the card for an origin asked of the person reads: the repository the agent asks about, the
 * HQ repository it names, and how the ask stands — open, kept on GitHub (`connected`) or in Mate
 * (`declined`), who and when, or closed some other way. Never a token: the engine holds none.
 */
export interface OriginAskActivityPayload {
  readonly requestId: string;
  readonly url: string;
  readonly repo: string;
  readonly reason: string | null;
  /** The branch or tag the agent asked about; absent for the repository's default branch. */
  readonly ref?: string;
  readonly state: "open" | "connected" | "declined" | "closed";
  readonly answer: { readonly by: Principal; readonly at: number } | null;
}

const ORIGIN_ASK_STATES: Readonly<Record<string, OriginAskActivityPayload["state"]>> = {
  open: "open",
  answered: "connected",
  declined: "declined",
};

function originAskActivity(
  request: Request,
  ask: Extract<RequestAsk, { readonly kind: "origin" }>,
  card: string | null,
): OrchestrationThreadActivity {
  const payload: OriginAskActivityPayload = {
    requestId: request.id,
    url: ask.url,
    repo: ask.repo,
    reason: ask.reason,
    ...(ask.ref === undefined ? {} : { ref: ask.ref }),
    state: ORIGIN_ASK_STATES[request.state] ?? "closed",
    answer: request.answer === undefined ? null : { by: request.answer.by, at: request.answer.at },
  };
  return activity(
    `${request.id}#origin`,
    ORIGIN_ASK_ACTIVITY_KIND,
    "Origin requested",
    { ...payload },
    card,
    request.at,
    request.seq,
  );
}

/** The activity a repository asked to be connected to GitHub is: one card in its run. */
export const MIRROR_ASK_ACTIVITY_KIND = "mirror.requested";

export const START_ASK_ACTIVITY_KIND = "start.requested";

export interface StartAskActivityPayload {
  readonly requestId: Request["id"];
  readonly start: Extract<RequestAsk, { readonly kind: "start" }>["start"];
  readonly state: Request["state"];
  readonly answer?: string | undefined;
}

/**
 * What the card for a repository asked to be connected to GitHub reads: the HQ repository, the
 * agent's why, and how the ask stands — open, connected (the GitHub address is HQ's remote, read
 * there), declined, who and when, or closed some other way. Never a token.
 */
export interface MirrorAskActivityPayload {
  readonly requestId: string;
  readonly repo: string;
  readonly reason: string | null;
  readonly state: "open" | "connected" | "declined" | "closed";
  readonly answer: { readonly by: Principal; readonly at: number } | null;
}

function mirrorAskActivity(
  request: Request,
  ask: Extract<RequestAsk, { readonly kind: "mirror" }>,
  card: string | null,
): OrchestrationThreadActivity {
  const payload: MirrorAskActivityPayload = {
    requestId: request.id,
    repo: ask.repo,
    reason: ask.reason,
    state: ORIGIN_ASK_STATES[request.state] ?? "closed",
    answer: request.answer === undefined ? null : { by: request.answer.by, at: request.answer.at },
  };
  return activity(
    `${request.id}#mirror`,
    MIRROR_ASK_ACTIVITY_KIND,
    "Connect to GitHub requested",
    { ...payload },
    card,
    request.at,
    request.seq,
  );
}

/** The activity a change asked to be sent to GitHub once is: one card in its run. */
export const GITHUB_SEND_ASK_ACTIVITY_KIND = "github-send.requested";

/**
 * What the card for a change asked to be sent to GitHub once reads: the ask as the agent made it
 * (the code repository, the change and the commit it stands at there, the branch, the pull
 * request's title and description, the GitHub repository it suggests and why), and how it stands —
 * open, sent (with its pull request's address), declined, who and when, or closed some other way,
 * a newer ask of the change replacing it among them. Never a token.
 */
export interface GithubSendAskActivityPayload {
  readonly requestId: string;
  readonly repo: string;
  readonly change: number;
  readonly head: string;
  readonly branch: string;
  readonly title: string;
  readonly body: string;
  readonly repository: string | null;
  readonly reason: string | null;
  readonly state: "open" | "sent" | "declined" | "closed";
  readonly answer: { readonly by: Principal; readonly at: number } | null;
  /** Sent: its pull request's address; `null` before, or not recorded. */
  readonly url: string | null;
}

const GITHUB_SEND_ASK_STATES: Readonly<Record<string, GithubSendAskActivityPayload["state"]>> = {
  open: "open",
  answered: "sent",
  declined: "declined",
};

function githubSendAskActivity(
  request: Request,
  ask: Extract<RequestAsk, { readonly kind: "github-send" }>,
  card: string | null,
): OrchestrationThreadActivity {
  const payload: GithubSendAskActivityPayload = {
    requestId: request.id,
    repo: ask.repo,
    change: ask.change,
    head: ask.head,
    branch: ask.branch,
    title: ask.title,
    body: ask.body,
    repository: ask.repository,
    reason: ask.reason,
    state: GITHUB_SEND_ASK_STATES[request.state] ?? "closed",
    answer: request.answer === undefined ? null : { by: request.answer.by, at: request.answer.at },
    url: request.answer?.url ?? null,
  };
  return activity(
    `${request.id}#github-send`,
    GITHUB_SEND_ASK_ACTIVITY_KIND,
    "Send to GitHub requested",
    { ...payload },
    card,
    request.at,
    request.seq,
  );
}

/** The activity work proposed for the Board is: one card in its run. */
export const BOARD_ASK_ACTIVITY_KIND = "board.proposed";

/**
 * What the card for work the agent proposed for the Board reads: its title and brief as proposed
 * (the person may edit both before putting it), and how the ask stands — open, put on the Board,
 * declined, who and when, or closed some other way.
 */
export interface BoardAskActivityPayload {
  readonly requestId: string;
  readonly title: string;
  readonly brief: string;
  readonly state: "open" | "put" | "declined" | "closed";
  readonly answer: { readonly by: Principal; readonly at: number } | null;
  /** Put: HQ's id of the task it became, which the card follows; `null` before, or not recorded. */
  readonly taskId: string | null;
  /**
   * A plan proposed in one go, its tasks in order, each with its plan-local key and the keys (or
   * Board task ids) it needs; `null` for a single task (`title`, `brief`). A plan's `title` and
   * `brief` are its first task's.
   */
  readonly plan: ReadonlyArray<BoardPlanTaskPayload> | null;
  /** A plan put: HQ's ids of its tasks in the plan's order; `null` before, or for a single task. */
  readonly taskIds: ReadonlyArray<string> | null;
  /**
   * Proposed for another Mate (the Chief's): that Mate, whose application's Board the card puts it
   * on, for it; `null`: this Mate's own Board.
   */
  readonly for: BoardAskFor | null;
}

/** The Mate a task is proposed for, by its project and the name its proposer said. */
export interface BoardAskFor {
  readonly projectId: string;
  readonly mateName: string;
}

/** One task of a plan proposed for the Board, as its card reads it. */
interface BoardPlanTaskPayload {
  readonly key: string;
  readonly title: string;
  readonly brief: string;
  readonly needs: ReadonlyArray<string>;
}

const BOARD_ASK_STATES: Readonly<Record<string, BoardAskActivityPayload["state"]>> = {
  open: "open",
  answered: "put",
  declined: "declined",
};

function boardAskActivity(
  request: Request,
  ask: Extract<RequestAsk, { readonly kind: "board" | "board-plan" }>,
  card: string | null,
): OrchestrationThreadActivity {
  const plan = ask.kind === "board-plan" ? ask.tasks : null;
  const first = plan?.[0];
  const payload: BoardAskActivityPayload = {
    requestId: request.id,
    title: ask.kind === "board" ? ask.title : (first?.title ?? ""),
    brief: ask.kind === "board" ? ask.brief : (first?.brief ?? ""),
    state: BOARD_ASK_STATES[request.state] ?? "closed",
    answer: request.answer === undefined ? null : { by: request.answer.by, at: request.answer.at },
    taskId: request.answer?.taskId ?? null,
    plan,
    taskIds: request.answer?.taskIds ?? null,
    for: ask.kind === "board" ? (ask.for ?? null) : null,
  };
  return activity(
    `${request.id}#board`,
    BOARD_ASK_ACTIVITY_KIND,
    "Proposed for the Board",
    { ...payload },
    card,
    request.at,
    request.seq,
  );
}

/** A request as the asks the panels answer, and its resolution once it is no longer open. */
function requestActivities(
  request: Request,
  cardOf: CardOf,
): ReadonlyArray<OrchestrationThreadActivity> {
  const { ask } = request;
  const card = cardOf(request.runId);
  if (ask.kind === "vault" || ask.kind === "secret") return [vaultAskActivity(request, ask, card)];
  if (ask.kind === "origin") return [originAskActivity(request, ask, card)];
  if (ask.kind === "mirror") return [mirrorAskActivity(request, ask, card)];
  if (ask.kind === "github-send") return [githubSendAskActivity(request, ask, card)];
  if (ask.kind === "start") {
    const payload: StartAskActivityPayload = {
      requestId: request.id,
      start: ask.start,
      state: request.state,
      answer: request.answer?.summary,
    };
    return [
      activity(
        `${request.id}#start`,
        START_ASK_ACTIVITY_KIND,
        "Asked where to start",
        { ...payload },
        card,
        request.at,
        request.seq,
      ),
    ];
  }
  if (ask.kind === "board" || ask.kind === "board-plan")
    return [boardAskActivity(request, ask, card)];
  const asked =
    ask.kind === "approval"
      ? activity(
          `${request.id}#asked`,
          "approval.requested",
          "Approval requested",
          {
            requestId: request.id,
            // The engine keeps the driver's own word for it ("exec_command_approval").
            requestKind: requestKindFromRequestType(ask.requestKind) ?? ask.requestKind,
            detail: ask.detail,
            ...(ask.appName === undefined ? {} : { appName: ask.appName }),
            ...(ask.options === undefined ? {} : { options: ask.options }),
          },
          card,
          request.at,
          request.seq,
        )
      : ask.kind === "question"
        ? activity(
            `${request.id}#asked`,
            "user-input.requested",
            "User input requested",
            {
              requestId: request.id,
              questions: ask.questions,
              // A question its agent does not wait on is one V1 asks by message: dismissible.
              ...(ask.dismissible ? { responseMode: "message" } : {}),
            },
            card,
            request.at,
            request.seq,
          )
        : null;
  if (asked === null) return [];
  if (request.state === "open" && request.answerable) return [asked];
  const answer = request.answer;
  const answered =
    answer?.answers === undefined
      ? {}
      : {
          answers: answer.answers,
          ...(answer.attachmentsByQuestionId === undefined
            ? {}
            : { attachmentsByQuestionId: answer.attachmentsByQuestionId }),
          ...(answer.by.kind === "person" ? { by: answer.by.subject } : {}),
        };
  const resolved = activity(
    `${request.id}#resolved`,
    ask.kind === "approval" ? "approval.resolved" : "user-input.resolved",
    answer?.summary ?? "Resolved",
    { requestId: request.id, ...answered },
    card,
    answer?.at ?? request.at,
    request.rev,
  );
  const pictures = Object.values(answer?.attachmentsByQuestionId ?? {}).flat();
  if (ask.kind !== "question" || answer?.answers === undefined || pictures.length === 0)
    return [asked, resolved];
  // The answer's pictures, as V1 records an answer that carries them.
  return [
    asked,
    resolved,
    activity(
      `${request.id}#answer-pictures`,
      "user-input.answer-submitted",
      "Question answer submitted",
      {
        requestId: request.id,
        answers: answer.answers,
        questionTextById: Object.fromEntries(
          ask.questions.flatMap((question) => {
            const { id, question: text } = (question ?? {}) as { id?: unknown; question?: unknown };
            return typeof id === "string" && typeof text === "string" ? [[id, text]] : [];
          }),
        ),
        attachmentsByQuestionId: answer.attachmentsByQuestionId,
        detail: pictures.map((picture) => picture.name).join("\n"),
      },
      card,
      answer.at,
      request.rev,
    ),
  ];
}

/** A mode a newer engine named and this build does not know reads as not said. */
const known = <Mode extends string>(mode: Mode | undefined): Exclude<Mode, "unknown"> | undefined =>
  mode === "unknown" ? undefined : (mode as Exclude<Mode, "unknown"> | undefined);

const shellThreadOf = (read: ProjectionReads, key: EngineConversationKey) => {
  const shell = read.fact("mateShell", key.environmentId);
  if (shell.kind !== "known") return null;
  return Option.match(shell.value.state.snapshot, {
    onNone: () => null,
    onSome: (snapshot) =>
      snapshot.threads.find((thread) => thread.id === key.conversationId) ?? null,
  });
};

/**
 * The engine compacts a long context itself once a turn ended (`/compact` as a maintenance run
 * joining it): its housekeeping, never a turn of the Mate's. It draws no card, its marker stands in
 * the card it joins, the conversation is not working on it (an empty "Abel worked 36s" stood under
 * the finishing message, production look 3), and a message sent meanwhile waits behind it. One the
 * agent worked in is the Mate's turn and no maintenance any more (the server's `RunTakenUp`): drawn
 * and working as any turn.
 */
const engineHousekeeping = (run: RunRecord): boolean =>
  run.maintenance &&
  run.joins !== null &&
  run.trigger.kind === "wake" &&
  run.trigger.cause === "compaction";

/** A held conversation's runs, oldest first, with the card each draws on. */
function cardsOf(read: ProjectionReads, conversationKey: string, header?: ConversationHeader) {
  const every = valuesOf(read, "mateEngineRun", "engineRunsIn", conversationKey).sort(
    (left, right) => left.ordinal - right.ordinal,
  );
  const byId = new Map(every.map((run) => [run.id as string, run]));
  /** The run whose turn a person's message went in: its own, or the one it was folded into. */
  const turnRunOf = (runId: string | null): string | null => {
    const end = runId === null ? undefined : byId.get(runId)?.end;
    return end?.kind === "folded" ? end.into : runId;
  };
  const hidden = engineHousekeeping;
  /** Taken back while it waited, or stopped as it was let in and its message came back. */
  const wentBack = (run: RunRecord): boolean =>
    withdrawnRun(run) ||
    (stoppedUnstarted(run) &&
      valuesOf(read, "mateEngineItem", "engineItemsIn", conversationKey).some(
        (item) => item.runId === run.id && item.kind === "person" && stoppedBack(item),
      ));
  // A run folded into a later one's turn draws no card either: its message stands with that run's.
  // Nor does one whose message went back.
  const runs = every.filter((run) => !hidden(run) && run.end?.kind !== "folded" && !wentBack(run));
  // The run whose card each run draws on, oldest first: the first of the runs it continues. A run
  // that goes on with a card's work — a turn the agent opened itself as a background job ended, a
  // note of work lost, a restart's or a usage limit's continuation — draws its own card once a run
  // on that card answered, under the answer: words said before it never stand under work done
  // after them (Milo's stress run 4A; the owner, 2026-10-12, of a usage resume: "this state, where
  // it has answer and then it's still working above is quite strange"). A run cut before it said
  // anything goes on as it worked, on its card.
  //
  // A person's message sent while a run worked, on a driver that takes it only after its turn (and
  // so queued as the next run), is part of that work as a steered one is: it stands above the
  // working card, a line of it, and its run goes on in that card (the owner, 2026-10-13: the same
  // for every agent and every message) — until a run on that card ended with an answer. Then its run
  // goes on as any continuation does, on its own card under that answer, and the message goes with
  // it: it stands where its turn begins (`placedAt`), never above an answer that did not read it
  // while its own turn's head stands alone under that answer. A message still waiting waits behind
  // the run at work now, which may have begun after it was sent (a message queued before it, taken
  // up first): it stands after every turn that began, a line of that run's card, and never moves up
  // the conversation as the queue ahead of it drains. A task's brief is a turn of its own where its
  // run took it (`personStoryAt`).
  const items = valuesOf(read, "mateEngineItem", "engineItemsIn", conversationKey);
  const briefRuns = new Set(
    items.flatMap((item) =>
      item.kind === "person" && item.runId !== null && isBrief(item.from)
        ? [item.runId as string]
        : [],
    ),
  );
  // A message steered into a run is read only where the engine says so: its agent's model took it
  // (`takenAt`), drawn in its run where it was sent. One the engine marked unread at a Stop the
  // Stop cancelled: no later turn reads it, so it stands alone under the stopped card, not read,
  // whatever runs after (b80 R3: the run ending ends any promise). Neither marked nor taken, it
  // stays where it was sent and claims nothing: what the agent did after it says nothing of
  // whether it read it. One its agent took after its run ended (into its next turn, as Claude
  // does with a message that came as the turn ended) stands where it was taken, in the turn that
  // took it.
  const steeredPast = new Map<string, MessagePlace>();
  for (const item of items) {
    if (item.kind !== "person" || item.delivery.state !== "steered" || item.runId === null)
      continue;
    const run = byId.get(item.runId);
    if (run?.state !== "ended" || run.endedAt === null) continue;
    const takenAt = item.delivery.takenAt;
    if (item.delivery.unread === undefined) {
      if (takenAt === undefined || takenAt <= run.endedAt) continue;
      const taker = every.find(
        (later) =>
          later.id !== run.id &&
          later.startedAt !== null &&
          later.startedAt <= takenAt &&
          (later.endedAt === null || later.endedAt >= takenAt),
      );
      if (taker !== undefined) steeredPast.set(item.id, { at: takenAt, runId: taker.id });
      continue;
    }
    steeredPast.set(item.id, {
      at: run.endedAt,
      runId: null,
      stoppedIn: run.id,
      ...stoppedByOf(run),
    });
  }
  const roots = new Map<string, RunRecord>();
  /**
   * Where a queued message stands, by its run, where that is not where it was sent: where its own
   * turn begins, the card it waited behind having answered before its run took it (the run's
   * start, else that answer's end); or, still waiting behind a run begun after it was sent, where
   * that run began, under the message that heads it.
   */
  const placed = new Map<string, number>();
  /**
   * The run a person's message waits behind: once its own run began, the one it was queued behind
   * (`queuedBehind`); still waiting, the newest run begun since, unless that ended before it was sent.
   */
  const waitsBehind = (run: RunRecord): RunRecord | undefined => {
    if (run.startedAt !== null) return queuedBehind(runs, run);
    const newest = runs.findLast(
      (earlier) => earlier.ordinal < run.ordinal && earlier.startedAt !== null,
    );
    return newest !== undefined && (newest.endedAt === null || newest.endedAt > run.queuedAt)
      ? newest
      : undefined;
  };
  /** When each card's first answer ended, by its root run. */
  const answered = new Map<string, number>();
  for (const run of every) {
    if (hidden(run)) {
      const joined = run.joins === null ? undefined : roots.get(run.joins);
      roots.set(run.id, joined ?? run);
      continue;
    }
    const queued =
      run.joins === null && run.trigger.kind === "person" && !briefRuns.has(run.id)
        ? waitsBehind(run)
        : undefined;
    const behind = queued === undefined ? undefined : (roots.get(queued.id) ?? queued);
    const continues = behind ?? (run.joins === null ? undefined : roots.get(run.joins));
    const answeredAt = continues === undefined ? undefined : answered.get(continues.id);
    const root = continues === undefined || answeredAt !== undefined ? run : continues;
    if (behind !== undefined && answeredAt !== undefined)
      placed.set(run.id, run.startedAt ?? answeredAt);
    else if (queued?.startedAt != null && queued.startedAt >= run.queuedAt)
      placed.set(run.id, queued.startedAt);
    roots.set(run.id, root);
    // A run still working may name its words so far its answer: only its end answers the card.
    if (
      run.state === "ended" &&
      run.summary.answerItemId !== null &&
      run.endedAt !== null &&
      !answered.has(root.id)
    )
      answered.set(root.id, run.endedAt);
  }
  const rootOf = (run: RunRecord): RunRecord => roots.get(run.id) ?? run;
  const cardOf: CardOf = (runId) => {
    if (runId === null) return null;
    const run = byId.get(runId);
    return run === undefined ? runId : rootOf(run).id;
  };
  /**
   * Where a queued message stands (`placed`); none where it was sent. A message folded into a
   * later run's turn goes with that run (`turnRunOf`).
   */
  const placedAt = (runId: string | null): number | null => {
    const turnRun = turnRunOf(runId);
    return turnRun === null ? null : (placed.get(turnRun) ?? null);
  };
  /**
   * Where a person's message stands, where that is not where it was sent: a steered one a Stop
   * left unread (`steeredPast`), alone under the stopped card; else a queued one (`placedAt`).
   */
  const messagePlace = (item: Extract<Item, { kind: "person" }>): MessagePlace | null => {
    const steered = steeredPast.get(item.id);
    if (steered !== undefined) return steered;
    const at = placedAt(item.runId);
    return at === null ? null : { at };
  };
  // The turn is the live run; a queued run is a message waiting its turn (behind a working run, or
  // held by a usage-limit pause), never the work Stop ends.
  const activeRun = header?.activeRunId == null ? null : (byId.get(header.activeRunId) ?? null);
  const newestRun = header?.latestRunId == null ? null : (byId.get(header.latestRunId) ?? null);
  // A message taken back never happened: the latest turn is the one before it.
  const latestRun =
    newestRun !== null && wentBack(newestRun)
      ? (every.findLast((run) => run.ordinal < newestRun.ordinal && !wentBack(run)) ?? null)
      : newestRun;
  const compacting = activeRun !== null && hidden(activeRun);
  const active = compacting ? null : activeRun;
  // The turn the compaction joined stays the latest one, over as it ended.
  const latest =
    latestRun !== null && hidden(latestRun) ? (byId.get(latestRun.joins ?? "") ?? null) : latestRun;
  const status = header?.runStatus === "unknown" ? "stopped" : (header?.runStatus ?? "stopped");
  // Its latest run queued with nothing at work and no usage limit or archive holding the queue:
  // the engine is taking the person's message up, so the session is starting, not ready.
  const starting =
    status === "ready" &&
    active === null &&
    latest?.state === "queued" &&
    header?.pausedUntil === null &&
    header.archived !== true;
  // The header is sent again as its notice settles, the run's own record is not.
  const settled = latest === newestRun && header?.runStatus === "ready";
  const turn: HeldTurn = {
    latestTurn: latest === null ? null : latestTurnOf(latest, rootOf(latest), settled),
    latestRunId: latest?.id ?? null,
    status: starting ? "starting" : status,
    activeTurnId: active === null ? null : rootOf(active).id,
    workedFrom: active === null ? null : runWorkedFrom(active),
    runtimeMode: known(header?.runtimeMode) ?? null,
    sessionAt: iso(latest?.endedAt ?? latest?.queuedAt ?? 0),
  };
  // Nothing of the person's is at work while the engine compacts.
  return {
    runs,
    rootOf,
    cardOf,
    messagePlace,
    turnRunOf,
    latest,
    turn: compacting ? { ...turn, status: "ready" as const } : turn,
    withdrawn: (runId: string): boolean => {
      const run = byId.get(runId);
      return run !== undefined && wentBack(run);
    },
    holds: (runId: string): boolean => byId.has(runId),
  };
}

/**
 * The run a person sees on a card: the one at work there, else the last that worked there; the card
 * itself while the conversation's records are not held.
 */
export function engineRunSeen(
  read: ProjectionReads,
  key: EngineConversationKey,
  card: string,
): string {
  const conversationKey = engineConversationId(key);
  const conversation = read.fact("mateEngineConversation", conversationKey);
  if (conversation.kind !== "known") return card;
  const activeId = conversation.value.header.activeRunId;
  const { runs, rootOf } = cardsOf(read, conversationKey);
  const active = runs.find((run) => run.id === activeId);
  const onCard = (run: RunRecord) => rootOf(run).id === card;
  if (active !== undefined && onCard(active)) return active.id;
  return runs.findLast((run) => run.startedAt !== null && onCard(run))?.id ?? card;
}

/**
 * The run a Stop on a turn ends: the live run drawn on that card (a run that continues another
 * draws on its root's, which ended), else the last that worked there.
 */
export function engineStopTarget(
  read: ProjectionReads,
  key: EngineConversationKey,
  turnId: string,
): string {
  if (read.fact("mateEngineConversation", engineConversationId(key)).kind !== "known")
    throw new Error("Open the conversation before stopping its run.");
  return engineRunSeen(read, key, turnId);
}

/**
 * The run a message sent now goes into, as V1 sends a message into its running turn: the run that
 * works (or waits on the person) while the session it runs in can take a message — with pictures
 * or files only where its steer carries them; else none, and the message is the next run.
 */
export function engineSteerTarget(
  read: ProjectionReads,
  key: EngineConversationKey,
  attachments = false,
): string | null {
  const standing = engineSendStandingOf(read, key);
  return (attachments ? standing.steersAttachments : standing.steers) ? standing.working : null;
}

/**
 * Since when the engine compacts the conversation's context on its own (`engineHousekeeping`), in
 * ms; null while it does not.
 */
export function engineCompactingSince(
  read: ProjectionReads,
  key: EngineConversationKey,
): number | null {
  const conversation = read.fact("mateEngineConversation", engineConversationId(key));
  // Unread, nothing says the engine compacts: the row it would draw waits for the record.
  if (conversation.kind !== "known") return null;
  const { activeRunId } = conversation.value.header;
  if (activeRunId == null) return null;
  const run = read.fact("mateEngineRun", engineFactId(key.environmentId, activeRunId));
  if (run.kind !== "known" || !engineHousekeeping(run.value)) return null;
  return run.value.startedAt ?? run.value.queuedAt;
}

/** What a message sent into a conversation now meets: the run at work, and whether its session takes a message. */
export interface EngineSendStanding {
  /** The run at work (or waiting on the person); none while nothing works. */
  readonly working: string | null;
  readonly steers: boolean;
  /** Its steer carries pictures and files (`steerAttachments`). */
  readonly steersAttachments: boolean;
  /** A usage limit holds its queue until a reset it knows; one it does not know, a send lifts. */
  readonly held: boolean;
}

const NOTHING_WORKS: EngineSendStanding = {
  working: null,
  steers: false,
  steersAttachments: false,
  held: false,
};

export function engineSendStandingOf(
  read: ProjectionReads,
  key: EngineConversationKey,
): EngineSendStanding {
  const conversation = read.fact("mateEngineConversation", engineConversationId(key));
  if (conversation.kind !== "known") return NOTHING_WORKS;
  const { session, activeRunId, pausedUntil } = conversation.value.header;
  const held = typeof pausedUntil === "number";
  if (activeRunId == null) return { ...NOTHING_WORKS, held };
  // The engine's own compaction takes no message (its steer is refused): one sent now waits.
  const steers = session?.steer === true && engineCompactingSince(read, key) === null;
  return {
    working: activeRunId,
    steers,
    steersAttachments: steers && session?.steerAttachments === true,
    held,
  };
}

/**
 * Whether a message sent now waits in the queue behind the run at work, its own run next: a run
 * works and the message does not go into it (`engineSteerTarget`), or it was sent to wait (`own`).
 * It is queued from its first frame, as its run will be.
 */
export function engineSendWaits(
  standing: EngineSendStanding,
  send: { readonly attachments: boolean; readonly own: boolean },
): boolean {
  if (standing.held) return true;
  if (standing.working === null) return false;
  return send.own || !(send.attachments ? standing.steersAttachments : standing.steers);
}

/** A held conversation's turn as its own records say it: the live run, on the card it draws on. */
interface HeldTurn {
  /** Its latest run's turn, named by the card it draws on (`latestRunId`'s, or the one it joins). */
  readonly latestTurn: OrchestrationLatestTurn | null;
  /** The run `latestTurn` is of: a row names runs, so it is compared with this, never the card. */
  readonly latestRunId: string | null;
  readonly status: "starting" | "running" | "error" | "ready" | "stopped";
  readonly activeTurnId: string | null;
  /** Where its run on counts its work from (`runWorkedFrom`). */
  readonly workedFrom?: string | null;
  /**
   * When its session last moved: its latest run queued or ended. It moves with the runs alone, never
   * with the menu row's changes, which include the person's own queued message; the composer reads
   * a moved session as the engine taking its send (`hasServerAcknowledgedLocalDispatch`).
   */
  readonly sessionAt: string;
  /** The access the engine's record holds once a person set it: what the next run works with. */
  readonly runtimeMode?: RuntimeMode | null;
  /** Archived, as its header says: the menu's row never says so. */
  readonly archived?: boolean;
  /** Where the conversation stands, as its header says it with these records. */
  readonly stands?: ConversationStands;
}

/** The engine conversation, held or not, as the thread the view draws. */
function engineThreadOf(
  read: ProjectionReads,
  key: EngineConversationKey,
): OrchestrationThread | null {
  const conversation = read.fact("mateEngineConversation", engineConversationId(key));
  if (conversation.kind !== "known") return null;
  const { header } = conversation.value;
  const conversationKey = engineConversationId(key);
  const { runs, rootOf, cardOf, messagePlace, turnRunOf, latest, turn, withdrawn, holds } = cardsOf(
    read,
    conversationKey,
    header,
  );
  const items = valuesOf(read, "mateEngineItem", "engineItemsIn", conversationKey).sort(
    (left, right) => placeOf(left) - placeOf(right),
  );
  const requests = valuesOf(read, "mateEngineRequest", "engineRequestsIn", conversationKey).sort(
    (left, right) => left.seq - right.seq,
  );
  const messages: EngineMessage[] = [];
  const activities: OrchestrationThreadActivity[] = [];
  const runById = new Map(runs.map((run) => [run.id as string, run]));
  // Runs another message was folded into: its own run is not among those that draw a card.
  const joined = new Set(
    items.flatMap(({ runId }) => (turnRunOf(runId) === runId ? [] : [turnRunOf(runId)])),
  );
  const waitsOfRun = waitsIn(runById, joined);
  // A message folded into a later run's turn starts, or never starts, with that run.
  const neverStarted: NeverStarted = (runId) => {
    const turnRun = turnRunOf(runId);
    const run = turnRun === null ? undefined : runById.get(turnRun);
    return run !== undefined && run.state === "ended" && run.startedAt === null;
  };
  // Not read yet, none, or its application not read yet (`placedMateName` unsettled): the row names the Mate as HQ does until the navigation knows its project and application.
  const mateNamesOf: MateNamesOf = (projectId) => {
    const named = placedMateName(read, projectId, "");
    if (named === undefined || named.name === "" || !named.settled) return undefined;
    return { mateName: named.name, projectName: named.app ?? "" };
  };
  // Only admission ends a run failed before anything of it ran; a run taken back while it waited
  // ended before it was admitted.
  const wentBack: NeverStarted = (runId) => {
    const turnRun = turnRunOf(runId);
    if (turnRun === null) return false;
    return (
      withdrawn(turnRun) || (neverStarted(runId) && runById.get(turnRun)?.end?.kind === "failed")
    );
  };
  // A call whose work the person stopped: Stop ends the call failed and the work stopped.
  const stoppedCalls = new Set(
    items.flatMap((item) =>
      item.kind === "work" && item.status === "stopped" && item.call !== undefined
        ? [item.call as string]
        : [],
    ),
  );
  // The notes that went back as answers to other Mates' messages, each by its `mate.answer` marker.
  const answers = new Map(
    items.flatMap((item) =>
      item.kind === "marker" && item.marker.answer !== undefined
        ? [
            [
              item.marker.answer.item as string,
              { to: item.marker.answer.to, followUp: item.marker.answer.followUp === true },
            ] as const,
          ]
        : [],
    ),
  );
  // Messages that stand at one place (folded into one turn, or waiting under the head of the run
  // at work) keep the order they were sent in: each a millisecond after the one sent before it.
  // Items come in their order (`placeOf`).
  const sentBefore = new Map<number, number>();
  const placedInOrder = (item: Extract<Item, { kind: "person" }>): MessagePlace | null => {
    const place = messagePlace(item);
    if (place === null) return null;
    const before = sentBefore.get(place.at) ?? 0;
    sentBefore.set(place.at, before + 1);
    return { ...place, at: place.at + before };
  };
  // A try the limit refused again says nothing new: the card keeps the limit's first words.
  const refusedTries = new Set(runs.filter(refusedUsageTry).map((run) => run.id as string));
  const waitsFor = waitsForIn(header, turnRunOf, (runId) => runById.get(runId)?.startedAt ?? null);
  // An engine that says what a message waits for says too whether its agent reports taking one.
  const pickupUnreported =
    header.waits !== undefined && header.session !== null && header.session.steerTaken !== true;
  // Messages the agent moved behind their turn (`queue_after_this`): each one's queued copy.
  const movedHere = new Set(
    items.flatMap((item) =>
      item.kind === "person" && item.movedTo !== undefined && item.delivery.state === "steered"
        ? [item.movedTo as string]
        : [],
    ),
  );
  for (const item of items) {
    if (item.runId !== null && refusedTries.has(item.runId)) continue;
    // Words that came back in a turn older than the window: its author's to take, drawn nowhere.
    if (item.kind === "person" && item.back !== undefined && !holds(item.runId ?? "")) continue;
    const itsRun = runById.get(turnRunOf(item.runId) ?? "");
    const again =
      item.kind === "person" &&
      item.delivery.state === "refused" &&
      itsRun !== undefined &&
      !goesOnByPress(itsRun)
        ? saidAgain(itsRun, item, runs, items)
        : undefined;
    const opened = messageOf(
      // Said again by a later turn, it arrived as that turn's message did.
      again === undefined || item.kind !== "person" ? item : { ...item, delivery: again },
      cardOf,
      neverStarted,
      waitsOfRun,
      wentBack,
      mateNamesOf,
      (itemId) => answers.get(itemId),
      (runId) => runById.get(turnRunOf(runId) ?? runId)?.startedAt ?? null,
      placedInOrder,
    );
    const waiting = item.kind === "person" ? waitsFor(item) : undefined;
    const untold =
      pickupUnreported &&
      item.kind === "person" &&
      item.delivery.takenAt === undefined &&
      (item.delivery.state === "steered" || item.delivery.inTurn === true);
    const message =
      opened === null
        ? null
        : {
            ...opened,
            ...(movedHere.has(item.id as string) ? { movedByAgent: true as const } : {}),
            ...(waiting === undefined ? {} : { waitsFor: waiting }),
            ...(untold ? { pickupUnreported: true as const } : {}),
          };
    if (message !== null) messages.push(message);
    switch (item.kind) {
      case "call":
        activities.push(...callActivities(item, cardOf, stoppedCalls.has(item.id), mateNamesOf));
        break;
      case "work":
        activities.push(...workActivities(item, cardOf));
        break;
      case "marker": {
        // Every task of an automated Mate's one conversation starts afresh: its card marks where.
        if (
          item.marker.kind === "session-rotated" &&
          item.marker.reason === "task" &&
          key.conversationId === MATE_TASKS_CONVERSATION_ID
        )
          break;
        const marked = markerActivity(item, cardOf);
        if (marked !== null) activities.push(marked);
        break;
      }
      case "unknown": {
        const said = unknownActivity(item, cardOf);
        if (said !== null) activities.push(said);
        break;
      }
    }
  }
  for (const request of requests) activities.push(...requestActivities(request, cardOf));
  for (const run of runs) {
    const broke = usageLimitActivity(run, cardOf(run.id) ?? run.id);
    if (broke !== null) activities.push(broke);
  }
  activities.sort((left, right) => (left.sequence ?? 0) - (right.sequence ?? 0));
  activities.push(
    ...gaugeActivities(
      read,
      key,
      (itemId) => {
        const call = items.find((item) => item.id === itemId);
        return call === undefined ? null : cardOf(call.runId);
      },
      latest === null ? null : rootOf(latest).id,
      Math.max(items.at(-1)?.at ?? 0, latest?.queuedAt ?? 0),
      activities.at(-1)?.sequence ?? 0,
    ),
  );
  const shell = shellThreadOf(read, key);
  const agent = header.agent;
  const crew = engineCrewOrigin(key.conversationId, agent);
  const updatedAt = iso(Math.max(items.at(-1)?.at ?? 0, latest?.endedAt ?? latest?.queuedAt ?? 0));
  const session: OrchestrationSession = {
    threadId: key.conversationId as OrchestrationSession["threadId"],
    status: turn.status,
    providerName: (header.session?.driver ??
      agent?.driver ??
      null) as OrchestrationSession["providerName"],
    ...(agent === null
      ? {}
      : { providerInstanceId: agent.instanceId as OrchestrationSession["providerInstanceId"] }),
    runtimeMode: known(header.runtimeMode) ?? shell?.runtimeMode ?? "full-access",
    activeTurnId: turn.activeTurnId as OrchestrationSession["activeTurnId"],
    ...(header.runStatus === undefined || header.runStatus === "unknown"
      ? sessionError(RUN_STATE_UNAVAILABLE)
      : turn.latestTurn?.state !== "interrupted" &&
          (latest?.end?.kind === "failed" || latest?.end?.kind === "crashed")
        ? sessionError(latest.end.reason, latest.id)
        : sessionError(null)),
    updatedAt: turn.sessionAt,
  };
  return {
    id: key.conversationId as OrchestrationThread["id"],
    projectId: (shell?.projectId ?? key.environmentId) as OrchestrationThread["projectId"],
    title: (shell?.title ??
      (agent?.profile.kind === "crewmate"
        ? agent.profile.name
        : "Conversation")) as OrchestrationThread["title"],
    modelSelection:
      agent !== null
        ? ({
            instanceId: agent.instanceId,
            model: header.model ?? agent.model ?? shell?.modelSelection.model ?? "default",
            ...(agent.options === undefined ? {} : { options: agent.options }),
          } as OrchestrationThread["modelSelection"])
        : (shell?.modelSelection ??
          ({ instanceId: "unknown", model: "default" } as OrchestrationThread["modelSelection"])),
    // The engine's own word once a person set the mode or sent a message; V1's until then.
    runtimeMode: known(header.runtimeMode) ?? shell?.runtimeMode ?? "full-access",
    interactionMode: known(header.interactionMode) ?? shell?.interactionMode ?? "default",
    branch: shell?.branch ?? null,
    worktreePath: shell?.worktreePath ?? null,
    ...(shell?.leases === undefined ? {} : { leases: shell.leases }),
    latestTurn: turn.latestTurn,
    createdAt: shell?.createdAt ?? iso(runs[0]?.queuedAt ?? 0),
    updatedAt,
    archivedAt: header.archived ? updatedAt : null,
    settledOverride: null,
    settledAt: null,
    deletedAt: null,
    messages,
    activities,
    session,
    ...(crew === null ? {} : { crew }),
  };
}

/** What the active run's open call says on its card. */
export interface EngineLiveCall {
  readonly id: string;
  readonly startedAt: string;
  readonly title?: string;
  readonly words: string | null;
  readonly toolName: string;
  /** What kind of step it is (`callStep`). */
  readonly step: string;
}

/** A wait for a usage limit in a card: when the limit ended a run, and the run that went on. */
interface EngineLimitWait {
  readonly runId: string;
  readonly from: number;
  readonly to: number;
  /** The agent the work went on with, by its name, where it was not the one the limit held. */
  readonly on?: string;
}

/** A file of the Mate's designs a card's runs drew; no `how`: a run from before its Mate told it. */
export interface EngineDrawn {
  readonly design: string;
  readonly file: string;
  readonly how?: DrewHow;
}

/** What a card's runs drew, each file once: one a run made and a later one took away is nothing. */
function drawnOver(runs: ReadonlyArray<RunRecord>): ReadonlyArray<EngineDrawn> {
  const drawn = new Map<string, EngineDrawn>();
  for (const run of runs) {
    for (const { design, file, how: told } of run.summary.drew ?? []) {
      const key = `${design}/${file}`;
      const earlier = drawn.get(key);
      const then = told === "unknown" ? undefined : told;
      const how =
        earlier === undefined
          ? then
          : earlier.how === undefined || then === undefined
            ? undefined
            : drewThen(earlier.how, then);
      if (how === null) drawn.delete(key);
      else drawn.set(key, { design, file, ...(how === undefined ? {} : { how }) });
    }
  }
  return [...drawn.values()];
}

/** A card's typed runs, and the conversation verdict when the row names that card. */
export interface EngineRunCard {
  readonly runs: ReadonlyArray<RunRecord>;
  /** Where a usage limit held its work and it went on, oldest first. */
  readonly limitWaits: ReadonlyArray<EngineLimitWait>;
  /** Calls the active run is waiting on, straight from its open items. */
  readonly liveCalls: ReadonlyArray<EngineLiveCall>;
  readonly openerMessageId?: string;
  /**
   * The agent its latest run ran on, by its name ("Grok"), where one of its runs ran on another
   * agent than the run before it (`RunAgent.switched`), as the engine says it whichever runs are
   * loaded: a card a usage limit held on one agent and that went on with another names the one
   * that ran.
   */
  readonly agent?: string;
  readonly state?: ConversationRow["state"];
  /** Its run is at work (`conversationAtWork` of `state`): only the latest run's card can be. */
  readonly atWork?: true;
  /**
   * The Drafts the server says its runs are about (`Run.about`, what the runs they join are about
   * included), each once in order: what its head names first once it is over.
   */
  readonly about?: ReadonlyArray<RunDraft>;
  /**
   * The files of the Mate's designs its runs' agent changed while they worked, however it wrote
   * them (a command, a subagent), each once in the order the server first saw it, with what became
   * of it over all of them (`RunSummary.drew`); absent: none.
   */
  readonly drew?: ReadonlyArray<EngineDrawn>;
  /**
   * The Draft whose merge woke it: its opening run a merged Draft's wake started
   * (`DRAFT_MERGED_WAKE`), which joins no run, so that Draft leads the run's `about`.
   */
  readonly wokeByMerge?: RunDraft;
  /**
   * While its own run runs, waits on the person, or its own work goes on after it, what its head
   * names: the Drafts its own runs are about among those its conversation works on as the row says
   * (`workingOn`, the answer every Draft's card reads), never one only another card's work is for.
   */
  readonly workingOn?: ReadonlyArray<RunDraft>;
  /**
   * The changes its runs' helpers left (`draftLeftByCall`): the Drafts they pushed to, handed over
   * or were refused on, and the setup changes they proposed, with their application where the call
   * named one.
   */
  readonly helpersLeft?: ReadonlyArray<LeftDraft>;
  /** Whether it holds any of its runs' background work: then that work says what it waits on. */
  readonly holdsWork?: true;
  /**
   * Its runs over, the background work they started that still runs, by what it is: the card waits
   * on it, from the same change that ended its run (the row's word on it comes a moment later).
   */
  readonly waitsOn?: EngineCardWait;
}

/**
 * What a card whose runs are over still waits on: its helpers. A command the Mate left running
 * as its turn ended is its job, never waited on (the server's row reads the same).
 */
export interface EngineCardWait {
  readonly helpers: number;
}

/** An engine conversation whose record has not come yet: it holds no runs. */
const NO_CARDS: Readonly<Record<string, EngineRunCard>> = Object.freeze({});

/** Each helper call's change left (`draftLeftByCall`), decoded once per item as the fact holds it. */
const helperDraftsLeft = new WeakMap<Item, LeftDraft | null>();
const helperDraftLeft = (item: Extract<Item, { kind: "call" }>): LeftDraft | null => {
  const known = helperDraftsLeft.get(item);
  if (known !== undefined) return known;
  const [call] = collectZeropsCalls(
    callActivities(item, () => null),
    null,
  );
  const left = (call === undefined ? undefined : draftLeftByCall(call)) ?? null;
  helperDraftsLeft.set(item, left);
  return left;
};

/**
 * The typed runs and the active run's open calls, joined to their card. A conversation whose record
 * has not come holds none yet: its cards are empty, never missing, so a run is drawn the same way
 * before its record lands and after.
 */
export const engineRunCards: Projection<
  EngineConversationKey,
  Readonly<Record<string, EngineRunCard>>
> = {
  name: "engineRunCards",
  keyOf: engineConversationId,
  equals: sameValue,
  derive: (read, key) => {
    const id = engineConversationId(key);
    const conversation = read.fact("mateEngineConversation", id);
    if (conversation.kind !== "known") return NO_CARDS;
    const activeRunId = conversation.value.header.activeRunId;
    const { runs, cardOf } = cardsOf(read, id);
    const cards: Record<
      string,
      {
        runs: RunRecord[];
        limitWaits: ReadonlyArray<EngineLimitWait>;
        liveCalls: EngineLiveCall[];
        openerMessageId?: string;
        agent?: string;
        state?: ConversationRow["state"];
        atWork?: true;
        about?: ReadonlyArray<RunDraft>;
        drew?: ReadonlyArray<{ readonly design: string; readonly file: string }>;
        wokeByMerge?: RunDraft;
        workingOn?: ReadonlyArray<RunDraft>;
        helpersLeft?: LeftDraft[];
        holdsWork?: true;
        waitsOn?: EngineCardWait;
      }
    > = {};
    for (const run of runs)
      (cards[cardOf(run.id) ?? run.id] ??= { runs: [], limitWaits: [], liveCalls: [] }).runs.push(
        run,
      );
    for (const card of Object.values(cards)) {
      card.limitWaits = limitWaitsOf(card.runs);
      const about = turnSubject(card.runs.flatMap((run) => run.about ?? []));
      if (about.length > 0) card.about = about;
      const drew = drawnOver(card.runs);
      if (drew.length > 0) card.drew = drew;
      // The helpers its runs left working, once they are over: a monitor watches for hours, and a
      // command the Mate left running is its job, not its turn's work (Karel, 2026-12-20: Finn's
      // leftover `zcp work` held Draft #1's Accept); neither is waited on.
      let helpers = 0;
      const liveItems: Item[] = [];
      for (const run of card.runs)
        for (const itemId of read.index(
          "engineItemsOfRun",
          engineFactId(key.environmentId, run.id),
        )) {
          const item = read.fact("mateEngineItem", itemId);
          if (item.kind !== "known") continue;
          if (run.id === activeRunId && item.value.by.kind !== "helper") liveItems.push(item.value);
          if (
            item.value.kind === "call" &&
            item.value.by.kind === "helper" &&
            item.value.tool.name.startsWith("zerops_")
          ) {
            const left = helperDraftLeft(item.value);
            if (
              left !== null &&
              !(card.helpersLeft ??= []).some((held) => sameRunDraft(held, left))
            )
              card.helpersLeft.push(left);
          }
          if (item.value.kind !== "work") continue;
          card.holdsWork = true;
          // What runs, or waits on the person, as the server's row reads it (`WORK_ALIVE`): an idle
          // helper rests, resumable, so its card closes (the helpers' surface says Idle).
          // A helper's own command is its helper's work (Milo's third stress run).
          if (
            WORK_ALIVE.has(item.value.status) &&
            (item.value.workKind === "helper" || item.value.by.kind === "helper")
          )
            helpers += 1;
        }
      const live = liveRunActivity(
        liveItems.sort((a, b) => a.seq - b.seq),
        () => null,
      );
      if (live.kind === "calls")
        card.liveCalls = live.calls.map((call) => ({
          id: call.id,
          startedAt: iso(call.at),
          ...(call.presentation?.title === undefined ? {} : { title: call.presentation.title }),
          words: call.words,
          toolName: call.tool.name,
          step: call.step,
        }));
      if (card.runs.at(-1)?.state === "ended" && helpers > 0) card.waitsOn = { helpers };
      const ranOn = card.runs.findLast((run) => run.agent !== undefined)?.agent;
      const switched = card.runs.some((run) => run.agent?.switched === true);
      const agent = ranOn !== undefined && switched ? agentNameOf(ranOn.driver) : null;
      if (agent !== null) card.agent = agent;
      const first = card.runs[0];
      const merged =
        first?.trigger.kind === "wake" && first.trigger.cause === DRAFT_MERGED_WAKE
          ? first.about?.[0]
          : undefined;
      if (merged !== undefined) card.wokeByMerge = merged;
      if (first?.trigger.kind !== "person") continue;
      const opener = read.fact(
        "mateEngineItem",
        engineFactId(key.environmentId, first.trigger.itemId),
      );
      if (opener.kind === "known" && opener.value.kind === "person")
        card.openerMessageId = personMessageId(opener.value);
    }
    const row = read.fact("mateEngineRow", engineFactId(key.environmentId, key.conversationId));
    if (row.kind === "known" && row.value.latestRun !== null) {
      const current = cardOf(row.value.latestRun.id);
      const card = current === null ? undefined : cards[current];
      if (card !== undefined && card.runs.at(-1)?.id === row.value.latestRun.id) {
        card.state = row.value.state;
        const atWork = conversationAtWork(row.value.state);
        if (atWork) card.atWork = true;
        // A card over, whose row works on another's background work, works on nothing itself; one
        // at work, or waiting on the person (a run waiting on an approval is still that run at
        // work), works on what its own runs are about of what the row works on, never on a Draft
        // another card's work still runs for, nor one its turn handed over and its card offers.
        if (
          (atWork || row.value.state.kind === "waiting") &&
          (card.runs.at(-1)?.state !== "ended" || card.waitsOn !== undefined)
        ) {
          const rowWorksOn = workingOn(row.value.state);
          card.workingOn = (card.about ?? []).filter((draft) =>
            rowWorksOn.some((held) => sameRunDraft(held, draft)),
          );
        }
      }
    }
    return cards;
  },
};

const NO_WORDS_BACK: ReadonlyArray<EngineWordsBack> = Object.freeze([]);

/** Whose a message is that came back, and what brought it back (`EngineWordsBack.kept`). */
function keptFor(item: PersonItem, run: RunRecord | undefined): EngineWordsBack["kept"] {
  const { back } = item;
  if (back === undefined || item.by.kind !== "person" || item.by.principal.kind !== "person")
    return undefined;
  const why = item.delivery.why ?? (run?.end?.kind === "failed" ? run.end.reason : undefined);
  return {
    author: item.by.principal.subject,
    ...(back.why === "stopped" && back.by?.kind === "person" ? { stoppedBy: back.by.subject } : {}),
    ...(back.why === "refused" && why !== undefined ? { why } : {}),
  };
}

/**
 * A conversation's messages whose words went back to their sender, oldest first: the mate door's
 * `engineWordsBack`.
 */
export function wordsBackOf(
  read: ProjectionReads,
  key: EngineConversationKey,
): ReadonlyArray<EngineWordsBack> {
  const id = engineConversationId(key);
  if (read.fact("mateEngineConversation", id).kind !== "known") return NO_WORDS_BACK;
  const every = valuesOf(read, "mateEngineRun", "engineRunsIn", id);
  const runs = new Map(every.map((run) => [run.id as string, run]));
  const items = valuesOf(read, "mateEngineItem", "engineItemsIn", id);
  const movedFrom = new Map(
    items.flatMap((item) =>
      item.kind === "person" && item.movedTo !== undefined ? [[item.movedTo, item] as const] : [],
    ),
  );
  /** The message as its person sent it, before each move of the agent's (`queue_after_this`). */
  const sentAs = (item: PersonItem): PersonItem => {
    const before = movedFrom.get(item.id);
    return before === undefined ? item : sentAs(before);
  };
  const back = [...items]
    .sort((left, right) => placeOf(left) - placeOf(right))
    .flatMap((item): EngineWordsBack[] => {
      if (item.kind !== "person" || item.runId === null) return [];
      // Another Mate's words and HQ's are no person's to send again.
      if (item.from.kind === "mate") return [];
      // Only the start of its words came: it goes back once they are read whole.
      if (item.cut?.part === "text") return [];
      // A Board send keeps its mark: the composer puts `/board` back where it still applies.
      const board = item.from.kind === "aimed" && item.from.board === true;
      const sent = sentAs(item);
      const own = runs.get(item.runId);
      const kept = keptFor(item, own);
      const entry = (withdrawn: boolean): EngineWordsBack => ({
        messageId: personMessageId(item),
        ...(sent === item ? {} : { sentId: personMessageId(sent) }),
        // What its crew sent along is the crew's to say again (`own`).
        text: item.own?.text ?? item.text,
        withdrawn,
        ...(item.back === undefined
          ? {}
          : {
              runId: item.runId as string,
              itemId: item.id,
              ...(kept === undefined ? {} : { kept }),
              ...(item.takenBack === true ? { taken: true as const } : {}),
            }),
        ...(board ? { forBoard: true as const } : {}),
        attachments: item.own?.attachments ?? item.attachments,
        ...(item.from.kind === "aimed" && item.from.about?.kind === "change"
          ? { about: item.from.about }
          : {}),
      });
      // Taken back after the Stop that left it unread: its words go back as a withdrawn one's do.
      if (item.takenBack === true && item.back === undefined)
        return [{ ...entry(true), pressed: true }];
      // Its crew's to send again, never its author's (`delivery.crew`).
      if (item.delivery.state !== "refused" || item.delivery.crew === true) return [];
      // Its turn is older than the window: the message says itself who may have it.
      if (own === undefined && item.back !== undefined)
        return [
          {
            ...entry(stoppedBack(item)),
            ...(item.back.why === "stopped" ? { byAnother: true as const } : {}),
          },
        ];
      // A message folded into a later run's turn went, or went back, with that run.
      const run = own?.end?.kind === "folded" ? runs.get(own.end.into) : own;
      if (run === undefined) return [];
      // The engine's own word also where its run was let in, or began as the agent's turn.
      const withdrawn = withdrawnRun(run) || stoppedBack(item);
      const refused = run.state === "ended" && run.startedAt === null && run.end?.kind === "failed";
      if (withdrawn && !tookBack(run, item)) return [{ ...entry(true), byAnother: true }];
      if (withdrawn) return [entry(true)];
      // A press's words name nothing of their own: the message it went on with goes back.
      if (goesOnByPress(run)) return [];
      const again = saidAgain(run, item, every, items);
      const refusedInTurn =
        run.startedAt !== null && (item.back?.why === "refused" || again !== undefined);
      if (!refused && !refusedInTurn) return [];
      return again === undefined ? [entry(false)] : [{ ...entry(false), saidAgain: true }];
    });
  return back.length === 0 ? NO_WORDS_BACK : back;
}

// The row can precede the records. Its run can also share an earlier run's turn ID.
const failureRun = Symbol("failureRun");
const sessionError = (lastError: OrchestrationSession["lastError"], run?: RunRecord["id"]) => ({
  lastError,
  [failureRun]: run ?? ("not-known" as const),
});

declare const shown: unique symbol;
type CardFailure<W extends "shown" | "not-shown" | "not-known"> = {
  readonly word: W;
  readonly [shown]: W;
  readonly run: RunRecord["id"] | "not-known";
};

/** A card reports only its last run's failure, including a refusal before the run started. */
export function engineCardsShowError(
  cards: Readonly<Record<string, EngineRunCard>>,
  session: (OrchestrationSession & Partial<ReturnType<typeof sessionError>>) | null | undefined,
) {
  const run = session?.[failureRun] ?? "not-known";
  if (run === "not-known") return { word: "not-known", run } as CardFailure<"not-known">;
  const reported = Object.values(cards).some((card) => {
    const last = card.runs.at(-1);
    return last?.id === run && (last.end?.kind === "failed" || last.end?.kind === "crashed");
  });
  return reported
    ? ({ word: "shown", run } as CardFailure<"shown">)
    : ({ word: "not-shown", run } as CardFailure<"not-shown">);
}

/** What a card's runs' calls came to, as the server counts them (`RunSummary`). */
export interface EngineCardCounts {
  readonly calls: Readonly<Record<string, number>>;
  readonly tools: Readonly<Record<string, number>>;
  /** Files edited, each once; `null` when a summary did not count them. */
  readonly edited: number | null;
  /** Its looks in the browser at the Mate's own designs (`RunSummary.designLooks`), summed. */
  readonly designLooks?: { readonly calls: number; readonly screens: number };
  /** A run of the card answered the person in words. */
  readonly answered?: boolean;
}

/**
 * A card whose runs were not held whole when it painted: its worked line counts its effort from its
 * runs' summaries, whatever of them is held, and its scroll holds the lines from `since` through
 * `through` (times; `null` is its start, or its end) — the rest page in as it opens and reaches
 * them, through the pages of the run each way names (`pageRuns`): one run at a time, in the order
 * the card draws them.
 */
export interface EngineCardPaging {
  /** The run its scroll reads its next page from, each way; null where it holds every line. */
  readonly pageRuns: { readonly earlier: string | null; readonly later: string | null };
  readonly counts: EngineCardCounts;
  /** Whether its runs did anything its scroll draws: its "Show work" has something to open. */
  readonly hasWork: boolean;
  /** Whether any of its lines are held: none until its card first opens. */
  readonly holdsLines: boolean;
  readonly since: string | null;
  readonly through: string | null;
  readonly reading: "earlier" | "later" | null;
  /** Whether the last page asked of a run of it did not come: only a read that failed says so. */
  readonly failed: boolean;
  /**
   * Whether a run of it is still reading what its closed card draws, after its snapshot: its
   * result's rows are not yet what they will be.
   */
  readonly outcomeUnread: boolean;
}

const sumInto = (into: Record<string, number>, counts: Readonly<Record<string, number>>) => {
  for (const [name, count] of Object.entries(counts)) into[name] = (into[name] ?? 0) + count;
};

/**
 * What a card's runs' calls came to, as the server counts them from its items (`RunSummary`): the
 * one count of a card's effort, live and after a reload alike, whatever of its items is held.
 */
export function engineCardCounts(runs: ReadonlyArray<RunRecord>): EngineCardCounts {
  const calls: Record<string, number> = {};
  const tools: Record<string, number> = {};
  let edited: number | null = 0;
  const designLooks = { calls: 0, screens: 0 };
  for (const run of runs) {
    designLooks.calls += run.summary.designLooks?.calls ?? 0;
    designLooks.screens += run.summary.designLooks?.screens ?? 0;
    sumInto(calls, run.summary.calls);
    sumInto(tools, run.summary.tools ?? {});
    edited =
      edited === null || run.summary.edited === undefined ? null : edited + run.summary.edited;
  }
  const answered = runs.some((run) => run.summary.answerItemId != null);
  return {
    calls,
    tools,
    edited,
    ...(designLooks.calls > 0 ? { designLooks } : {}),
    ...(answered ? { answered } : {}),
  };
}

/** The cards of a conversation not held whole, by the card's id (the turn the view draws). */
export function engineCardPagingOf(
  read: ProjectionReads,
  key: EngineConversationKey,
): Readonly<Record<string, EngineCardPaging>> {
  const conversationKey = engineConversationId(key);
  const spans = [...read.index("engineSpansIn", conversationKey)].flatMap((id) => {
    const fact = read.fact("mateEngineSpan", id);
    return fact.kind === "known" ? [fact.value] : [];
  });
  if (spans.length === 0) return NO_PAGING;
  const { runs, cardOf } = cardsOf(read, conversationKey);
  /** When the run's item at `seq` happened: where its card's held lines end. */
  const timeAt = (runId: string, seq: number, otherwise: number) => {
    for (const id of read.index("engineItemsOfRun", engineFactId(key.environmentId, runId))) {
      const fact = read.fact("mateEngineItem", id);
      if (fact.kind === "known" && fact.value.seq === seq) return iso(fact.value.at);
    }
    return iso(otherwise);
  };
  const personItemsOf = (runId: string) => {
    let count = 0;
    for (const id of read.index("engineItemsOfRun", engineFactId(key.environmentId, runId))) {
      const fact = read.fact("mateEngineItem", id);
      if (fact.kind === "known" && fact.value.kind === "person") count++;
    }
    return count;
  };
  const spanOf = new Map(spans.map((span) => [span.runId as string, span]));
  /** Where a stretch that starts with `run` starts: its first line held, else its queueing. */
  const startOf = (run: RunRecord) => {
    let first = run.queuedAt;
    for (const id of read.index("engineItemsOfRun", engineFactId(key.environmentId, run.id))) {
      const fact = read.fact("mateEngineItem", id);
      if (fact.kind === "known" && fact.value.at < first) first = fact.value.at;
    }
    return iso(first);
  };
  type Stretch = Pick<EngineCardPaging, "pageRuns" | "holdsLines" | "since" | "through">;
  /**
   * The stretch from the start, or from the last run before the first gap whose start is not held,
   * through the first run whose end is not held (a run read from its start), so the next page each
   * way is always beside it.
   */
  const fromStart = (members: ReadonlyArray<RunRecord>): Stretch => {
    const laterAt = members.findIndex((member) => (spanOf.get(member.id)?.to ?? null) !== null);
    const later = laterAt === -1 ? undefined : members[laterAt];
    const earlier = (laterAt === -1 ? members : members.slice(0, laterAt + 1)).findLast(
      (member) => (spanOf.get(member.id)?.from ?? null) !== null,
    );
    const laterSpan = later === undefined ? undefined : spanOf.get(later.id);
    const earlierSpan = earlier === undefined ? undefined : spanOf.get(earlier.id);
    return {
      pageRuns: { earlier: earlier?.id ?? null, later: later?.id ?? null },
      // None until it first opens: its first run read from its start, nothing of it read yet.
      holdsLines: earlierSpan !== undefined || laterAt !== 0 || laterSpan?.to !== 0,
      since:
        earlier === undefined || earlierSpan === undefined || earlierSpan.from === null
          ? null
          : timeAt(earlier.id, earlierSpan.from, earlier.endedAt ?? earlier.queuedAt),
      through:
        later === undefined || laterSpan === undefined || laterSpan.to === null
          ? null
          : timeAt(later.id, laterSpan.to, later.queuedAt),
    };
  };
  /**
   * The stretch through the end, back through every run held whole to the first, from the end,
   * not held from its start; a run whose end is not held (read from its start, or not at all) stops
   * it at the start of the run after it, and is the one it pages back into, from its end. Read back
   * from its end, it starts no later than the run after it: a person's message queued behind it is
   * timed inside it, and stays as its pages are read.
   */
  const fromEnd = (members: ReadonlyArray<RunRecord>): Stretch => {
    const at = members.findLastIndex((member) => {
      const span = spanOf.get(member.id);
      return span !== undefined && (span.from !== null || span.to !== null);
    });
    const gap = members[at];
    const span = gap === undefined ? undefined : spanOf.get(gap.id);
    if (gap === undefined || span === undefined)
      return {
        pageRuns: { earlier: null, later: null },
        holdsLines: true,
        since: null,
        through: null,
      };
    const next = members[at + 1];
    const nextStart = next === undefined ? null : startOf(next);
    const pageStart =
      span.from === null ? null : timeAt(gap.id, span.from, gap.endedAt ?? gap.queuedAt);
    return {
      pageRuns: { earlier: gap.id, later: null },
      holdsLines: true,
      since:
        pageStart === null
          ? nextStart
          : nextStart !== null && Date.parse(nextStart) < Date.parse(pageStart)
            ? nextStart
            : pageStart,
      through: null,
    };
  };
  const cards: Record<string, EngineCardPaging> = {};
  for (const span of spans) {
    const card = cardOf(span.runId);
    if (card === null || cards[card] !== undefined) continue;
    // The card's runs in the order it draws them. Its scroll holds one stretch: from its start,
    // unless its last run's newest lines are held — a run with no span, held whole as it came
    // (any run that started after the conversation opened), live or settled, or a run's whose
    // span holds its end — when it reaches its end. From its start, a live card whose earlier run
    // was not read yet held none of its work (Filip's card, the owner, 2026-10-25), and lost what it
    // held as its live run settled.
    const members = runs.filter((member) => cardOf(member.id) === card);
    const last = members.at(-1);
    if (last === undefined) continue;
    const lastSpan = spanOf.get(last.id);
    const endHeld = lastSpan === undefined || lastSpan.to === null;
    const stretch = endHeld ? fromEnd(members) : fromStart(members);
    let hasWork = false;
    for (const member of members) {
      // Past the person's words and its answer, something it did. The words counted from the
      // run's own items (every person message is held): a loose imported run has none.
      const words = personItemsOf(member.id);
      const asked = member.trigger.kind === "person" ? Math.max(1, words) : words;
      const answered = member.summary.answerItemId === null ? 0 : 1;
      // What ended it is no work of it either: a run a usage limit or a failure cut before it did
      // anything holds the person's words and the limit's note, or the error's line, alone.
      const endNote =
        (member.end?.kind === "usage-limit" && member.summary.answerItemId === null) ||
        member.end?.kind === "failed" ||
        member.end?.kind === "crashed"
          ? 1
          : 0;
      if (
        Object.keys(member.summary.calls).length > 0 ||
        member.summary.items > asked + answered + endNote
      )
        hasWork = true;
    }
    cards[card] = {
      // Runs that did nothing have no page to read: a card of them alone read the note that ended
      // one, drew nothing of it, and said its work had not loaded.
      ...(hasWork
        ? stretch
        : {
            pageRuns: { earlier: null, later: null },
            holdsLines: true,
            since: null,
            through: null,
          }),
      counts: engineCardCounts(members),
      hasWork,
      reading:
        members.map((member) => spanOf.get(member.id)?.reading ?? null).find(Boolean) ?? null,
      failed: members.some((member) => spanOf.get(member.id)?.failed === true),
      outcomeUnread: members.some((member) => spanOf.get(member.id)?.outcomeUnread === true),
    };
  }
  return cards;
}

const NO_PAGING: Readonly<Record<string, EngineCardPaging>> = {};

/** A conversation's cards not held whole: what their worked lines count, what their scrolls hold. */
export const engineCardPaging: Projection<
  EngineConversationKey,
  Readonly<Record<string, EngineCardPaging>>
> = {
  name: "engineCardPaging",
  keyOf: engineConversationId,
  equals: sameValue,
  derive: engineCardPagingOf,
};

/** What a fault on the conversation's link says to a person, if anything. */
function faultWords(read: ProjectionReads, key: EngineConversationKey): string | null {
  const scope = engineConversationScopes(key).item;
  const fault = read.fault(scope);
  if (fault === null) return null;
  return fault.code === "update" ? UPDATE_WORDS : fault.message;
}

/** The engine conversation as the thread state the view reads: live, cached or still opening. */
export const engineThread: Projection<EngineConversationKey, EnvironmentThreadState> = {
  name: "engineThread",
  keyOf: engineConversationId,
  equals: sameValue,
  derive: (read, key) => {
    const stream = read.stream(engineConversationScopes(key).item);
    const withheld =
      stream.fault?.outcome === "access-unverified" ||
      stream.fault?.outcome === "authoritative-denial";
    const thread = withheld ? null : engineThreadOf(read, key);
    const error = faultWords(read, key);
    if (thread === null)
      return {
        ...EMPTY_ENVIRONMENT_THREAD_STATE,
        status: ["connecting", "baselining"].includes(stream.phase) ? "synchronizing" : "empty",
        error: error === null ? Option.none() : Option.some(error),
      };
    return {
      data: Option.some(thread),
      status: stream.phase === "live" ? "live" : "cached",
      error: error === null ? Option.none() : Option.some(error),
      page: pageOf(read, key),
    };
  },
};

/**
 * Whether older run groups exist before the oldest held — run ordinals are gapless, so any held
 * run past the first says so — and whether reading them is in flight.
 */
/**
 * The oldest run the account holds of a conversation, and whether the Mate has runs before it, as
 * the Mate said: its window for the runs it opened on, the last earlier page for the runs read
 * since. An ordinal says nothing of it: an import that failed reserved ordinals that hold nothing.
 */
export function earlierOf(
  read: ProjectionReads,
  key: EngineConversationKey,
): { readonly before: number; readonly more: boolean } | null {
  const id = engineConversationId(key);
  let oldest: number | null = null;
  for (const run of valuesOf(read, "mateEngineRun", "engineRunsIn", id))
    if (oldest === null || run.ordinal < oldest) oldest = run.ordinal;
  if (oldest === null) return null;
  const gauge = read.fact("mateEngineGauge", id);
  const paged = gauge.kind === "known" ? gauge.value.earlier : undefined;
  if (paged !== undefined && paged.before === oldest) return paged;
  const conversation = read.fact("mateEngineConversation", id);
  const window = conversation.kind === "known" ? conversation.value.window : null;
  if (window !== null && (window.oldestOrdinal === null || window.oldestOrdinal <= oldest))
    return { before: oldest, more: window.earlier };
  return { before: oldest, more: oldest > 1 };
}

function pageOf(
  read: ProjectionReads,
  key: EngineConversationKey,
): Option.Option<EnvironmentThreadPageState> {
  const earlier = earlierOf(read, key);
  if (earlier === null || !earlier.more) return Option.none();
  const phase = read.phase(engineEarlierScope(key));
  const oldest = valuesOf(read, "mateEngineRun", "engineRunsIn", engineConversationId(key)).find(
    (run) => run.ordinal === earlier.before,
  );
  return Option.some({
    beforeCursor: String(earlier.before),
    hasMore: true,
    loadingOlder: phase === "connecting" || phase === "baselining",
    ...(oldest === undefined ? {} : { windowFrom: iso(oldest.queuedAt) }),
  });
}

/** The update route's words, for a Mate whose engine protocol this build does not speak. */
export const ENGINE_UPDATE_WORDS = UPDATE_WORDS;

/**
 * The conversation's last words as its row says them, over the V1 thread the engine took over:
 * that thread's words are from before the flip, and a menu read off it showed them days old.
 * A row with no words yet leaves the thread's.
 */
/**
 * When the row's run began, as the engine's records give it: the run on, or the message waiting its
 * turn, from its own start (`since`) — never the row's last change. Otherwise its last run ended,
 * and what was asked of it was asked before then: a row rewritten later (a restart rereads every
 * row) names no new message.
 */
const rowRunAt = (row: ConversationRow): number => {
  const { state } = row;
  if (state.kind === "queued" || (state.kind === "working" && !state.waitsOnHelpers))
    return state.since;
  const ended = row.latestRun?.endedAt ?? null;
  return ended === null ? row.at : Math.min(row.at, ended);
};

const rowWords = (
  row: ConversationRow,
): Pick<
  OrchestrationThreadShell,
  "latestUserMessageAt" | "latestUserMessagePreview" | "latestMessagePreview"
> | null => {
  if (row.subject === null && row.snippet === null) return null;
  const createdAt = iso(rowRunAt(row));
  // Whose words the subject is goes with it: a task's title, another Mate's message, HQ's notice,
  // a connected assistant's ask.
  const from: ThreadMessagePreview["from"] =
    row.subjectTask === true
      ? "task"
      : row.subjectNotice === true
        ? "notice"
        : row.subjectAssistant === true
          ? "assistant"
          : row.subjectFrom === undefined
            ? undefined
            : "mate";
  const asked =
    row.subject === null
      ? null
      : {
          role: "user" as const,
          text: row.subject,
          createdAt,
          ...(from === undefined ? {} : { from }),
        };
  return {
    latestUserMessageAt: asked === null ? null : createdAt,
    latestUserMessagePreview: asked,
    latestMessagePreview:
      row.snippet === null ? asked : { role: "assistant", text: row.snippet, createdAt },
  };
};

/**
 * Whether the row's turn is newer than the held one, run against run: a later run (`…/r/<n>`), or
 * of the same run the later step, ended after on. Never against the held turn's card, which a run
 * that joins another shares (a usage resume, a restart's continuation): that run read newer than
 * its card for as long as it ran, and the conversation drew it a second card.
 */
const rowTurnNewer = (turn: OrchestrationLatestTurn, held: HeldTurn): boolean => {
  if (held.latestTurn === null) return true;
  if (turn.turnId === held.latestRunId) return ended(turn) > ended(held.latestTurn);
  return ordinal(turn.turnId) > ordinal(held.latestRunId);
};

const ended = (turn: OrchestrationLatestTurn) => (turn.state === "running" ? 0 : 1);
const ordinal = (runId: string | null) =>
  Number(/\/r\/(\d+)$/u.exec(runId ?? "")?.[1] ?? Number.NaN);

/** The same the other way: the held records are of a later run, or a later step of the same run. */
const heldTurnNewer = (turn: OrchestrationLatestTurn | null, held: HeldTurn): boolean => {
  if (held.latestTurn === null) return false;
  if (turn === null) return true;
  if (turn.turnId === held.latestRunId) return ended(held.latestTurn) > ended(turn);
  return ordinal(held.latestRunId) > ordinal(turn.turnId);
};

/**
 * The turn the row names: the run on while it works on it; its latest run ended once it says only
 * its helpers work on, even before that run's own end reached it.
 */
const rowTurnOf = (
  row: ConversationRow,
  latestTurn: OrchestrationLatestTurn | null,
): OrchestrationLatestTurn | null =>
  latestTurn === null ||
  row.state.kind !== "working" ||
  !row.state.waitsOnHelpers ||
  latestTurn.state !== "running"
    ? latestTurn
    : {
        ...latestTurn,
        state: "completed",
        completedAt: iso(row.latestRun?.endedAt ?? row.at),
      };

/**
 * Where the run on counts its work from: the row's own word of that run, which a wait on the person
 * moves on; until the row says it, the records' admission.
 */
const shownWorkedFrom = (
  row: ConversationRow,
  held: HeldTurn | undefined,
  rowAhead: boolean,
): string | null => {
  const said =
    row.state.kind === "working" && !row.state.waitsOnHelpers ? row.state.workedFrom : undefined;
  const rowsRun = held === undefined || rowAhead || row.activeRunId === held.latestRunId;
  if (rowsRun && said !== undefined) return iso(said);
  return rowAhead ? null : (held?.workedFrom ?? null);
};

/** A conversation row onto the thread shell the menu draws: its state, its turn, its agent, its words. */
export function overlayEngineRow(
  thread: OrchestrationThreadShell,
  row: ConversationRow,
  held?: HeldTurn,
): OrchestrationThreadShell & EngineShellWords {
  const latest = row.latestRun;
  const latestTurn: OrchestrationLatestTurn | null =
    latest === null || latest.turnState == null || latest.turnState === "unknown"
      ? null
      : {
          turnId: TurnId.make(latest.id),
          state: latest.turnState,
          requestedAt: iso(rowRunAt(row)),
          // Queued, or just taken up: its start is still to come, and the row dates it from its queue.
          startedAt: row.state.kind === "queued" ? null : iso(rowRunAt(row)),
          completedAt: latest.endedAt === null ? null : iso(latest.endedAt),
          assistantMessageId: null,
        };
  // Whichever source names the newer run, or the newer step of the same run, decides the turn; the
  // older is late (Lux 12-12, event order: the row said its run ended and its helpers work on
  // while the records still ran it, and named the wake run on while the records still had the
  // last one ended; the menu read the reply between the two).
  const rowTurn = rowTurnOf(row, latestTurn);
  const rowAhead = held !== undefined && rowTurn !== null && rowTurnNewer(rowTurn, held);
  // Ahead on the run the records hold, the row's step goes on the card that run draws on.
  const aheadTurn =
    rowAhead && held.latestTurn !== null && rowTurn.turnId === held.latestRunId
      ? { ...rowTurn, turnId: held.latestTurn.turnId }
      : rowTurn;
  const heldTurn = rowAhead ? aheadTurn : held?.latestTurn;
  // Where it stands comes whole from the source that names the newer turn, never one's Stop with
  // the other's run: a Stop drawn from the late one would name a run already over.
  const late = held?.stands !== undefined && heldTurnNewer(rowTurn, held);
  const stands = late ? held.stands : rowStands(row);
  const said = standsKind(stands);
  const helped = late
    ? stands?.says.word === "helpers"
    : row.state.kind === "working" && row.state.waitsOnHelpers;
  // The engine's record says the access (held, its header; else its row): V1's thread never hears
  // of a pick made on an engine conversation.
  const runtimeMode = held?.runtimeMode ?? known(row.runtimeMode) ?? thread.runtimeMode;
  const archived = held?.archived ?? row.archived;
  return {
    ...thread,
    runtimeMode,
    leases: row.leases ?? [],
    ...(row.liveStep === undefined ? {} : { liveStep: row.liveStep }),
    ...(row.agent === null
      ? {}
      : {
          modelSelection: {
            instanceId: row.agent.instanceId,
            model: row.agent.model ?? thread.modelSelection.model,
            ...(row.agent.options === undefined ? {} : { options: row.agent.options }),
          } as OrchestrationThreadShell["modelSelection"],
        }),
    // Held, its records name the turn; until they do, the row's run — never the V1 thread's.
    latestTurn: heldTurn ?? latestTurn,
    // Whether it is archived, as its records say — held, its header; else its row (an older server's
    // never says) — the V1 thread never heard of it. Nobody holds one archived by Archive and start
    // fresh: read live, a review's Fix asked it on a hidden composer (lab A.3).
    ...(archived === undefined
      ? {}
      : { archivedAt: archived ? (thread.archivedAt ?? thread.updatedAt) : null }),
    ...rowWords(row),
    stands,
    pausedUntil:
      (late || row.pause?.resetsAt == null ? null : iso(row.pause.resetsAt)) ??
      stands?.runsOn?.until ??
      null,
    // Its turn over, its helpers work on: the row says so, never the V1 thread's liveness.
    backgroundLiveness: helped ? "working" : null,
    // What that work is, by name, where the row names it.
    backgroundWork:
      row.state.kind === "working" && row.state.waitsOnHelpers ? row.state.work : undefined,
    // A person's Stop in force, whichever control or device sent it.
    stopping:
      said === null
        ? row.state.kind === "working" && row.state.stopping === true
        : stands?.says.word === "stopping",
    workedFrom: shownWorkedFrom(row, held, rowAhead),
    // A conversation the engine started never had a V1 session: the row is its session.
    session: {
      ...(thread.session ?? {
        threadId: thread.id,
        providerName: (row.agent?.driver ?? null) as OrchestrationSession["providerName"],
        ...(row.agent === null
          ? {}
          : {
              providerInstanceId: row.agent
                .instanceId as OrchestrationSession["providerInstanceId"],
            }),
        lastError: null,
      }),
      runtimeMode,
      // A conversation the account holds says its turn by its own records: the live run, never a
      // queued one, on the card it draws on. The row names only a run.
      status:
        (rowAhead ? (rowTurn.state === "running" ? "running" : "ready") : held?.status) ??
        (row.runStatus === "unknown" ? "stopped" : row.runStatus) ??
        "stopped",
      activeTurnId: (held === undefined
        ? (row.activeRunId ?? null)
        : rowAhead
          ? aheadTurn?.state === "running"
            ? aheadTurn.turnId
            : null
          : held.activeTurnId) as OrchestrationSession["activeTurnId"],
      // A restart that cut its run and left it waiting for its person, as a V1 session says one.
      interruption: rowInterruption(row),
      ...(row.state.kind === "failed"
        ? sessionError(row.state.errorLine, latest?.id)
        : sessionError(null)),
      // Held, when its runs last moved (`HeldTurn.sessionAt`); the row's every change is no sign.
      updatedAt: held?.sessionAt ?? iso(row.at),
    },
    hasPendingApprovals:
      said === null
        ? row.state.kind === "waiting" && row.state.on === "approval"
        : said === "approval",
    hasPendingUserInput:
      said === null
        ? row.state.kind === "waiting" && (row.state.on === "question" || isCardAsk(row.state.on))
        : said === "input",
    pendingAsk:
      row.state.kind !== "waiting"
        ? null
        : row.state.on === "vault"
          ? "key"
          : row.state.on === "start"
            ? "start"
            : null,
    // What it asks, as the row says it: read live, the question stays the one its list quoted.
    pendingQuestion: (row.state.kind === "waiting" && row.state.words?.trim()) || null,
    updatedAt: iso(row.at),
  };
}

/** A Mate's engine conversation rows, as its rows subscription holds them. */
export const engineRows: Projection<string, ReadonlyArray<ConversationRow>> = {
  name: "engineRows",
  keyOf: (environmentId) => environmentId,
  equals: sameValue,
  derive: (read, environmentId) => {
    const rows: ConversationRow[] = [];
    for (const id of read.index("engineRowsOf", engineRowsKey(environmentId))) {
      const row = read.fact("mateEngineRow", id);
      if (row.kind !== "known") continue;
      // A held conversation's header is its newest word on the model it runs, on the agent the
      // row names: a header still on the agent the row has moved off says nothing of it (the
      // picker read Codex's default model a frame, from Claude's model on Codex).
      const at = { environmentId, conversationId: row.value.conversationId };
      const held = read.fact("mateEngineConversation", engineConversationId(at));
      // Unread, the row's own model stands: nothing is said over it.
      const sameAgent =
        held.kind === "known" &&
        held.value.header.agent?.instanceId === row.value.agent?.instanceId;
      const heldModel = held.kind === "known" && sameAgent ? held.value.header.model : null;
      const model = observed(read, at) ? heldModel : null;
      rows.push(
        row.value.agent === null || model === null || model === row.value.agent.model
          ? row.value
          : { ...row.value, agent: { ...row.value.agent, model } },
      );
    }
    return rows;
  },
};

/**
 * Whether a conversation's records are observed now: a view holds it. One kept after its last
 * release (for a quick return) froze there, while its row is still observed and may be newer: a
 * frozen header never speaks over the row.
 */
const observed = (read: ProjectionReads, conversationKey: EngineConversationKey): boolean =>
  read.demanded(engineConversationScopes(conversationKey).conversation);

/** The turn of one conversation the account holds, or null while it observes none of its records. */
export const engineHeldTurn: Projection<EngineConversationKey, HeldTurn | null> = {
  name: "engineHeldTurn",
  keyOf: engineConversationId,
  equals: sameValue,
  derive: (read, at) => {
    if (!observed(read, at)) return null;
    const conversationKey = engineConversationId(at);
    const conversation = read.fact("mateEngineConversation", conversationKey);
    if (conversation.kind !== "known") return null;
    const { header } = conversation.value;
    const { turn } = cardsOf(read, conversationKey, header);
    // Read as the menu's row reads its own (`rowStands`), so the open conversation says the same.
    const latestRun = valuesOf(read, "mateEngineRun", "engineRunsIn", conversationKey).find(
      (run) => run.id === turn.latestRunId,
    );
    const stands = rowStands({ ...header, latestRun: latestRun ?? null });
    return {
      ...turn,
      archived: header.archived === true,
      ...(stands === undefined ? {} : { stands }),
    };
  },
};

/**
 * The turn of each conversation of a Mate the account holds, by conversation id. Each is read
 * apart: a busy conversation's items derive no other's cards.
 */
export const engineHeldTurns: Projection<string, Readonly<Record<string, HeldTurn>>> = {
  name: "engineHeldTurns",
  keyOf: (environmentId) => environmentId,
  equals: sameValue,
  derive: (read, environmentId) => {
    const turns: Record<string, HeldTurn> = {};
    for (const id of read.index("engineRowsOf", engineRowsKey(environmentId))) {
      const row = read.fact("mateEngineRow", id);
      if (row.kind !== "known") continue;
      const { conversationId } = row.value;
      const turn = read.derived(engineHeldTurn, { environmentId, conversationId });
      if (turn !== null) turns[conversationId] = turn;
    }
    return turns;
  },
};

/**
 * A Mate's conversation whose runs go on (`conversationRunsOn`), wait on the person, or are paused,
 * and what its row says they are about now; or, while a usage limit pauses it (`resumesAt`, its
 * reset), what its row's pause says the runs waiting it out are about.
 */
export interface EngineConversationAtWork {
  readonly conversationId: string;
  readonly about: ReadonlyArray<TurnDraft>;
  readonly resumesAt?: number | null;
}

/**
 * What each of a Mate's conversations does to its Drafts as its row says, the Mate's own (its
 * link's) or HQ's relay of it: its runs going on, waiting on the person or paused, and the runs
 * waiting out a pause, each its own entry.
 */
export function conversationsAtWork(
  rows: Iterable<Pick<ConversationRow, "conversationId" | "state" | "pause" | "stands">>,
): ReadonlyArray<EngineConversationAtWork> {
  const atWork: Array<EngineConversationAtWork> = [];
  for (const { conversationId, state, pause, stands } of rows) {
    const said = standsKind(stands);
    if (stands !== undefined && said !== null) {
      if (stands.runsOn?.now === true || asksPerson(said))
        atWork.push({ conversationId, about: turnSubject(stands.about) });
    } else if (conversationRunsOn(state) || state.kind === "waiting" || state.kind === "paused")
      atWork.push({ conversationId, about: workingOn(state) });
    // A pause nothing waits out holds nothing; under a Stop it still stands for what comes after.
    const waitsOut = said === null || stands?.runsOn != null || stands?.says.word === "stopping";
    if (pause !== undefined && waitsOut)
      atWork.push({
        conversationId,
        about: pausedOn(pause),
        resumesAt: pause.resetsAt,
      });
  }
  return atWork;
}

/**
 * What each of a Mate's conversations does to its Drafts as the rows its own link holds say
 * (`conversationsAtWork`), whether or not the account holds their records. What each Draft's card
 * asks of its Mate's work, with HQ's relay for the rows its link does not hold (`mateTurnsAtWork`).
 */
export const engineConversationsAtWork: Projection<
  string,
  ReadonlyArray<EngineConversationAtWork>
> = {
  name: "engineConversationsAtWork",
  keyOf: (environmentId) => environmentId,
  equals: sameValue,
  derive: (read, environmentId) => {
    const rows: Array<ConversationRow> = [];
    for (const id of read.index("engineRowsOf", engineRowsKey(environmentId))) {
      const row = read.fact("mateEngineRow", id);
      if (row.kind !== "known") continue;
      rows.push(row.value);
    }
    return conversationsAtWork(rows);
  },
};

/**
 * A crewmate's conversation as a crew thread's origin: the crewmate its agent's profile names, and
 * the crew and the `n` its id carries (`crew-<crew>-<handle>-<n>`); `null` for any other agent.
 */
function engineCrewOrigin(
  conversationId: string,
  agent: ConversationRow["agent"],
): ThreadCrewOrigin | null {
  const profile = agent?.profile;
  if (profile?.kind !== "crewmate") return null;
  const mark = `-${profile.id}-`;
  const at = conversationId.lastIndexOf(mark);
  const n = Number(conversationId.slice(at + mark.length));
  const named = conversationId.startsWith("crew-") && at > "crew-".length - 1;
  return {
    crew: named ? conversationId.slice("crew-".length, at) : "main",
    crewmate: profile.id,
    stint: named && Number.isInteger(n) && n > 0 ? n : 1,
  } as ThreadCrewOrigin;
}

/**
 * A conversation V1's shell never had: the engine's row gives fresh drafts and crewmates their
 * canonical thread identity, agent and verdict in the Mate's project.
 */
function engineConversationShell(
  row: ConversationRow,
  origin: ThreadCrewOrigin | null,
  projectId: OrchestrationThreadShell["projectId"],
): OrchestrationThreadShell {
  const at = iso(row.at);
  const agent = row.agent;
  return {
    id: row.conversationId as unknown as OrchestrationThreadShell["id"],
    projectId,
    title: (agent?.profile.kind === "crewmate"
      ? agent.profile.name
      : (row.subject ?? "New thread")) as OrchestrationThreadShell["title"],
    modelSelection: {
      instanceId: agent?.instanceId ?? "unknown",
      model: agent?.model ?? "default",
    } as OrchestrationThreadShell["modelSelection"],
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    latestTurn: null,
    createdAt: at,
    updatedAt: at,
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    session: null,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    ...(origin === null ? {} : { crew: origin }),
  };
}

/**
 * A Mate's shell with its engine conversations' rows laid over their thread shells, including
 * fresh conversations the V1 shell never had.
 */
export function overlayEngineShell(
  shell: EnvironmentShellState,
  rows: ReadonlyArray<ConversationRow>,
  held: Readonly<Record<string, HeldTurn>> = {},
): EnvironmentShellState {
  if (rows.length === 0) return shell;
  const byConversation = new Map(rows.map((row) => [row.conversationId as string, row]));
  return {
    ...shell,
    snapshot: Option.map(shell.snapshot, (snapshot): OrchestrationShellSnapshot => {
      const known = new Set<string>(snapshot.threads.map((thread) => thread.id));
      const projectId = snapshot.projects[0]?.id ?? snapshot.threads[0]?.projectId;
      const engineThreads = rows.flatMap((row) => {
        const origin = engineCrewOrigin(row.conversationId, row.agent);
        return projectId === undefined || known.has(row.conversationId)
          ? []
          : [engineConversationShell(row, origin, projectId)];
      });
      return {
        ...snapshot,
        threads: [...snapshot.threads, ...engineThreads].map((thread) => {
          const row = byConversation.get(thread.id);
          return row === undefined ? thread : overlayEngineRow(thread, row, held[thread.id]);
        }),
      };
    }),
  };
}
