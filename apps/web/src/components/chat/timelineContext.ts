import type { ReleaseEndedEvent } from "@t3tools/client-runtime/zerops";
import { changesLeftIn, type ZeropsTimelineEntry } from "@t3tools/client-runtime/zerops/model";
import type { CrewRunEnded } from "./useCrewRunEnds";
import type { MateLimit } from "@t3tools/client-runtime/data";
/**
 * What every row of the conversation reads from the list around it: shared
 * callbacks and state, through context, so they pass the list's memo
 * boundaries without re-rendering a row for one of them. `nowIso` is left out
 * on purpose — the rows that tick (`ElapsedSince`) tick on their own.
 *
 * Its own module so the run's chat (`RunChat`) and the timeline both read it
 * without importing each other.
 */
import type {
  EnvironmentId,
  ScopedThreadRef,
  ServerProviderSkill,
  TurnId,
} from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import type { ChatMessage } from "../../types";
import type { SendAgainFrom } from "../ChatView.logic";
import type { AgentPanelModel } from "@t3tools/client-runtime/state/subagentRuntime";
import { createContext, useMemo } from "react";
import type { ConversationNotice } from "./ConversationRows";

import type {
  ContinueOn,
  ConversationSpeaker,
  ServerUsagePause,
  PauseBlock,
} from "./ConversationRows";
import type { DockModel } from "./conversationDock.logic";
import type { HelperGroup } from "./helperGroups.logic";
import type { ExpandedImagePreview } from "./ExpandedImagePreview";
import type { MateMentionMatcher } from "../../zerops/mateMentions";
import type { MatePersonaView } from "../persona/useMatePersonaAsk";
import type { ConversationTask } from "../../zerops/automatedMate.logic";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

export interface StartAskReading {
  readonly changes: ReadonlyArray<HqNavigationChange> | undefined;
  readonly author: (id: string) => string | undefined;
  readonly unavailable?: string | undefined;
}

/** A conversation's rows that enter by opening their room (`opensRoom`). */
export interface RowRooms {
  /**
   * Whether the row drawn now joined the conversation in sight, after what it was shown with, and
   * has not opened its room yet.
   */
  readonly joinedInSight: (rowId: string) => boolean;
  /** The row opened its room: drawn again, it stands. */
  readonly opened: (rowId: string) => void;
}

export interface TimelineRowSharedState {
  /** The child measures its fold; the list owns outer scroll and row placement. Absent in standalone cards. */
  onFoldWork?: (
    input: Omit<Parameters<typeof import("./foldWork").foldWork>[0], "outer">,
  ) => () => void;
  /**
   * The answer whose words were written in a run's live slot lands: the list holds its card's
   * head where it stood, or its words' foot where their last line was read (`landingHolds`).
   * Absent in standalone cards.
   */
  onAnswerLands?: (words: HTMLElement, stood: import("./wordsLanding").WordsStood) => void;
  /**
   * A run's turn ends under the person's eyes, its last words read whole in its slot: the list
   * holds the card's head at `top` (a screen y) while the card settles. `answerApart`: nothing of
   * the slot becomes its answer — it comes with the run's end — so the view may travel to it.
   * Absent in standalone cards.
   */
  onTurnLands?: (head: HTMLElement, top: number, answerApart: boolean) => void;
  timestampFormat: TimestampFormat;
  routeThreadKey: string;
  threadRef: ScopedThreadRef | null;
  /** The application its Mate is placed in (`mateRow`): where a Draft it names is read. */
  appId?: string | undefined;
  markdownCwd: string | undefined;
  resolvedTheme: "light" | "dark";
  workspaceRoot: string | undefined;
  skills: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">>;
  /** The person's other Mates their own messages draw as chips where they name one; absent in a crewmate's. */
  mateMentions?: MateMentionMatcher | null;
  activeThreadEnvironmentId: EnvironmentId;
  onRunShellCommand: ((command: string) => void) | undefined;
  onImageExpand: (preview: ExpandedImagePreview) => void;
  /** Takes the conversation's end row away (`ThreadEndNotice`); absent, it has no ×. */
  onDismissEndNotice?: (() => void) | undefined;
  /** Who the conversation is with: the Mate's name and colour. */
  speaker: ConversationSpeaker;
  releasesEnded?: ReadonlyArray<ReleaseEndedEvent> | undefined;
  startAsk?: StartAskReading | undefined;
  /**
   * The conversation's agent driver (its session's `providerName`): only its own sign-in failure
   * is said as one (`mateFailureWords`).
   */
  driver?: string | null;
  /**
   * The quiet line a Mate's main conversation draws its stand-up's ask as
   * (`mateStandUpAskLine`); null where the words are just a message.
   */
  standUpAsk: string | null;
  /** The Mate's ask for its persona, drawn under its stand-up's ask (`useMatePersonaAsk`). */
  personaAsk?: MatePersonaView | null;
  /** The pause row that holds the thread now, and the server's reading of it. */
  livePauseId: string | null;
  usagePause: ServerUsagePause | null;
  /** The live pause occupies the measured message room; history stays in the same scroll. */
  pauseStage?: {
    /** The pause that stands as the stage (`livePauseStageId`); null when it is a notice card. */
    readonly id: string | null;
    readonly mate: Parameters<typeof PauseBlock>[0]["mate"];
    readonly height: number | undefined;
  };
  limit?: MateLimit;
  interruption?: import("@t3tools/contracts").MateInterruption | null;
  onRestartContinue?:
    | ((interruption: import("@t3tools/contracts").MateInterruption) => void)
    | null;
  onUsageContinue?: (() => void) | null;
  /** The live pause's other way on: its work on another agent (`PauseBlock`'s `continueOn`). */
  continueOn?: ContinueOn | null;
  /** The Mate's engine tries the provider on Continue before a known reset too. */
  usageContinueTries?: boolean;
  /**
   * Sends the person's "Try again" (a broke-off latest run's press), going on with the run that
   * broke off (`BrokeOff.run`) so the retry works on what it did; null where they may not send.
   */
  onTryAgain?: ((run: string | undefined) => void) | null;
  /** Puts words in the composer and focuses it: a press that aims the person's next message. */
  onAimMessage?: ((words: string) => void) | null;
  /** Summarises the conversation so far (a long conversation's press); null where it may not. */
  onSummarise?: (() => void) | null;
  /** Takes back a message no agent has yet: it goes, unsent, and its words back to the composer. */
  onWithdrawHeldMessage?: ((messageId: string, runId: string) => void) | null;
  /**
   * Sends again (`again`) or takes back a message steered into a turn the person stopped before
   * the Mate read it; null where they may not.
   */
  onTakeBackStopped?:
    | ((messageId: string, runId: string, itemId: string, again: boolean) => void)
    | null;
  /** Puts a message its agent did not get, or may not have, back in the composer and sends it. */
  onSendAgain?: ((message: ChatMessage) => void) | null;
  /** What says who has such a message's words, so whether it has a Send again (`sendAgainBy`). */
  sendAgainFrom?: SendAgainFrom | null;
  /** Restores the archived conversation. */
  onRestore?: (() => void) | null;
  /**
   * Who the person's messages are headed with (`mateAsker`): the owner a read-along viewer reads
   * along with; absent, *You*.
   */
  asker?: string | undefined;
  agentPanelModel: AgentPanelModel;
  onOpenAgents: () => void;
  onSteerQueuedMessage: (id: string) => void;
  steerQueuedMessageShortcutLabel: string | null;
  /** A question or an approval waits on the person: the queue waits with it. */
  queueBlockedByAnswer?: boolean;
  /**
   * A question waiting on the person stands in the composer's ask box, where they answer it: the
   * working card leaves it there, never saying it twice. A reader who only watches has no ask box.
   */
  questionAskedBelow?: boolean;
  /**
   * The task an automated Mate's conversation works now (`conversationTask`): its agent's last
   * `QUESTION:` line is drawn as the Mate asking (`taskQuestionOf`); absent in any other
   * conversation, where the words are read as they are.
   */
  automatedTask?: ConversationTask | null;
  onRemoveQueuedMessage: (id: string) => void;
  /**
   * The newest message's time when this conversation opened, on the server's
   * clock: a message after it arrived while the person watched, and rises into
   * place once. Null until the conversation has had a message.
   */
  arrivedAfter: number | null;
  /** The rows of the project's flow that open their room as they join. Absent in standalone cards. */
  rooms?: RowRooms;
  /**
   * The conversation is still being read from the server: what it shows may
   * be a remembered or cached copy, and what changes meanwhile arrived before
   * the person looked, not while they watched.
   */
  syncing: boolean;
  /**
   * The person opened something to read: the conversation stops following its
   * end, so the line they clicked stays where it is and only what is under it
   * moves (K12). Closing never stops it: at the end, what shut is the page's
   * own change, and the end goes on being followed through it and after.
   */
  onHoldReading: () => void;
}

export interface TimelineRowActivityState {
  isWorking: boolean;
  isCompacting: boolean;
  /** A person's Stop is in force (`conversationStop`): the live card and the work after it say so. */
  isStopping?: boolean;
  latestTurnId: TurnId | null;
  /** Current plan step label for the working row, when the turn has a plan. */
  workingStepLabel: string | null;
}

export const TimelineRowCtx = createContext<TimelineRowSharedState>(null!);
/** What happened that still holds, by id: a notice row draws the one it names (`NoticeLine`). */
export const TimelineNoticesCtx = createContext<ReadonlyMap<string, ConversationNotice>>(new Map());
/**
 * The crew's end reports in the conversation, by the crew-run card each names and by its run, with
 * when each came: a card reads how and when its run ended from here (`useCrewRunEnds`).
 */
export const TimelineCrewEndsCtx = createContext<ReadonlyMap<string, CrewRunEnded>>(new Map());
/**
 * The Mate's answers holding a task's card for each crew in the conversation, the newest last
 * (`useCrewCardAnswers`): a card in an earlier answer was proposed again there.
 */
export const TimelineCrewCardsCtx = createContext<ReadonlyMap<string, ReadonlyArray<string>>>(
  new Map(),
);
/**
 * The changes the conversation's runs left, by number in the order they were first left
 * (`changesLeftIn`): a crew-run card that names no Draft builds in the conversation's own
 * (`crewRunBase`).
 */
export const TimelineChangesLeftCtx = createContext<ReadonlySet<number>>(new Set());

export function useChangesLeft(entries: ReadonlyArray<ZeropsTimelineEntry>): ReadonlySet<number> {
  const key = useMemo(() => [...changesLeftIn(entries)].join(","), [entries]);
  return useMemo(() => new Set(key === "" ? [] : key.split(",").map(Number)), [key]);
}

export const TimelineRowActivityCtx = createContext<TimelineRowActivityState>(null!);
/** What runs now, for the Mate at work: its own context, so a pipeline stepping on re-renders that row alone. */
export const TimelineWorkingCtx = createContext<DockModel | null>(null);

export interface TimelineHelpersReading {
  readonly groups: ReadonlyMap<string, HelperGroup> | undefined;
  readonly waitingOn: string | null;
}

/** Call groups change independently of the transcript rows that draw the rest of the run. */
export const TimelineHelpersCtx = createContext<TimelineHelpersReading | null>(null);
