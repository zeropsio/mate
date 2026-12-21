import { crewSavedLine } from "@t3tools/client-runtime/zerops/crew/phrases";
import { recommendedOption } from "./recommendedOption";
import type {
  EngineCardPaging,
  EngineLiveCall,
  EngineRunCard,
  MateLimit,
} from "@t3tools/client-runtime/data";
import { isUsageLimitError } from "@t3tools/client-runtime/data";
import { CHANGE_REFUSED_KIND, HISTORY_CUT_KIND } from "@t3tools/client-runtime/data";
import type { MateTintId } from "@t3tools/shared/brand";
import { quotedRequest } from "@t3tools/shared/composerPictures";
import { changeRoutePath } from "@t3tools/shared/hqChanges";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import {
  batchesByTiming,
  liveBatch,
  type BatchRule,
  type LiveBatch,
} from "@t3tools/shared/liveBatch";
import type { ReleaseEndedEvent } from "@t3tools/client-runtime/zerops";
import { newestPages } from "@t3tools/client-runtime/zerops/publishedPage";
import {
  normalizeCompactToolLabel,
  omitSupersededLifecycleMarkers,
} from "@t3tools/client-runtime/work-log/presentation";
import {
  changeRefusalNotice,
  humanizeToolName,
  proposalIsOffer,
  takenDraftOfCall,
  sentToName,
  type ChangeRefusal,
  type ZeropsOperation,
  type ZeropsOperationPullRequest,
} from "@t3tools/client-runtime/zerops/model";
import type { AgentPanelModel } from "@t3tools/client-runtime/state/subagentRuntime";
import {
  mateMessageSenderName,
  type CallResultPage,
  type CrewSeam,
  type MateMessageItem,
  type MateTaskMessage,
  type MateTaskSource,
  type OrchestrationLatestTurn,
  type TurnId,
  type RunRecord,
} from "@t3tools/contracts";

import {
  askedQuestionStanding,
  type AskedQuestionStanding,
  drawsNothing,
  foldRepeatedFailures,
  panelSenderOf,
} from "~/lib/conversationGrammar";
import {
  isActivityWork,
  workEntryDisplayIndicatesToolFailure,
  workEntryIndicatesToolNeutralStatus,
  type TimelineEntry,
  type TurnPlanEntry,
  type WorkLogEntry,
} from "../../session-logic";
import {
  isImageAttachment,
  type ChatImageAttachment,
  type ChatMessage,
  type ProposedPlan,
} from "../../types";
import type { ZeropsMateIdentity } from "../../zerops/mateIdentities";
import type { FixProblem } from "../../zerops/fixRequest";
import { isQuestionToolCall } from "~/zerops/runSteps/toolCalls";
import type { ConversationSpeaker } from "./ConversationRows";
import type { QueuedComposerMessage } from "../../queuedMessageStore";
import { crewReportOf } from "../ask/crewRunAsk.logic";
import {
  checksStrip,
  deriveConversationStructure,
  deriveOutcome,
  drawsNotice,
  isLandedNotice,
  type DrawnChangeNotice,
  outcomeDraws,
  turnsAfter,
  conversationWorkPlacement,
  isImageOnlyPlaceholder,
  isResumePrompt,
  isUserMessageEntry,
  messageReceipt,
  crewCardOf,
  turnsThatCame,
  readSlashCommand,
  stretchFace,
  standingIncidents,
  stretchIncidents,
  timelineEntryEnd,
  type BrowserStripModel,
  type ConversationTurn,
  type CrewCard,
  type IncidentModel,
  type MessageEntry,
  type OutcomeActivity,
  type OutcomeModel,
  type SlashCommand,
  type Stretch,
  type BrokeOff,
  type WorkLineFace,
  saysNothing,
} from "./conversation.logic";
import type { TurnDraft } from "@t3tools/client-runtime/zerops/work/turnSubject";
import {
  foldSteps,
  stepOf,
  backgroundJobOf,
  trackCommands,
  trackedReadsOf,
  type BackgroundJob,
  type TrackedCommands,
  type WorkStep,
} from "~/zerops/runSteps/steps";
import type { LiveJobs } from "~/zerops/runSteps/liveJobs";
import { engineCardEffort, heldLines, withPagedEffort } from "./engineCardPaging.logic";
import type { EngineStart, LiveCall, TurnHeaderActivity } from "./liveCalls.logic";
import type { AttachedThumbnails } from "../zerops/TaskBriefPictures";
import {
  chatItemHasLine,
  failureStanding,
  selectChatItems,
  slotModelOf,
  workedMs,
} from "./runCard.logic";
import { type MirrorAskPlace, mirrorAskRowId } from "../zerops/mirror/mirrorAsk.logic";
import type { StartAskPlace } from "../ask/startAsk.logic";
import { type BoardAskPlace, boardAskRowId } from "../zerops/board/boardAsk.logic";
import { taskAskHeads } from "../zerops/taskChapter.logic";
import type { OriginAskPlace } from "../zerops/origin/originAsk.logic";
import { vaultAskOf } from "../zerops/vault/vaultRequest.logic";
import type { ThreadEndNotice } from "./threadErrorNotice.logic";
import type { ChapterTask } from "./chapterTask";
import type { CrewOnTask, CrewRunHere } from "@t3tools/client-runtime/zerops/crew/crews";
import type { BoardPutHere } from "~/zerops/composerTask";
import type { NoticeKey } from "@t3tools/client-runtime/data/projections/work";
import {
  backgroundLineOf,
  backgroundRowItems,
  backgroundSaid,
  jobsListStands,
} from "./backgroundLine.logic";

export type TimelineLatestTurn = Pick<
  OrchestrationLatestTurn,
  "turnId" | "state" | "startedAt" | "completedAt"
>;

const TIMELINE_MINIMAP_ITEM_SPACING = 8;
export const TIMELINE_MINIMAP_MIN_ITEMS = 2;
const TIMELINE_MINIMAP_MAX_HEIGHT_CSS = "calc(100vh - 18rem)";
const TIMELINE_CONTENT_MAX_WIDTH = 768;
const TIMELINE_MINIMAP_PERSISTENT_GUTTER = 48;

export function workEntryIsVisibleInGroup(
  entry: WorkLogEntry,
  expandedToolGroupEntry = false,
): boolean {
  return (
    (expandedToolGroupEntry &&
      (entry.toolLifecycleStatus === "inProgress" ||
        entry.sourceActivityKind === "task.progress")) ||
    !workEntryIndicatesToolNeutralStatus(entry)
  );
}

interface TimelineEndState {
  readonly isAtEnd?: boolean;
  readonly contentLength?: number;
  readonly scroll?: number;
  readonly scrollLength?: number;
}

/**
 * Follow re-arm band above the hard bottom. Strict on purpose: LegendList's
 * isNearEnd fires within half a viewport, which re-armed live-follow while the
 * user was reading history and yanked them back down on the next stream chunk.
 * A small pixel band (instead of the 1px isAtEnd epsilon alone) keeps re-arming
 * reliable while streaming content is still growing under the viewport.
 */
const TIMELINE_FOLLOW_REARM_THRESHOLD_PX = 40;

export function resolveTimelineIsAtEnd(state: TimelineEndState | undefined): boolean | undefined {
  if (!state) {
    return undefined;
  }
  const { contentLength, scroll, scrollLength } = state;
  if (contentLength === undefined || scroll === undefined || scrollLength === undefined) {
    return state.isAtEnd;
  }
  // The end is where the list stops, the composer's inset scrolled into view. LegendList's own
  // flag is blind to that inset — it calls the end reached while the last rows still stand under
  // the composer, a composer's height short of it — so a step down there re-armed following and
  // the list leapt to its end (the owner, 2026-10-12: "at this scroll (like 100px from bottom), a
  // single tiny scroll to bottom causes it to jump to bottom").
  return contentLength - scroll - scrollLength <= TIMELINE_FOLLOW_REARM_THRESHOLD_PX;
}

export function shouldPreserveAssistantLineBreaks(text: string): boolean {
  return /^★ Insight(?:\s|─)/mu.test(text);
}

export function resolveTimelineMinimapHeightStyle(itemCount: number): string {
  const naturalHeight = Math.max(1, (itemCount - 1) * TIMELINE_MINIMAP_ITEM_SPACING);
  return `min(${naturalHeight}px, ${TIMELINE_MINIMAP_MAX_HEIGHT_CSS})`;
}

export function resolveTimelineMinimapTopPercent(index: number, itemCount: number): number {
  if (itemCount <= 1) {
    return 0;
  }
  return (Math.max(0, Math.min(index, itemCount - 1)) / (itemCount - 1)) * 100;
}

export function resolveTimelineMinimapIndexFromPointer(input: {
  readonly itemCount: number;
  readonly railTop: number;
  readonly railHeight: number;
  readonly pointerY: number;
}): number | null {
  if (input.itemCount <= 0 || input.railHeight <= 0) {
    return null;
  }
  if (input.itemCount === 1) {
    return 0;
  }

  const progress = Math.max(0, Math.min(1, (input.pointerY - input.railTop) / input.railHeight));
  return Math.max(0, Math.min(input.itemCount - 1, Math.round(progress * (input.itemCount - 1))));
}

export function resolveTimelineMinimapCurrentIndex(input: {
  readonly scrollTop: number;
  readonly scrollBottom: number;
  readonly itemBounds: ReadonlyArray<{
    readonly top: number | null;
    readonly height: number | null;
  }>;
}): number | null {
  let precedingIndex: number | null = null;

  for (const [index, item] of input.itemBounds.entries()) {
    if (item.top === null) {
      continue;
    }
    const inView =
      item.top < input.scrollBottom && item.top + Math.max(1, item.height ?? 1) > input.scrollTop;
    if (inView) {
      // The first visible marker is the turn at the reader's current position.
      return index;
    }
    if (item.top <= input.scrollTop) {
      precedingIndex = index;
    }
  }

  return precedingIndex;
}

export function resolveTimelineMinimapHasPersistentGutter(viewportWidth: number): boolean {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return false;
  }

  const contentWidth = Math.min(viewportWidth, TIMELINE_CONTENT_MAX_WIDTH);
  const sideGutter = Math.max(0, (viewportWidth - contentWidth) / 2);
  return sideGutter >= TIMELINE_MINIMAP_PERSISTENT_GUTTER;
}

const TIMELINE_MINIMAP_HIT_STRIP_LEFT = 12;
const TIMELINE_MINIMAP_HIT_STRIP_MAX_WIDTH = 40;
const TIMELINE_MINIMAP_EXPANDED_HIT_STRIP_WIDTH = "22rem";

/**
 * The minimap overlays the viewport's left edge while the content column is
 * centered, so the side gutter between them shrinks under browser zoom or a
 * narrow pane. A fixed-width hover strip would then sit on top of the message
 * text and swallow its pointer events. Cap the strip's width so it never
 * extends past the gutter into the content column; 0 disables the strip.
 */
export function resolveTimelineMinimapHitStripWidth(viewportWidth: number): number {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return 0;
  }

  const contentWidth = Math.min(viewportWidth, TIMELINE_CONTENT_MAX_WIDTH);
  const sideGutter = Math.max(0, (viewportWidth - contentWidth) / 2);
  return Math.max(
    0,
    Math.min(
      TIMELINE_MINIMAP_HIT_STRIP_MAX_WIDTH,
      Math.floor(sideGutter) - TIMELINE_MINIMAP_HIT_STRIP_LEFT,
    ),
  );
}

/**
 * Once the preview is open, keep the full preview and the space leading to it
 * interactive. The collapsed strip remains gutter-capped so it cannot block
 * selecting message text.
 */
export function resolveTimelineMinimapInteractiveWidth(
  collapsedWidth: number,
  expanded: boolean,
): number | string {
  return expanded ? TIMELINE_MINIMAP_EXPANDED_HIT_STRIP_WIDTH : collapsedWidth;
}

export function capitalizePhrase(value: string): string {
  const trimmed = value.trim();
  return trimmed.length === 0 ? value : `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
}

export function resolveAssistantMessageCopyState({
  text,
  showCopyButton,
  streaming,
}: {
  text: string | null;
  showCopyButton: boolean;
  streaming: boolean;
}) {
  const hasText = text !== null && text.trim().length > 0;
  return {
    text: hasText ? text : null,
    visible: showCopyButton && hasText && !streaming,
  };
}

// ---------------------------------------------------------------------------
// Rows — the conversation as the list draws it
// ---------------------------------------------------------------------------

export type ConversationEvent =
  | { readonly type: "change-notice"; readonly event: DrawnChangeNotice }
  /** A production release of the Mate's application ended: live, or not, why, and what runs. */
  | { readonly type: "release"; readonly event: ReleaseEndedEvent }
  | { readonly type: "compaction"; readonly label: string }
  | { readonly type: "command"; readonly command: SlashCommand; readonly done: boolean }
  /** The server resumed the thread itself after a usage limit reset. */
  | { readonly type: "resumed" }
  /**
   * Something failed and stays failed, said once in the danger tone with its reason: a run that
   * did not start, a change HQ refused to open. The same failure again counts on its line.
   */
  | {
      readonly type: "failed";
      readonly words: string;
      readonly changeRefusal?: {
        readonly cause: string;
        readonly error: string;
        /** None where nothing the Mate does lifts the refusal. */
        readonly fix: {
          readonly press: string;
          readonly mate: { readonly projectId: string; readonly groupId: undefined } | undefined;
          readonly problem: FixProblem;
        } | null;
      };
      /** What to do next, where the latest such failure says it. */
      readonly next?: string;
      /** The same failure, one after another: how many times, and when the last came. */
      readonly times?: number;
      readonly lastAt?: string;
    }
  /** The crew's report on a run this conversation's crew run card started: the crew's words. */
  | { readonly type: "crew-report"; readonly text: string }
  /** A card the usage limit cut waited for the reset from `from`, and went on in it at `to`. */
  | { readonly type: "waited"; readonly from: string; readonly to: string }
  /**
   * What woke the Mate as the run went on: a helper, or work it sent to the
   * background, finishing (run 11) — said where the run took it in.
   */
  | {
      readonly type: "woke";
      readonly tasks: number;
      readonly failed: number;
      /** Of them, how many its session took before they reported. */
      readonly lost?: number;
      readonly helpers: boolean;
      readonly title: string | null;
    };

/** What an engine card's last run does before it started, or null once it has. */
function engineStartOf(card: EngineRunCard | undefined): EngineStart | null {
  const run = card?.runs.at(-1);
  if (run === undefined || run.startedAt !== null) return null;
  return run.state === "admitted" ? "admission" : run.state === "sending" ? "session" : null;
}

/** A run as its status says it: who, whether it still works, and for how long. */
export interface RunStatus {
  readonly interruption?: import("@t3tools/contracts").MateInterruption;
  readonly live: boolean;
  /**
   * Its Mate is at work on it (`conversationAtWork`): what it leaves for the person waits, and
   * what failed of it is no alarm yet.
   */
  readonly atWork?: true;
  readonly face: WorkLineFace;
  readonly startedAt: string;
  readonly endedAt: string | null;
  /** Its engine started none of its runs: it ended before it began (a notice withdrawn while queued). */
  readonly neverStarted?: true;
  /** How long the run waited on the person — its questions and approvals — which is not the Mate's work. */
  readonly waitedMs: number;
  /** Settled, the time it worked as its engine recorded its runs: never the span less waits. */
  readonly workedMs?: number;
  /**
   * Live, its runs as its engine records them, which its clock counts so it says what `workedMs`
   * will: the time the runs over ran, each from its admission, when the one on was admitted, and
   * the person's answers so far.
   */
  readonly ran?: {
    readonly ms: number;
    readonly since: number | null;
    readonly personMs: number;
  };
  /** Live, when the wait still open began: the clock stands still until the person answers. */
  readonly waitingSince: string | null;
  /** It did something — a call, a helper, an operation: it "worked", never only "thought". */
  readonly worked: boolean;
  /** It made no call, and wrote to the person: its line says it wrote, never that it thought. */
  readonly wrote?: true;
  /** It broke off: what its card says under its line (`ConversationTurn.brokeOff`). */
  readonly brokeOff?: BrokeOff | undefined;
  /** A person's Stop ended it (`ConversationTurn.stoppedByPerson`): its line says by whom. */
  readonly stoppedBy?: "person";
  /** The conversation's latest turn: what to do next is offered on it alone. */
  readonly latest?: true;
  /** The agent that wrote it, where the agent changed before it ("Antigravity"). */
  readonly agent?: string;
  /** Live while its Mate is out of reach: what the Mate's notice says (`MateAway`). */
  readonly away?: string;
  /** Live while the usage limit that cut it holds: it waits in its card for the reset. */
  readonly paused?: RunPause;
  /**
   * Its end was no finish of its own, whatever calm face it wears since: a usage limit cut it —
   * lifted or not — or its engine recorded anything but a completed run, an end this build does
   * not know included. `runEndedWell` never reads it as ended well.
   */
  readonly unfinished?: true;
  /**
   * Its answer went back to another Mate, as that Mate's message asked (`ChatMessage.mateAnswerTo`):
   * its name line says to whom, so the person never reads it as said to them.
   */
  readonly answerTo?: string;
  /** With `answerTo`: its words went as a later follow-up to its answer (`ChatMessage.mateFollowUp`). */
  readonly followedUp?: true;
}

/** The usage limit a card waits on: when it resets, and whose it is as its record names it. */
interface RunPause {
  readonly resetsAt: string | null;
  readonly provider?: string;
}

/**
 * The Mate is out of reach while a run of it was on (a planned restart, a lost link): since when,
 * in its notice's words. Its records are the last it said, so a live card holds there.
 */
export interface MateAway {
  readonly since: string;
  readonly words: string;
}

/**
 * What the Mate asked the person for in a turn: theirs to answer, so it stands after the run and
 * its answer as its own card, where it stays once answered, put off or replaced.
 */
export type AskRow =
  | {
      /**
       * A value the Mate asked the person for (`zerops_env action=request`): theirs to answer, so
       * it stands after the run and its answer, never folded away with the work.
       */
      kind: "vault-request";
      id: string;
      createdAt: string;
      operation: ZeropsOperation;
    }
  | {
      /**
       * An origin the Mate asked the person to deliver finished work back to (`zerops_origin
       * action=request`): theirs to answer, so it stands after the run and its answer. The row
       * names the engine's requests it stands for, one question per address (`originAskPlaces`);
       * its card reads the asks as they stand.
       */
      kind: "origin-request";
      id: string;
      createdAt: string;
      requestIds: ReadonlyArray<string>;
    }
  | {
      /**
       * A repository the Mate asked the person to connect to GitHub (`zerops_mirror
       * action=request`): theirs to answer, so it stands after the run and its answer; its card
       * reads the ask as it stands.
       */
      kind: "mirror-request";
      id: string;
      createdAt: string;
      requestId: string;
    }
  | { kind: "start-request"; id: string; createdAt: string; ask: StartAskPlace }
  | {
      /**
       * Work the Mate proposed for the Board (`zerops_board_propose`): the person puts it there or
       * not, so it stands after the run and its answer; its card reads the ask as it stands.
       */
      kind: "board-request";
      id: string;
      createdAt: string;
      requestId: string;
      /**
       * The task it put, taken into this conversation's Mate (`taskAskHeads`): its card is that
       * task's head here, and no chapter heading is drawn for it.
       */
      task?: { readonly taskId: string; readonly source: MateTaskSource };
      /** The task it put, wherever it was taken. */
      putTaskId?: string;
      /** A crew's card stands for the task it put here (`crewCardTasks`): it draws nothing. */
      crewCard?: true;
    }
  | {
      /**
       * What the organization's Mate proposes (`zerops_org_*`): the person approves or declines
       * it, so it stands after the run and its answer, never folded away with the work. It stays a
       * row once decided: what became of it is HQ's record, which the rows do not read.
       */
      kind: "proposal";
      id: string;
      createdAt: string;
      operation: ZeropsOperation;
    };

type MessagesTimelineRowBody =
  | {
      /**
       * A run's card as one row of the list: its line, log, panel, outcome, jobs and edge, each a
       * part with its own slice (`card`), drawn together in one box (`groupCardRows`). Keyed by its
       * line's row, so the card keeps its key as its parts come and go.
       */
      kind: "card";
      id: string;
      createdAt: string;
      parts: ReadonlyArray<MessagesTimelineRow>;
    }
  | {
      /** The person's message, or the Mate's answer to a settled turn. */
      kind: "message";
      id: string;
      createdAt: string;
      message: ChatMessage;
      /**
       * User messages: whether the Mate has read it, the usage limit holds it unsent, or its Mate
       * has not confirmed it yet.
       */
      /** `stopped`: steered into a turn the person stopped before the Mate read it (never read). */
      receipt: "sent" | "seen" | "held" | "queued" | "unconfirmed" | "stopped" | null;
      /** User messages sent into a running turn. */
      aside: boolean;
      /** The client's own placeholder stands in for the text: show the images alone. */
      imageOnly: boolean;
      showAssistantMeta: boolean;
      /** The Mate's last word under a run that has nothing to report: see `FoldsFrom`. */
      foldsFrom?: FoldsFrom;
      /**
       * A turn's answer: its last change, which the answer's named Draft, Accept or Merge link.
       */
      change?: ZeropsOperationPullRequest;
      /**
       * A turn's answer: what its run left (`OutcomeModel`), drawn under the words as what they
       * leave behind, never between the Mate's name line and its words.
       */
      report?: OutcomeModel;
      /**
       * What became of the crew task its turn worked (its work went into the Mate's code, or closed
       * with nothing to add): the card's foot. `untitled` under its own task's heading, which
       * already names it.
       */
      taskOutcomes?: ReadonlyArray<CrewTaskOutcome>;
      /**
       * It stands in a task's chapter (`rowChapters`): a change it left belongs to the task that
       * chapter's heading names, so its box says the change's number and standing.
       */
      underTask?: true;
      /** The Board task whose chapter its words stand in (`ChapterTaskContext`). */
      chapterTask?: ChapterTask;
      /**
       * Its words hold a crew's card (a `crew-run` or `crew-ask` fence) in its task's chapter: that
       * card is the task's one card here (`crewCardTasks`).
       */
      taskCard?: true;
      /** Its chapter is followed by a newer one: the work cards it left fold to one row. */
      olderChapter?: true;
      /**
       * The person's last request, asked after it: the change cards it left minimise by
       * themselves, again at each newer request.
       */
      askedSince?: string;
      /** A turn's answer a person's Stop cut short: its words end on where they were stopped. */
      cutByStop?: true;
    }
  | ({
      /**
       * The run's line where it has no chat to end on — a run that only
       * asked for a plan's approval, or paused before it did anything: who,
       * whether it still works, and its time. A run with a chat says the
       * same on the chat's last line instead (`record.status`), never at the
       * top of its card (the owner, 2026-09-28: "it doesn't need to be at the
       * top"). Its height never changes.
       */
      kind: "work-line";
      id: string;
      createdAt: string;
      stretchKey: string;
      turnId: TurnId | null;
    } & RunStatus)
  | {
      /**
       * The run's record: everything the Mate did, in the order it did it —
       * its thinking a line each, its words in its bubble, each call a step,
       * each operation a line — in one scroll that follows its end. Live, the
       * one thing it is on this second stands at the end beside its face, and
       * joins the record once it ends, so nothing is ever drawn twice. It
       * stays on the page once the run is over, in the same scroll.
       */
      kind: "record";
      id: string;
      createdAt: string;
      /**
       * What woke a run nobody wrote to, when its card holds its lines: quoted inside the turn,
       * under its head, as a reply quotes what it answers (the owner, 2026-12-09: a loose line
       * "floats").
       */
      woke?: RunWoke;
      turnKey: string;
      /** The turn it draws (an engine card's id: what it holds of a long run, `engineCardPaging`). */
      turnId?: TurnId | null;
      live: boolean;
      items: ReadonlyArray<RecordItem>;
      /** The person's messages sent into its run, the lines its closed card keeps (R5). */
      joined: ReturnType<typeof joinedOf>;
      /** The held, eligible sequence; raw items retain recovery and slot identity evidence. */
      chatItems: ReturnType<typeof selectChatItems>;
      paging: EngineCardPaging | null;
      hasWork: boolean;
      slot: ReturnType<typeof slotModelOf> & { readonly record: ReadonlyArray<RecordItem> };
      /** What its hands are on right now, the newest bubble; null once the run is over. */
      now: TurnHeaderActivity | null;
      /** Its answer streams under the card: nothing of its own is on its way into the chat. */
      answering: boolean;
      /**
       * Who worked and for how long, on the chat's last line beside the
       * Mate's face — on the run's last record only; null on a card the
       * person's words broke off above it.
       */
      status: RunStatus | null;
      /**
       * What the run came to, for its worked line's effort after its time
       * ("2 commands · 1 file read", `useRunEffort`, which follows a
       * change merged since); null while it runs.
       */
      outcome: OutcomeModel | null;
      /**
       * The Drafts its head names (`conversationWorkPlacement`): while it works, what its own runs
       * are about of what its row says its runs at work are about; once over, what its runs were
       * about and each it or its helpers left.
       */
      drafts?: ReadonlyArray<TurnDraft>;
    }
  | {
      /**
       * What runs alongside the Mate while it works, under its record: a
       * status bar each for a deploy, a service in trouble, the task list,
       * the helpers and the background tasks. It is the card's bottom, so it
       * may change; settling turns it into the run's result.
       */
      kind: "working";
      id: string;
      createdAt: string;
      stretchKey: string;
      turnKey: string;
      /** The card it stands in: its line and edge are keyed by it. */
      cardKey: string;
      incidents: ReadonlyArray<IncidentModel>;
      /** The run's turns are over and what it started runs on: it carries the way to stop it. */
      waiting?: boolean;
    }
  | {
      /**
       * Helpers that outlived the turn: their line stays at the conversation's bottom until they
       * end. The Mate's own jobs stand on their run's card (`jobs:`).
       */
      kind: "after-work";
      id: string;
      createdAt: string;
    }
  | {
      /** Work no run owns, drawn as it always was: a line of its own. */
      kind: "work";
      id: string;
      createdAt: string;
      groupedEntries: WorkLogEntry[];
      isExpandedToolGroupEntry: boolean;
    }
  | {
      /** An operation no run owns: its card is all there is of it. */
      kind: "operation";
      id: string;
      createdAt: string;
      operation: ZeropsOperation;
    }
  | { kind: "event"; id: string; createdAt: string; event: ConversationEvent }
  /**
   * A quiet row at the conversation's end, drawn from the caller's ConversationNotice of that id.
   */
  | { kind: "notice"; id: string; createdAt: string; noticeId: string }
  /** The task the server handed a crewmate: its card, never the person's bubble. */
  | {
      kind: "crew-card";
      id: string;
      createdAt: string;
      task: CrewCard;
      /** The lead's hand-out of a piece of its plan: the lead's own words, a turn of its own. */
      handOut?: true;
      /**
       * A run's end report whose run's card says how it ended, or a run's later report (`runReports`): the
       * crew's one line, which the Mate's next turn answers; absent, the report is a card.
       */
      toldByRunCard?: true;
      /** The Mate's turn its message opened: for a run's end report, the turn the report woke. */
      turnId?: string;
    }
  /**
   * Something said about the task after its Mate took it: its author's, never the viewer's; with
   * the task it is of (HQ's id, and the source its brief brought, where the conversation holds it).
   */
  | {
      kind: "task-message";
      id: string;
      createdAt: string;
      message: MateTaskMessage;
      taskId: string | null;
      source: MateTaskSource | null;
    }
  /**
   * A message another Mate of the person's sent this one, opening its run: that Mate's row ("From
   * Fen · Acme Docs", or "Fen answered"), never the viewer's words.
   */
  | { kind: "mate-message"; id: string; createdAt: string; item: MateMessageItem; text: string }
  | {
      /** A request a panel sent (`fromPanel`): whom it stands for, where the panel named them. */
      kind: "panel-message";
      id: string;
      createdAt: string;
      name: string | null;
      text: string;
    }
  /**
   * The conversation's quiet end while a message this Mate sent another waits for its answer: the
   * Mates it waits on, by name. It keeps no run live, and reads the same after a reload.
   */
  | {
      kind: "mate-wait";
      id: string;
      createdAt: string;
      /** The messages it sent another Mate that no answer met yet, oldest first. */
      awaited: ReadonlyArray<AwaitedMateAnswer>;
    }
  /** What a task's asker wrote where they asked, opening its conversation: theirs, never the brief. */
  | {
      kind: "task-ask";
      id: string;
      createdAt: string;
      source: MateTaskSource;
      text: string;
      /** HQ's id of the task the card is of; `null`: the conversation's own (an older server's). */
      taskId: string | null;
      /** The pictures its brief's message carries, in order: a brief's pictures, by their labels. */
      images: ReadonlyArray<ChatImageAttachment>;
      /** A crew's card stands for the task here (`crewCardTasks`): this heading draws nothing. */
      crewCard?: true;
    }
  /** A line the crew engine drew across a crewmate's chat (`crew.seam`), `words` its words. */
  | { kind: "crew-seam"; id: string; createdAt: string; seam: CrewSeam; words: string }
  | {
      /** The bottom edge of a stretch's card: nothing but the frame closing. */
      kind: "card-end";
      id: string;
      createdAt: string;
    }
  | {
      /**
       * Background work as one quiet line: work that finished outside any
       * turn, or the helpers and tasks whose results woke the run under it —
       * drawn only over a run that shows something.
       */
      kind: "background";
      id: string;
      createdAt: string;
      entries: ReadonlyArray<WorkLogEntry>;
      /** How many tasks — a task that reported twice is still one. */
      tasks: number;
      failed: number;
      /** Of them, how many its session took before they reported (a restart's lost work). */
      lost?: number;
      /** Every task a helper's: said as helpers, not as background tasks. */
      helpers: boolean;
      /** The latest task's, in the words it was given. */
      title: string | null;
      /**
       * The commands a settled turn sent to the background, on its own card
       * (`jobs:` rows): each job as it stands now, running or reported.
       */
      jobs?: ReadonlyArray<BackgroundJob>;
      /** Its run is at work or ended well (`failureStanding`): what failed of its jobs says so in no red (K9). */
      quiet?: true;
    }
  | {
      /** Something stopped the Mate: an error it could not work past. */
      kind: "error";
      id: string;
      createdAt: string;
      entry: WorkLogEntry;
      /** An expected refusal — a usage limit, a sign-in — said calmly (`ThreadEndNotice`). */
      calm?: boolean;
      /** The conversation's end row (`ThreadEndNotice`): the person may dismiss it. */
      dismissible?: boolean;
    }
  | {
      /** A usage limit: one pause, however many attempts ran into it. */
      kind: "pause";
      id: string;
      createdAt: string;
      resetsAt: string | null;
      /** The provider named by this refusal, never the current composer choice. */
      provider?: string;
      /** The window that refused ("7-day"), when this refusal's record names one. */
      window?: string;
      /** When the Mate picked up again, once it has. */
      resumedAt: string | null;
      /** The agent it picked the work up on, where that was not the one the limit held. */
      resumedOn?: string;
      /** Attempts the same limit refused after this one. */
      held: number;
      /** The limit refused the turn before it did anything: it never started. */
      beforeStart?: true;
    }
  | { kind: "outcome"; id: string; createdAt: string; outcome: OutcomeModel }
  | {
      /** A page the Mate published for the person: above its answer, live and after a reload. */
      kind: "page";
      id: string;
      createdAt: string;
      page: CallResultPage;
      /** Its call's engine item: where the heights it is laid out at are recorded. */
      itemId: string | null;
    }
  | AskRow
  | {
      /** A quiet line where a day begins, or where the conversation went quiet for a while. */
      kind: "seam";
      id: string;
      createdAt: string;
      /**
       * A new day, a long quiet stretch, where the person left off last time, where the
       * history import cut the conversation's earlier turns (`words` says what stayed behind),
       * where an imported history begins (`words` names it), or where the
       * conversation's earlier turns, not loaded yet, stand between rows kept from them (an open
       * request) and the turns loaded.
       */
      seam: "day" | "gap" | "new" | "cut" | "earlier" | "imported";
      words?: string;
      /**
       * What changed about a crewmate around where the line stands (its job, the crew's goal):
       * said on the line after its date, so a save is never a line adrift of its own.
       */
      notes?: ReadonlyArray<string>;
      /** It stands before a row of the project's flow, and joins the conversation with it. */
      flow?: true;
    }
  | {
      /**
       * The Mate's work in this conversation that no Draft holds yet, under the turn that began
       * it (`conversationWorkPlacement`): a card per work line HQ reports while the Mate works,
       * one quiet line once it stops (`draftlessWorkCards`).
       */
      kind: "draftless-work";
      id: string;
      createdAt: string;
      /**
       * The request that began the work, whole, as its work is quoted until it has a name
       * (`quotedRequest`): the person's words, no picture's label among them, and its pictures.
       */
      request: {
        readonly words: string;
        readonly pictures: ReadonlyArray<
          Parameters<typeof AttachedThumbnails>[0]["images"][number] | null
        >;
      };
      /**
       * The task whose chapter it stands in (`rowChapters`): the work is that task's, named by
       * its title, and where HQ names the task (`taskId`) its card opens that task's sheet.
       */
      ofTask?: { readonly title: string; readonly taskId: string | null };
      /** The Mate's turn still runs: the work is being built, not left. */
      running: boolean;
    }
  | {
      /**
       * A builder's piece, in its own conversation: one the person's message opened under the turn
       * that message began (`builderPieces`), one it was handed at its chapter's foot
       * (`handedPieces`). Its card is read from the crew's board by `taskId`.
       */
      kind: "builder-piece";
      id: string;
      createdAt: string;
      taskId: string;
    }
  | { kind: "proposed-plan"; id: string; createdAt: string; proposedPlan: ProposedPlan }
  /** A task taken into the Mate that waits its turn (`UpNextTask`), after the work under way. */
  | { kind: "up-next"; id: string; createdAt: string; task: UpNextTask }
  /**
   * A crew's run that reports here as a card of its own (`crewRunsIn`): at its task's chapter's
   * foot, else where it started; once a piece it worked lands, under what was said before that.
   */
  | { kind: "crew-run"; id: string; createdAt: string; run: CrewRunHere }
  /** A task the person put from here as written (`boardPutsHere`): its trace card, where it was put. */
  | {
      kind: "board-put";
      id: string;
      createdAt: string;
      taskId: string;
      /** A crew's card stands for the task here (`crewCardTasks`): it draws nothing. */
      crewCard?: true;
    }
  | {
      kind: "queued-message";
      id: string;
      createdAt: string;
      queuedMessage: QueuedComposerMessage;
      /** Oldest queued message, the one the next boundary sends. */
      isNext: boolean;
      /** A message ahead of it is held: it waits for that one. */
      heldAhead: boolean;
    };

/** A task taken into the Mate that waits its turn: its folded row's title, and the sheet it opens. */
export interface UpNextTask {
  readonly id: string;
  readonly groupId: string;
  readonly title: string;
  /** When it was taken; the rows stand in this order. */
  readonly takenAt: string;
  /** The Mate's crew that holds it (`crewOnTask`); `null`: none does, or none is read. */
  readonly crewOn: CrewOnTask | null;
}

/** What became of a crew task, as its answer's card says it at its foot (`crew.seam`). */
export interface CrewTaskOutcome {
  readonly id: string;
  readonly seam: CrewSeam;
  readonly words: string;
  readonly untitled: boolean;
}

/**
 * How much room a row keeps above itself — the conversation's rhythm, read
 * from the row before it. A turn is one group: the person's words, the card
 * of the Mate's work and its answer stand 24 px apart, ink to ink (`part`),
 * and 64 px of air open the next turn (`turn`), so the eye finds turns
 * without reading. The Mate's answer is prose: its first line's leading is
 * part of the room above it (`part-words`), and its leading and its copy line
 * are part of the room under it (`turn-after-words`). Inside a card, and
 * between a person's messages in a run, rows sit closer (`tight`, `line`,
 * `block`). A row's gap depends only on its predecessor, so it never changes
 * once both are on screen (opening a log changes the row after it — a click
 * moves what is under it, nothing else does). A seam right under a seam (a
 * day nobody spoke on, a fresh start nobody wrote into) opens a turn as any
 * seam does, named apart (`turn-seam`) so a phone can stand the pair close.
 * A crew's notes (work that went in or closed, a job or a goal that changed)
 * stand together as one group, a line apart, and a part under the day's line
 * that dates them.
 */
export type RowGap =
  | "none"
  | "tight"
  | "line"
  | "block"
  | "part"
  | "part-words"
  /** A Mate's name line under the words that started its run: a part's air, its card's own on top. */
  | "speaker"
  /** A Mate's words under its name line. */
  | "speaker-words"
  | "turn"
  | "turn-after-words"
  /** A folded answer from another Mate under the words of the turn that asked it. */
  | "turn-after-words-folded"
  /** A folded Up next row under the card or the row before it. */
  | "folded"
  /** A task's heading: 64 px of air over it, under a row with no copy line under it. */
  | "chapter"
  /** A task's heading under words: their copy line is part of that air. */
  | "chapter-words"
  /** A run's line under its task's caption. */
  | "chapter-run"
  /** A run nobody wrote to start, opening a turn: a turn's room less the well's own top room. */
  | "run"
  | "run-after-words"
  | "turn-seam";

/**
 * The run whose Mate at work stood where this row now begins: a run with
 * nothing to report settles into its line alone, and the Mate's last word
 * under it eases up from where the panel stood instead of jumping. Whether it
 * does is the page's to know — only a panel it just drew folds.
 */
export interface FoldsFrom {
  readonly turnKey: string;
  /** The card the panel stood in: its line and edge are keyed by it. */
  readonly cardKey: string;
  /** The panel's card closed with it: its bottom edge is gone too. */
  readonly cardClosed: boolean;
}

/**
 * Where a row sits in its stretch's card — the one frame a stretch of work
 * is drawn in, once it holds anything: its line is the card's top; the log,
 * the Mate at work, the words the person answered and the report its body; a
 * `card-end` row its bottom. A line with nothing under it stands alone. The answer and the person's messages stand outside it. The bottom
 * is a row of its own so no row of the body ever becomes the edge: a stretch
 * the person's message closes loses the Mate at work from under its log, and
 * the row above it must not change its frame. Rows no stretch drew have none.
 */
export type CardSlice = "top" | "middle" | "bottom";

/**
 * One thing a run's record holds, at the moment it happened — its `key`
 * stable from its first sight, so the record only ever grows at its end.
 */
export type RecordItem =
  /** A call it made: in words, its command after them, how long. */
  | {
      readonly kind: "step";
      readonly key: string;
      readonly at: string;
      readonly step: WorkStep;
      /**
       * While the run goes on, a line that folds calls in a row (`foldSteps`)
       * carries each as a line of its own: the live slot draws one it still
       * holds as it ended, and the history folds it in once it lands.
       */
      readonly parts?: ReadonlyArray<{
        readonly kind: "step";
        readonly key: string;
        readonly at: string;
        readonly step: WorkStep;
      }>;
    }
  /** A stretch of thinking, however short: a bubble of its own, and how long it took. */
  | {
      readonly kind: "thought";
      readonly key: string;
      readonly at: string;
      readonly messages: ReadonlyArray<ChatMessage>;
      readonly durationMs: number | null;
    }
  /**
   * A question it asked the person with its question tool, in its own words:
   * its side of the card, in its tint — the person's answer, their item under
   * it — asked and waiting, or answered.
   */
  | {
      readonly kind: "question";
      readonly key: string;
      readonly at: string;
      readonly questions: ReadonlyArray<string>;
      /** The run's request: what the question above the composer names. */
      readonly askId: string;
      /** What became of it (`askedQuestionStanding`): its card says it, a line once told. */
      readonly standing: AskedQuestionStanding;
    }
  /** Its words to the person on the way, in full. */
  | {
      readonly kind: "note";
      readonly key: string;
      readonly at: string;
      readonly message: ChatMessage;
    }
  /**
   * Where the person spoke into the run: a message sent into it is its bubble here, where it
   * reached the Mate, with its delivery in words (a queued one stands after the card, not here);
   * their answer to its question stands here whole, under the question, and nowhere else.
   */
  | {
      readonly kind: "person";
      readonly key: string;
      readonly at: string;
      /** A message sent into the run; an answer has its words instead. */
      readonly message?: ChatMessage;
      readonly words?: string;
      /**
       * Sent into the running turn (R3): `waiting` while the running step holds it, `taken` once
       * its agent's model took it (`takenAt`), `sent` where no taking was told (the run ended, or
       * an agent that cannot say).
       */
      readonly into?: PersonInto;
    }
  /** A platform operation, once it settled: one line, its card a click away. */
  | {
      readonly kind: "operation";
      readonly key: string;
      readonly at: string;
      readonly operation: ZeropsOperation;
      /**
       * Its call never returned: "stale" while the run goes on (a newer batch
       * started), "closed" once it settled without it — "No result".
       */
      readonly noResult?: "stale" | "closed";
    }
  /** Helpers it started, a batch or a workflow at once. */
  | {
      readonly kind: "helpers";
      readonly key: string;
      readonly at: string;
      readonly entry: WorkLogEntry;
    }
  /** A background task or a helper reporting back: where its result reached the run. */
  | {
      readonly kind: "task";
      readonly key: string;
      readonly at: string;
      readonly entry: WorkLogEntry;
    }
  /** Its to-do list: one line for the run, its latest state. */
  | {
      readonly kind: "plan";
      readonly key: string;
      readonly at: string;
      readonly plan: TurnPlanEntry;
    }
  /** The browser checks a settled stretch made: a frame per take. */
  | {
      readonly kind: "strip";
      readonly key: string;
      readonly at: string;
      readonly strip: BrowserStripModel;
    }
  /** A service that stopped answering, once the stretch is over. */
  | {
      readonly kind: "incident";
      readonly key: string;
      readonly at: string;
      readonly incident: IncidentModel;
    }
  | {
      readonly kind: "event";
      readonly key: string;
      readonly at: string;
      readonly event: ConversationEvent;
    }
  /** A line the crew engine drew across a crewmate's chat while it ran (`crew.seam`). */
  | {
      readonly kind: "crew-seam";
      readonly key: string;
      readonly at: string;
      readonly seam: CrewSeam;
      readonly words: string;
    }
  /** An engine notice, retaining whether it warned or stopped the run. */
  | {
      readonly kind: "error" | "warning";
      readonly key: string;
      readonly at: string;
      readonly entry: WorkLogEntry;
    }
  /** Any other call: said as a step. */
  | {
      readonly kind: "call";
      readonly key: string;
      readonly at: string;
      readonly entry: WorkLogEntry;
    };

/** A notice's row (`notice`): it stands under the conversation's last turn and is never one. */
const NOTICE_ROW = "notice:";

/** Whether a row is the conversation's own: never a notice standing under its last turn. */
export const ownRow = (id: string): boolean => !id.startsWith(NOTICE_ROW);

/**
 * Where the old tail, the conversation's last row but the notices under it, stands in the new
 * order: -1 when it is gone. A message sent with a notice standing at the end comes in above that
 * notice, and is the end's arrival all the same.
 */
function oldTailIn(previous: ReadonlyArray<string>, next: ReadonlyArray<string>): number {
  const tail = previous.findLast(ownRow);
  return tail === undefined ? -1 : next.indexOf(tail);
}

/** New rows before the previously painted tail are history joining, rather than a live arrival. */
export function historicalInsertions(
  previous: ReadonlyArray<string>,
  next: ReadonlyArray<string>,
): ReadonlySet<string> {
  const end = oldTailIn(previous, next);
  const known = new Set(previous);
  return new Set(next.slice(0, Math.max(0, end)).filter((id) => !known.has(id)));
}

/** The rows that came after the list's old tail: arrivals at the conversation's end. */
export function endArrivals(
  previous: ReadonlyArray<string>,
  next: ReadonlyArray<string>,
): ReadonlySet<string> {
  const end = oldTailIn(previous, next);
  const known = new Set(previous);
  return new Set(next.slice(end + 1).filter((id) => !known.has(id)));
}

/**
 * The messages that waited in the queue as a line of the run's card above it and now stand under
 * that card: their run gone on to a card of its own under the card's answer (CS-QUEUED-LINE).
 * Each glides from where it stood to its new place, never a jump.
 */
export function messagesMovedUnderCard(
  previous: ReadonlyArray<MovedRow>,
  next: ReadonlyArray<MovedRow>,
): ReadonlySet<string> {
  const at = new Map(next.map((row, index) => [row.id, index]));
  const moved = new Set<string>();
  // The first card under each row, read from the end: one pass.
  let cardUnder: string | undefined;
  for (let index = previous.length - 1; index >= 0; index -= 1) {
    const row = previous[index]!;
    if (row.kind === "card" || row.kind === "record") cardUnder = row.id;
    if (!waitsInQueue(row) || cardUnder === undefined) continue;
    const now = at.get(row.id);
    const cardNow = at.get(cardUnder);
    if (now !== undefined && cardNow !== undefined && cardNow < now) moved.add(row.id);
  }
  return moved;
}

/** What `messagesMovedUnderCard` reads of a row: its kind, its id, and a message's queue. */
export interface MovedRow {
  readonly kind: string;
  readonly id: string;
  readonly message?: object;
}

/** A message row waiting in the queue behind a run. */
export const waitsInQueue = (row: MovedRow): boolean =>
  row.kind === "message" &&
  row.message !== undefined &&
  "queued" in row.message &&
  row.message.queued === true;

/** Streamed words carry their line, including its first words; other arrivals still glide. */
function streamedRecordGrowth(
  previous: Pick<Extract<MessagesTimelineRow, { kind: "record" }>, "items" | "slot"> | undefined,
  next: Pick<Extract<MessagesTimelineRow, { kind: "record" }>, "items" | "slot">,
): boolean {
  if (previous === undefined) return false;
  // The active note lives in the slot; its words reach the leaf subscription before its record.
  // Its first words can arrive after the empty slot was measured on reload.
  // Another item's new shape or a changed sequence still arrives by a glide.
  return (
    next.slot.live.some((item) => item.kind === "note" && item.message.streaming === true) &&
    (
      [
        [previous.items, next.items],
        [previous.slot.live, next.slot.live],
      ] as const
    ).every(
      ([before, after]) =>
        before === after ||
        (before.length === 0 &&
          after.length === 1 &&
          after[0]?.kind === "note" &&
          after[0].message.streaming === true) ||
        (before.length === after.length &&
          after.every((item, index) => {
            const old = before[index];
            return (
              item === old ||
              (item.key === old?.key &&
                ((item.kind === "note" &&
                  item.message.streaming === true &&
                  old.kind === "note" &&
                  old.message.streaming === true) ||
                  // Native receipts rebuild the warning even when its rendered words are unchanged.
                  (item.kind === "warning" &&
                    old.kind === "warning" &&
                    item.entry.label === old.entry.label &&
                    item.entry.detail === old.entry.detail)))
            );
          })),
    )
  );
}

/**
 * How much of a row's new size the end follower carries at once; the rest of the way to the end
 * is an arrival's glide. Growth of what is already there is carried whatever it is — a picture
 * laying out, words reflowing at a new width, an estimate replaced by the real height, words
 * streaming in. Only an arrival glides: a row that came at the end, and something new entering
 * the live run other than its streamed words.
 */
export function carriedRowGrowth(row: {
  readonly inserted: boolean;
  /** It came at the end and its arrival has not yet landed (`endArrivals`). */
  readonly arriving: boolean;
  readonly previous: MessagesTimelineRow | undefined;
  readonly next: MessagesTimelineRow | undefined;
  readonly size: number;
  readonly previousSize: number;
}): number {
  const growth = Math.max(0, row.size - row.previousSize);
  if (row.inserted) return row.previous === undefined ? row.size : growth;
  if (row.arriving) return 0;
  // A card grows as its line does: the record heads it.
  const previous = row.previous?.kind === "card" ? row.previous.parts[0] : row.previous;
  const next = row.next?.kind === "card" ? row.next.parts[0] : row.next;
  if (
    next?.kind === "record" &&
    next.live &&
    previous !== undefined &&
    previous !== next &&
    !streamedRecordGrowth(previous.kind === "record" ? previous : undefined, next)
  )
    return 0;
  return growth;
}

/**
 * What woke a run nobody wrote to: background work that finished (`background`), HQ's notice
 * that one of its Mate's Drafts failed its check or no longer merges (`notice`), or one of its
 * Drafts that merged (`merged`: its wake, once main's previews run it).
 */
export type RunWoke =
  | {
      readonly kind: "background";
      /** What the background work says of itself (`backgroundSaid`). */
      readonly said: string;
      /** It failed: the quote wears the failed ink while the run works. */
      readonly failed: boolean;
    }
  | { readonly kind: "notice"; readonly about: NoticeKey["about"] }
  | {
      readonly kind: "merged";
      /** The merged Draft, its sender as a notice's Draft is (`EngineRunCard.wokeByMerge`). */
      readonly draft: { readonly appId: string; readonly number: number };
    };

/** What background work that woke a run says of itself, as the run quotes it. */
function backgroundWoke(facts: BackgroundOpener): RunWoke {
  const line = backgroundLineOf(backgroundRowItems(facts), facts.helpers);
  return { kind: "background", said: backgroundSaid(line), failed: line.failed };
}

/** A background row's facts: what ran, how it ended, whose (`background`). */
interface BackgroundOpener {
  readonly key: string;
  readonly entries: ReadonlyArray<WorkLogEntry>;
  readonly tasks: number;
  readonly failed: number;
  readonly lost?: number;
  readonly helpers: boolean;
  readonly title: string | null;
}

export type MessagesTimelineRow = MessagesTimelineRowBody & {
  readonly gap?: RowGap;
  readonly card?: CardSlice;
  /**
   * Nothing stands in this row's card but its line's row: a settled run with
   * nothing to report, or a live one with nothing running alongside it. That
   * row draws the card whole, so its corners are its own — the composer's
   * around the line alone, the card's once more stands in it — and the rest
   * of its rows draw nothing (`[data-card-whole]`). On each of its rows.
   */
  readonly cardWhole?: true;
  /**
   * The finished run whose card this row is a slice of, by its turn's key: folded to its line, such
   * a card paints no tray on any of its slices (`runFoldOf`), so a finished run's name line reads
   * the same with results under it as with none.
   */
  readonly cardOver?: string;
  /**
   * A finished run's card and the answer right under it are one card: the run's line is its head,
   * the answer its body. On the card's rows and on the answer's, which keeps no room above it.
   */
  readonly cardWords?: true;
  /**
   * A finished run's card that lists its jobs folded (`jobsListStands`): folded to its line it
   * still paints its tray, its jobs inside it, never under a bare line. On each of its rows.
   */
  readonly cardListed?: true;
};

function isPersonRow(row: MessagesTimelineRow): boolean {
  return (row.kind === "message" && row.message.role === "user") || row.kind === "queued-message";
}

/** A person's message with a line of its standing under its bubble. */
function linedUnder(row: MessagesTimelineRow): boolean {
  return (
    row.kind === "message" &&
    (row.receipt === "queued" ||
      row.receipt === "held" ||
      row.receipt === "unconfirmed" ||
      row.receipt === "stopped")
  );
}

function closesTurn(row: MessagesTimelineRow): boolean {
  return (row.kind === "message" && row.message.role === "assistant") || row.kind === "outcome";
}

/** The Mate talking to the person: its line of copy and time keeps room under it already. */
function isMateProse(row: MessagesTimelineRow): boolean {
  return row.kind === "message" && row.message.role === "assistant";
}

/** Words whose copy line ends them: no work card stands between it and the row under them. */
function endsInCopyLine(row: MessagesTimelineRow): boolean {
  return isMateProse(row) && !(row.kind === "message" && (row.report?.cards?.length ?? 0) > 0);
}

/**
 * The task a row heads in its conversation: a chapter's opening, or the card of the board ask
 * that proposed it here (`taskAskHeads`); `null` for every other row. What finds a task's head —
 * the bar over the column, a conversation opened at a task — reads it here.
 */
export function headedTask(
  row: MessagesTimelineRow,
): { readonly taskId: string | null; readonly source: MateTaskSource } | null {
  if (row.kind === "task-ask") return { taskId: row.taskId, source: row.source };
  if (row.kind === "board-request") return row.task ?? null;
  return null;
}

/** A task a row heads in its conversation (`headedTask`). */
type HeadedTask = NonNullable<ReturnType<typeof headedTask>>;

/** The chapter a row stands in: its task, and whether the row is the task's heading. */
interface RowChapter {
  readonly task: HeadedTask;
  readonly head: boolean;
}

/**
 * The HQ id of the task a turn's opening row says it is of: a task's word told to its Mate, or the
 * person's message naming its task (an automated Mate's); `undefined`: it names none.
 */
function openerTaskId(row: MessagesTimelineRow): string | null | undefined {
  if (row.kind === "task-message") return row.taskId;
  if (row.kind === "message" && row.message.role === "user") return row.message.taskId;
  return undefined;
}

/**
 * The task chapter each row stands in, by its index; `null`: none. A chapter opens at its task's
 * heading and holds that turn, and every later turn its opening row says is of the task (a word
 * on it told to its Mate, a message naming it), wherever it stands. Any other turn (a question,
 * a command, another Mate's message) is no task's: the rows down to the next turn's opening are in
 * no chapter. A message sent into a running turn, and a resume of it, stay in that turn.
 */
function rowChapters(rows: ReadonlyArray<MessagesTimelineRow>): Array<RowChapter | null> {
  const tasks = new Map<string | null, HeadedTask>();
  let current: HeadedTask | null = null;
  return rows.map((row) => {
    const heads = headedTask(row);
    if (heads !== null) {
      tasks.set(heads.taskId, heads);
      current = heads;
      return { task: heads, head: true };
    }
    // A crew's run for a task stands in that task's chapter, whatever turn it stands after.
    const crewTask =
      row.kind === "crew-run" && row.run.taskId !== null ? tasks.get(row.run.taskId) : undefined;
    if (crewTask !== undefined) return { task: crewTask, head: false };
    const continues =
      (row.kind === "message" && row.aside) ||
      (row.kind === "event" && row.event.type === "resumed");
    if (!continues && (isPersonRow(row) || opensRun(row))) {
      const taskId = openerTaskId(row);
      current = taskId === undefined ? null : (tasks.get(taskId) ?? null);
    }
    return current === null ? null : { task: current, head: false };
  });
}

/**
 * What stands where the person's message would, opening a run nobody typed:
 * a command, a resume, the task handed to a crewmate, the crew's report, what woke the Mate
 * (`woke:` — background work no run owns is a line of its own, not an opener).
 */
/** Something opened in the conversation: a task's heading, the person's words, or a run's start. */
function opens(row: MessagesTimelineRow): boolean {
  return headedTask(row) !== null || isPersonRow(row) || opensRun(row);
}

function opensRun(row: MessagesTimelineRow): boolean {
  return (
    (row.kind === "background" && row.id.startsWith("woke:")) ||
    row.kind === "crew-card" ||
    row.kind === "task-message" ||
    row.kind === "mate-message" ||
    row.kind === "panel-message" ||
    row.kind === "task-ask" ||
    (row.kind === "event" &&
      (row.event.type === "command" ||
        row.event.type === "resumed" ||
        row.event.type === "crew-report"))
  );
}

/** The room that opens a new turn under `previous`: after an answer, its copy line is part of it. */
/** A line of the project's flow: what happened to a change (accepted, asked, merged, dropped). */
function isChangeNotice(row: MessagesTimelineRow): boolean {
  return row.kind === "event" && row.event.type === "change-notice";
}

/** A crew's line saying what became of a task: its work went in, or closed with nothing to add. */
function isTaskOutcome(row: MessagesTimelineRow): boolean {
  return row.kind === "crew-seam" && (row.seam.seam === "landed" || row.seam.seam === "closed");
}

/** A save's note drawn as a rule across the column (`foldCrewNotes` leaves it where no date is near). */
export function isCrewRule(row: MessagesTimelineRow): boolean {
  return row.kind === "crew-seam" && row.seam.seam === "saved";
}

function turnAfter(previous: MessagesTimelineRow): RowGap {
  return isMateProse(previous) ? "turn-after-words" : "turn";
}

/** A message this conversation sent another Mate that no answer met yet (`awaitedMateAnswers`). */
export interface AwaitedMateAnswer {
  /** HQ's id of the message. */
  readonly id: string;
  /** The asked Mate's project: its face, its live state and its conversation are found by it. */
  readonly projectId: string;
  /** The asked Mate as the menu names it ("Fia"). */
  readonly name: string;
  /** What it asked, where the call's input holds it. */
  readonly words: string | undefined;
  /** When it was asked. */
  readonly askedAt: string;
}

/**
 * The answers this conversation waits for, oldest ask first: each message it sent
 * (`zerops_message_mate`, as its result says) that no message in it answers yet
 * (`mateMessage.inReplyTo`).
 */
function awaitedMateAnswers(
  entries: ReadonlyArray<TimelineEntry>,
): ReadonlyArray<AwaitedMateAnswer> {
  const answered = new Set<string>();
  for (const entry of entries) {
    const reply = entry.kind === "message" ? entry.message.mateMessage?.inReplyTo : undefined;
    if (reply !== undefined) answered.add(reply);
  }
  const awaited: AwaitedMateAnswer[] = [];
  for (const entry of entries) {
    if (entry.kind !== "work" && entry.kind !== "generic-call") continue;
    const sent = entry.entry.mateMessageSent;
    if (sent === undefined || answered.has(sent.id)) continue;
    awaited.push({
      id: sent.id,
      projectId: sent.to.projectId,
      name: sentToName(sent),
      words: sent.words,
      askedAt: entry.entry.createdAt,
    });
  }
  return awaited;
}

export function rowGap(
  previous: MessagesTimelineRow | undefined,
  row: MessagesTimelineRow,
): RowGap {
  if (previous === undefined) return "none";
  // The lead's hand-out is the lead's turn: what follows it opens the next one.
  if (previous.kind === "crew-card" && previous.handOut === true)
    return row.kind === "record" || row.kind === "work-line" ? "run" : "turn";
  // A task waiting its turn hangs under the work before it, as the next to start.
  if (row.kind === "up-next") return "folded";
  // A crew's run is a card of its own, a turn's air from the work over it; right under its task's
  // heading it hugs the heading, as the Mate's own card does.
  if (row.kind === "crew-run")
    return previous.kind === "task-ask" || previous.kind === "board-request"
      ? "chapter-run"
      : turnAfter(previous);
  // What runs alongside hangs from the record; the record starts its card,
  // as a run's line with no chat does.
  if (row.kind === "working") return "tight";
  // A restart heads the turn under it as an event does: under the day's line it is a part of
  // what that line dates, never a second seam a turn's air away from it.
  if (isRestartRow(row) && previous.kind === "seam") return "part";
  // A save's note that found no dated line to stand on is a rule of its own: a seam.
  const rule = row.kind === "seam" || isCrewRule(row);
  const underRule = previous.kind === "seam" || isCrewRule(previous);
  // A crew's other lines (its conversation began anew, unsaved work was kept, what became of a
  // task whose answer is out of reach) stand together: under a rule they are a part of what it
  // opens, under another such line the next line of the group, under the answer they follow from
  // in its copy line's room. A turn's air over each one left every line adrift on its own.
  if (row.kind === "crew-seam" && !rule) {
    if (underRule) return "part";
    if (previous.kind === "crew-seam") return "line";
    if (isTaskOutcome(row) && closesTurn(previous))
      return endsInCopyLine(previous) ? "none" : "part";
    return turnAfter(previous);
  }
  // A seam opens the turn under it: a turn's air above it, a part's under it.
  if (rule) return underRule ? "turn-seam" : turnAfter(previous);
  // What follows a rule is a part of what the rule opens. A crew's event line is no rule: a
  // task's heading after it keeps its chapter's air, as after any event.
  if (previous.kind === "seam") return isMateProse(row) ? "part-words" : "part";
  if (previous.kind === "crew-seam" && row.kind !== "crew-card")
    return isMateProse(row) ? "part-words" : "part";
  if (isPersonRow(row)) {
    // A message's line under its bubble (queued, held, not confirmed) hugs that bubble: the next
    // message keeps a line's room from it, or it reads as that line's.
    if (isPersonRow(previous)) return linedUnder(previous) ? "line" : "tight";
    // A message waiting to be sent goes into the run on screen, and what the
    // person said into a run nobody typed is that run's: parts of its turn.
    if (opensRun(previous) || (row.kind === "queued-message" && !isMateProse(previous)))
      return "part";
    return turnAfter(previous);
  }
  // The answer is the turn's last part: under its Mate's name line, or the words it answers.
  if (isMateProse(row)) {
    if (isMateProse(previous)) return "block";
    // A finished run's result, or what it sent to the background, stands under its Mate's name
    // line: the words follow as under the line itself, which already named their Mate (an opened
    // card keeps its room under its own edge, `TimelineRowFrame`).
    return previous.kind === "record" ||
      previous.kind === "work-line" ||
      previous.kind === "outcome" ||
      previous.kind === "background"
      ? "speaker-words"
      : "part-words";
  }
  if (row.kind === "record" || row.kind === "work-line") {
    // The card under the words that started its run is a part of their turn;
    // a run nobody wrote to start opens a turn of its own.
    // A task's heading hugs the work under it: the card starts close under the heading's line.
    if (previous.kind === "task-ask" || previous.kind === "crew-card") return "chapter-run";
    if (isPersonRow(previous) || opensRun(previous)) return "speaker";
    return isMateProse(previous) ? "run-after-words" : "run";
  }
  // Another Mate's answer to this Mate's message folds into the turn that asked it.
  if (
    row.kind === "mate-message" &&
    row.item.kind === "answer" &&
    row.item.inReplyTo !== undefined &&
    isMateProse(previous)
  )
    return "turn-after-words-folded";
  // A task's chapter opens with the same air over its heading whatever ends the chapter before:
  // under words, their copy line is part of it.
  if (row.kind === "task-ask" || row.kind === "crew-card")
    return isMateProse(previous) ? "chapter-words" : "chapter";
  if (opensRun(row)) return isPersonRow(previous) ? "part" : turnAfter(previous);
  // The work a turn began stands under it, as a change's card stands under its answer.
  if (row.kind === "draftless-work" || row.kind === "builder-piece") return "part";
  // A page the Mate published is a part of its turn, as its answer under it is.
  if (row.kind === "page") return previous.kind === "page" ? "block" : "part";
  // A change HQ refused, said under the answer, is that turn's: the words' copy line is its room,
  // and under the work's card it is a part of its own.
  if (row.kind === "event" && row.id.startsWith("refused:") && isMateProse(previous))
    return endsInCopyLine(previous) ? "none" : "part";
  // What happened to a task's run with no words (it never started) stands where its words would.
  if (row.kind === "event" && (previous.kind === "task-ask" || previous.kind === "crew-card"))
    return "part";
  // What happened to a change (accepted, merged, dropped) follows from the turn above it, so it
  // stands under that turn: in the copy line's room under words, a part's room under anything
  // else, and a line from the step before it. A turn's room on both sides left one grey line
  // adrift between two turns; what opens the next turn keeps its turn's room under it.
  if (isChangeNotice(row)) {
    if (isChangeNotice(previous)) return "line";
    return endsInCopyLine(previous) ? "none" : "part";
  }
  // Something that happened outside the turn before it (a change landing, a release, a command,
  // a failure of the next run) stands a turn's room from it, as anything that opens a turn does.
  if (row.kind === "event") return turnAfter(previous);
  if (closesTurn(previous)) return row.kind === "outcome" ? "line" : "block";
  // The result hangs from its heading or its record: they read as one.
  if (row.kind === "outcome" && (previous.kind === "work-line" || previous.kind === "record"))
    return "tight";
  return "line";
}

/**
 * A crew's notes joined to what they belong to, so none stands adrift between turns. What became
 * of a task goes to the foot of the answer over it (`taskOutcomes`). A save's note (its job or the
 * crew's goal changed) goes onto the dated line beside it (`notes`), else onto the save's note
 * before it; alone, it stays and is drawn as a rule. The rows written anew are replaced in place;
 * the rows that go are returned.
 */
function foldCrewNotes(rows: MessagesTimelineRow[]): ReadonlyArray<number> {
  const dated = (row: MessagesTimelineRow | undefined) =>
    row?.kind === "seam" && (row.seam === "day" || row.seam === "gap") ? row : undefined;
  const drops: number[] = [];
  // The last row that stays (a card's edge is no row of the conversation), and the task whose
  // heading the rows stand under.
  let kept = -1;
  let chapter: string | null = null;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    if (row.kind === "card-end") continue;
    if (row.kind === "crew-card") chapter = row.task.typed?.taskId ?? null;
    if (row.kind === "crew-seam") {
      const before = kept === -1 ? undefined : rows[kept];
      const { seam } = row;
      if (
        (seam.seam === "landed" || seam.seam === "closed") &&
        before?.kind === "message" &&
        before.message.role === "assistant"
      ) {
        rows[kept] = {
          ...before,
          taskOutcomes: [
            ...(before.taskOutcomes ?? []),
            { id: row.id, seam, words: row.words, untitled: chapter === seam.taskId },
          ],
        };
        drops.push(index);
        continue;
      }
      if (seam.seam === "saved") {
        const note = crewSavedLine(row.words);
        const over = dated(before);
        if (over !== undefined) {
          rows[kept] = { ...over, notes: [...(over.notes ?? []), note] };
          drops.push(index);
          continue;
        }
        // The dated line after it, past the other notes saved with it.
        let after = index + 1;
        while (after < rows.length && isCrewRule(rows[after]!)) after += 1;
        const under = dated(rows[after]);
        if (under !== undefined) {
          rows[after] = { ...under, notes: [...(under.notes ?? []), note] };
          drops.push(index);
          continue;
        }
        if (before !== undefined && before.kind === "crew-seam" && isCrewRule(before)) {
          rows[kept] = { ...before, words: `${crewSavedLine(before.words)} · ${note}` };
          drops.push(index);
          continue;
        }
      }
    }
    kept = index;
  }
  return drops;
}

/** The line where earlier turns not loaded yet stand, after rows kept from them on their own. */
export const EARLIER_SEAM_ID = "seam:earlier";

export interface StableMessagesTimelineRowsState {
  byId: Map<string, MessagesTimelineRow>;
  result: MessagesTimelineRow[];
}

/**
 * The row that keeps the reader's place as earlier turns land: the first row in sight (`sight`, top
 * to bottom) of the turns read, as `rows` stand before they land. The turns read begin at their
 * first message: what stands above it was kept from earlier turns on its own (an open ask, with
 * or without the line where the earlier turns go) and joins its turn when they come. Never a line
 * of time: a day's line, keyed by its day, goes to where the day begins (held, it threw the
 * conversation 3,300 px down, Nova, 2026-09-28), and one that stays is drawn anew where it now
 * stands (the conversation's first stands taller; held, the rows under it moved 28 px). With no
 * message read, the first row in sight that is no line.
 */
export function earlierTurnsHold(
  sight: ReadonlyArray<string>,
  rows: ReadonlyArray<{ readonly id: string; readonly kind: string }>,
): string | null {
  const read = Math.max(
    0,
    rows.findIndex((row) => row.kind === "message"),
  );
  for (const id of sight) {
    const at = rows.findIndex((row) => row.id === id);
    if (at >= read && rows[at]!.kind !== "seam") return id;
  }
  return null;
}

/**
 * Whether the earlier turns load by themselves now (Karel, 2026-12-20: "muselo se tam pořád mačkat
 * to tlačítko"): the person's own move up (`towardTop`, a scroll up or a wheel up at the top) has
 * brought their line (`line`, absent while it is not drawn) within a screen above the view. Once
 * per move of the person's (`moved`): a page that lands, or the list keeping the row read in
 * place, moves nothing, so a page that leaves the line in sight never asks for the next one.
 */
export function earlierTurnsReached(input: {
  readonly moved: boolean;
  readonly loading: boolean;
  readonly towardTop: boolean;
  readonly line: { readonly top: number; readonly bottom: number } | null;
  readonly view: { readonly top: number; readonly bottom: number };
}): boolean {
  if (!input.moved || input.loading || !input.towardTop || input.line === null) return false;
  const screen = input.view.bottom - input.view.top;
  return input.line.bottom >= input.view.top - screen && input.line.top <= input.view.bottom;
}

/** A helper's finish, as the helpers panel knows it: which one, and when. */
export interface HelperFinish {
  readonly id: string;
  readonly title: string;
  readonly finishedAt: string;
  readonly failed: boolean;
  /** Its session went before it reported (a restart): the note of it is what woke the Mate. */
  readonly lost?: true;
}

/** Every helper the panel knows to have ended, done, failed or lost, with its time. */
export function helperFinishesOf(model: AgentPanelModel): HelperFinish[] {
  const agents = [
    ...model.directAgents,
    ...model.workflows.flatMap((group) => [
      ...group.phases.flatMap((phase) => phase.members),
      ...group.unphasedMembers,
    ]),
  ];
  return agents.flatMap((agent) =>
    (agent.status === "completed" || agent.status === "failed" || agent.status === "interrupted") &&
    agent.completedAt
      ? [
          {
            id: agent.id,
            title: agent.title,
            finishedAt: agent.completedAt,
            failed: agent.status === "failed",
            ...(agent.status === "interrupted" ? { lost: true as const } : {}),
          },
        ]
      : [],
  );
}

/** The question the Mate asked and the person has not answered yet, if one waits. */
function pendingQuestion(stretch: Stretch): Extract<TimelineEntry, { kind: "work" }> | null {
  const asked = stretch.entries.findLast(
    (entry): entry is Extract<TimelineEntry, { kind: "work" }> =>
      entry.kind === "work" && entry.entry.inputQuestions !== undefined,
  );
  if (asked === undefined) return null;
  const answered = stretch.entries.some(
    (entry) =>
      entry.kind === "work" &&
      entry.entry.inputAnswers !== undefined &&
      (asked.entry.inputRequestId === undefined ||
        entry.entry.inputRequestId === asked.entry.inputRequestId),
  );
  return answered ? null : asked;
}

/**
 * Whether an approval the Mate asked for still waits on the person: one asked
 * for and not given yet, the clock standing still meanwhile (`waitedOn`).
 */
function approvalPending(stretch: Stretch): Extract<TimelineEntry, { kind: "work" }> | null {
  const open: Array<Extract<TimelineEntry, { kind: "work" }>> = [];
  for (const entry of stretch.entries) {
    if (entry.kind !== "work") continue;
    if (entry.entry.sourceActivityKind === "approval.requested") open.push(entry);
    else if (entry.entry.sourceActivityKind === "approval.resolved") open.shift();
  }
  return open.at(-1) ?? null;
}

/**
 * The pages a turn's calls published, each the newest under its title (`newestPages`): a call's
 * record carries its page by reference (`zerops_publish_page`), on the engine only.
 */
function turnPages(turn: ConversationTurn): Array<Extract<MessagesTimelineRow, { kind: "page" }>> {
  const pages: Array<Extract<MessagesTimelineRow, { kind: "page" }>> = [];
  for (const stretch of turn.stretches)
    for (const candidate of stretch.entries) {
      if (candidate.kind !== "generic-call" && candidate.kind !== "work") continue;
      const page = candidate.entry.publishedPage;
      if (page === undefined) continue;
      pages.push({
        kind: "page",
        id: `page:${candidate.entry.toolCallId ?? candidate.id}`,
        createdAt: new Date(page.publishedAt).toISOString(),
        page,
        itemId: candidate.entry.toolCallId ?? null,
      });
    }
  return newestPages(pages, (row) => row.page.title);
}

/**
 * How long a run waited, which is not the Mate's work: on the person, from
 * each question or approval it asked to their answer, and on its helpers,
 * from a turn's end to the turn their results woke (review of pass 42: a
 * 20-minute helper between two short turns read "worked 21m"). Live, a wait
 * still open is where the clock stands still; settled, a person's wait
 * lasted to the run's end.
 */
function waitedOn(turn: ConversationTurn): {
  waitedMs: number;
  /** Of it, what it waited on the person alone: their answers and approvals. */
  personMs: number;
  waitingSince: string | null;
} {
  let waitedMs = 0;
  let personMs = 0;
  let since: TimelineEntry | null = null;
  for (const [position, stretch] of turn.stretches.entries()) {
    const before = position === 0 ? null : (turn.stretches[position - 1]?.endedAt ?? null);
    if (stretch.lead === null && before !== null) {
      waitedMs += Math.max(0, Date.parse(stretch.startedAt) - Date.parse(before)) || 0;
    }
    for (const entry of stretch.entries) {
      if (entry.kind !== "work") continue;
      const kind = entry.entry.sourceActivityKind;
      if (kind === "user-input.requested" || kind === "approval.requested") since ??= entry;
      else if ((kind === "user-input.resolved" || kind === "approval.resolved") && since !== null) {
        personMs += Math.max(0, Date.parse(entry.createdAt) - Date.parse(since.createdAt)) || 0;
        since = null;
      }
    }
  }
  waitedMs += personMs;
  if (since === null) {
    return { waitedMs, personMs, waitingSince: null };
  }
  if (turn.live) return { waitedMs, personMs, waitingSince: since.createdAt };
  const end = turn.stretches.at(-1)?.endedAt ?? null;
  const left = Math.max(0, end === null ? 0 : Date.parse(end) - Date.parse(since.createdAt)) || 0;
  return { waitedMs: waitedMs + left, personMs: personMs + left, waitingSince: null };
}

/**
 * Where a run's span begins: its admission, the moment it left its queue, so the session opening
 * is its work and the clock counts through it at one step a second (its count from the start held
 * 0:03 for 3.96 s, 2026-11-20); the queue before it is not work (Theo, 2026-11-13).
 */
function runSpanStart(run: RunRecord): number | null {
  return run.admittedAt ?? run.startedAt;
}

/**
 * An engine card's runs as the engine recorded them: the time the runs over ran, each from its
 * admission to its end, and when the one on, if any, was admitted. Over, less what it waited on the
 * person, it is the card's worked time; the wait on its jobs between the runs is not work (V1
 * already leaves a wait on helpers out, review of pass 42).
 */
function engineRanSoFar(runs: ReadonlyArray<RunRecord>): {
  readonly ms: number;
  readonly since: number | null;
} {
  let ms = 0;
  let since: number | null = null;
  for (const run of runs) {
    const start = runSpanStart(run);
    if (start === null) continue;
    if (run.endedAt === null) since = start;
    else ms += Math.max(0, run.endedAt - start);
  }
  return { ms, since };
}

/** A call of the stretch, as the batch rule reads it: a call of the Mate's own, or an operation's. */
type BatchEntry = Extract<TimelineEntry, { kind: "work" | "generic-call" | "operation" }>;

function epoch(iso: string | undefined): number | null {
  if (iso === undefined) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * What the batch rule reads off the whole thread: the calls that returned, by
 * their call id — a start whose completion was filed under another turn, or
 * none, never merged with it (`session-logic` collapses by turn and call id),
 * yet its call returned — and, by the thread's provider, whether a call that
 * names no response goes stale by timing (`batchesByTiming`).
 */
interface BatchReading extends BatchRule {
  readonly returned: ReadonlySet<string>;
}

function batchReadingOf(entries: ReadonlyArray<TimelineEntry>, rule: BatchRule): BatchReading {
  const returned = new Set<string>();
  for (const entry of entries) {
    if (entry.kind !== "work" && entry.kind !== "generic-call") continue;
    const { toolCallId, toolLifecycleStatus } = entry.entry;
    if (toolCallId !== undefined && toolLifecycleStatus !== undefined) {
      if (toolLifecycleStatus !== "inProgress") returned.add(toolCallId);
    }
  }
  return { returned, byTiming: rule.byTiming };
}

/** A start whose call's completion stands apart from it in the thread: the completion tells it. */
function startOfAReturnedCall(work: WorkLogEntry, returned: ReadonlySet<string>): boolean {
  return (
    work.toolLifecycleStatus === "inProgress" &&
    work.toolCallId !== undefined &&
    returned.has(work.toolCallId)
  );
}

/** A call's start, return and response, for the batch rule; null for an entry that is no call. */
function batchCallOf(
  entry: TimelineEntry,
  reading: BatchReading,
): {
  readonly startedAt: number | null;
  readonly returnedAt: number | null;
  readonly response?: string | undefined;
} | null {
  if (entry.kind === "operation") {
    const op = entry.operation;
    const response = op.responseId;
    // The call it waits on now: a session's open follow-up, else its founder.
    if (op.openedAt !== undefined && op.phase === "running") {
      return { startedAt: epoch(op.openedAt), returnedAt: null, response };
    }
    const startedAt = epoch(op.anchorAt);
    // Its call returned: a stand-up's builds run on, the Mate waits no more.
    if (op.returnedAt !== undefined) {
      return { startedAt, returnedAt: epoch(op.returnedAt), response };
    }
    // Its call never returned — still running, or cut off as its run ended.
    if (op.phase !== "running" && op.phase !== "interrupted") {
      return { startedAt, returnedAt: epoch(op.settledAt) ?? startedAt, response };
    }
    return { startedAt, returnedAt: null, response };
  }
  if (entry.kind !== "work" && entry.kind !== "generic-call") return null;
  const work = entry.entry;
  if (!isActivityWork(work) || work.toolLifecycleStatus === undefined) return null;
  if (startOfAReturnedCall(work, reading.returned)) return null;
  const response = work.responseId;
  if (work.toolLifecycleStatus === "inProgress") {
    return { startedAt: epoch(work.startedAt ?? work.createdAt), returnedAt: null, response };
  }
  // A completion seen on its own tells that a call returned, never when one
  // started: one no later activity stamped (`updatedAt`). Only the timing
  // rule reads it; a call that names its response goes by the response.
  const alone = work.updatedAt === undefined;
  return {
    startedAt: alone ? null : epoch(work.startedAt ?? work.createdAt),
    returnedAt: epoch(work.updatedAt ?? work.createdAt),
    response,
  };
}

/**
 * The calls by the batch rule (`liveBatch`): the newest batch's still open —
 * what the Mate waits on now — and those an older batch left marked open,
 * stale, each with when it went stale. Read over a whole run, so a call left
 * open before the person wrote into it goes stale too.
 */
function stretchBatch(
  stretch: Pick<Stretch, "entries">,
  reading: BatchReading,
): LiveBatch<BatchEntry> {
  return liveBatch(
    stretch.entries.flatMap((entry) => {
      const call = batchCallOf(entry, reading);
      return call === null ? [] : [{ item: entry as BatchEntry, ...call }];
    }),
    reading,
  );
}

/**
 * What the Mate's hands are on: waiting for an answer, the engine run's open
 * calls, the thought it is thinking, or its words on their way. A pre-engine
 * run reads its calls from the newest batch (`stretchBatch`). A thought with a
 * returned call after it is over: the Mate is between steps.
 */
function liveActivity(
  stretch: Stretch,
  writing: MessageEntry | null,
  tracked: TrackedCommands,
  batch: LiveBatch<BatchEntry>,
  engineCalls: ReadonlyArray<EngineLiveCall> | undefined,
): TurnHeaderActivity {
  const asked = pendingQuestion(stretch);
  if (asked !== null) return { kind: "waiting", on: "answer", key: `question:${asked.id}` };
  // An operation whose call returned runs on in the band; one whose session's
  // follow-up the Mate waits on (`openedAt`) stands in the slot, a line of
  // its own apart from the session's in the record (`liveCallItem`).
  const open = batch.open.filter(
    (entry) =>
      entry.kind !== "operation" ||
      entry.operation.returnedAt === undefined ||
      entry.operation.openedAt !== undefined,
  );
  /** The open calls, oldest first, as the slot shows them. */
  const callsOf = (entries: ReadonlyArray<BatchEntry>): LiveCall[] =>
    entries.flatMap((call): LiveCall[] => {
      if (call.kind === "operation") return [{ kind: "operation", operation: call.operation }];
      if (isQuestionToolCall(call.entry)) return [];
      return [{ kind: "step", step: stepOf(call.entry, tracked, true) }];
    });
  const approval = approvalPending(stretch);
  if (approval !== null) {
    // What it asks to run: the call it waits on, else what the request names.
    const calls = callsOf(open);
    const named = approval.entry.command ?? approval.entry.detail;
    const asking: ReadonlyArray<LiveCall> =
      calls.length > 0
        ? calls
        : named === undefined
          ? []
          : [{ kind: "step", step: stepOf(approval.entry, tracked, true) }];
    return asking.length > 0
      ? { kind: "waiting", on: "approval", asked: asking }
      : { kind: "waiting", on: "approval" };
  }
  const other = (): TurnHeaderActivity => {
    if (writing !== null && stretch.entries.includes(writing)) {
      return { kind: "writing", note: { key: `note:${writing.id}`, message: writing.message } };
    }
    let passed = false;
    for (let index = stretch.entries.length - 1; index >= 0; index -= 1) {
      const entry = stretch.entries[index]!;
      if (entry.kind === "message") {
        if (entry.message.role !== "reasoning" || passed) {
          return { kind: "thinking", key: null, messages: [] };
        }
        const messages: ChatMessage[] = [];
        let start: TimelineEntry = entry;
        for (let back = index; back >= 0; back -= 1) {
          const candidate = stretch.entries[back]!;
          if (candidate.kind !== "message" || candidate.message.role !== "reasoning") break;
          messages.unshift(candidate.message);
          start = candidate;
        }
        return { kind: "thinking", key: `thought:${start.id}`, messages };
      }
      passed = true;
    }
    return { kind: "thinking", key: null, messages: [] };
  };
  let calls: LiveCall[];
  if (engineCalls !== undefined) {
    calls = engineCalls.map((call): LiveCall => {
      const match = open.find((entry) =>
        entry.kind === "operation"
          ? entry.operation.callIds.includes(call.id)
          : entry.entry.toolCallId === call.id,
      );
      const title = call.title ?? call.words ?? humanizeToolName(call.toolName);
      if (match?.kind === "operation") {
        return {
          kind: "operation",
          operation: {
            ...match.operation,
            phase: "running",
            openedAt: call.startedAt,
            // A platform operation says itself ("Checking /status in the browser"); only the
            // agent's own words for the call say more. A provider's label for it is generic, and
            // one labels every call "Ran command", a browser check's included.
            ...(call.words === null ? {} : { liveCallTitle: call.words }),
          },
        };
      }
      const entry: WorkLogEntry = match?.entry ?? {
        id: `${call.id}#started`,
        createdAt: call.startedAt,
        startedAt: call.startedAt,
        turnId: null,
        label: title,
        tone: "tool",
        itemType: "mcp_tool_call",
        toolCallId: call.id,
        toolName: call.toolName,
        toolLifecycleStatus: "inProgress",
        callInput: { description: title },
      };
      // Its agent's title for it, where Mate has no words of its own for the call (`stepOf`).
      return { kind: "step", step: stepOf(entry, tracked, true, call.title) };
    });
  } else {
    const latest = open.at(-1);
    if (latest !== undefined && latest.kind !== "operation" && isQuestionToolCall(latest.entry)) {
      return { kind: "waiting", on: "answer" };
    }
    calls = callsOf(open);
  }
  if (calls.length === 0) return other();
  const newest = calls.at(-1)!;
  const others = calls.slice(0, -1);
  const rest = others.length > 0 ? { others } : {};
  return newest.kind === "step"
    ? { kind: "step", step: newest.step, ...rest }
    : { kind: "operation", operation: newest.operation, ...rest };
}

/**
 * What stopped the turn and stands outside the log: a runtime error, a denied
 * tool, a setup script or a revert that failed. A background task that failed
 * (a type check, a test run) is a step on the way — it stays in the log.
 */
function isErrorEntry(entry: TimelineEntry): boolean {
  return (
    entry.kind === "work" &&
    entry.entry.tone === "error" &&
    entry.entry.questionAnswer === undefined &&
    !isTaskActivityKind(entry.entry.sourceActivityKind)
  );
}

function changeRefusalRow(
  entry: TimelineEntry,
  mate: Pick<ZeropsMateIdentity, "name" | "projectId"> | undefined,
  drafts: {
    readonly takenAt: number;
    /** The turns in which HQ took a Draft: a refusal in one of them is settled for good. */
    readonly takenTurns: ReadonlySet<string>;
    /** When one of the Mate's changes last merged or was dropped: room under HQ's open limit. */
    readonly endedAt: number;
    /** The Mate's changes that merged or were dropped, by number: its application's, one set. */
    readonly ended: ReadonlySet<number>;
  },
  /** The application the Mate is in: what a refusal on a push, which names none, was about. */
  appId: string | undefined,
): MessagesTimelineRowBody | null {
  const refusal: ChangeRefusal | null | undefined =
    entry.kind === "operation"
      ? entry.operation.changeRefused
      : entry.kind === "work" && entry.entry.sourceActivityKind === CHANGE_REFUSED_KIND
        ? { error: entry.entry.label }
        : undefined;
  if (refusal == null) return null;
  const { title, cause, press } = changeRefusalNotice(refusal, mate?.name);
  const returnedAt = entry.kind === "operation" ? entry.operation.returnedAt : undefined;
  const work = refusal.work;
  // A refusal on a push names no application: it was the Mate's.
  const workApp = work?.appId ?? appId;
  // The open limit holds until one of the Mate's changes merges or is dropped: then there is room.
  if (press === null && drafts.endedAt > Date.parse(returnedAt ?? entry.createdAt)) return null;
  const turnId =
    entry.kind === "operation"
      ? entry.operation.turnId
      : entry.kind === "work"
        ? entry.entry.turnId
        : undefined;
  if (
    press !== null &&
    (drafts.takenAt > Date.parse(returnedAt ?? entry.createdAt) ||
      (turnId != null && drafts.takenTurns.has(turnId)) ||
      (work !== undefined && drafts.ended.has(work.number)))
  )
    return null;
  const projectId = mate?.projectId;
  return {
    kind: "event",
    id: `refused:${entry.id}`,
    createdAt: entry.createdAt,
    event: {
      type: "failed",
      words: title,
      changeRefusal: {
        cause,
        error: refusal.error,
        fix:
          press === null
            ? null
            : {
                press,
                mate: projectId === undefined ? undefined : { projectId, groupId: undefined },
                problem: {
                  what: cause,
                  at: entry.createdAt,
                  ask: "Find out why, fix it, and try again.",
                  // The Draft it was refused on: the fix's turn names it from its first second.
                  ...(workApp === undefined || work === undefined
                    ? {}
                    : { about: { kind: "change", appId: workApp, number: work.number } }),
                },
              },
      },
    },
  };
}

function isTaskActivityKind(kind: string | undefined): boolean {
  return kind !== undefined && kind.startsWith("task.");
}

const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * Text cut at its blank lines, except those inside a code block: a block's
 * blank line is its own, whether the block has closed or is still streaming.
 */
function blocksOutsideCode(text: string): string[] {
  const blocks: string[] = [];
  let block = "";
  let openFence: string | null = null;
  const parts = text.split(/(\n\s*\n)/);
  for (let index = 0; index < parts.length; index += 2) {
    const part = parts[index]!;
    block = block.length === 0 ? part : `${block}${parts[index - 1]!}${part}`;
    for (const line of part.split("\n")) {
      const fence = FENCE_LINE.exec(line);
      if (fence === null) continue;
      const marker = fence[1]!;
      if (openFence === null) {
        openFence = marker;
      } else if (
        marker[0] === openFence[0] &&
        marker.length >= openFence.length &&
        fence[2]!.trim() === ""
      ) {
        openFence = null;
      }
    }
    if (openFence === null) {
      blocks.push(block);
      block = "";
    }
  }
  if (block.length > 0) blocks.push(block);
  return blocks;
}

/**
 * A thought's paragraphs, in order; a paragraph that is only a bold title
 * joins the one under it, so a title never stands as a paragraph of its own.
 * Paragraphs only ever append as a thought streams, so their places are
 * stable keys.
 */
export function thoughtParagraphs(text: string): string[] {
  const paragraphs: string[] = [];
  let title: string | null = null;
  for (const block of blocksOutsideCode(text)) {
    const paragraph = block.trim();
    if (paragraph.length === 0) continue;
    if (/^\*\*[^*\n]+\*\*$/.test(paragraph)) {
      title = title === null ? paragraph : `${title}\n\n${paragraph}`;
      continue;
    }
    paragraphs.push(title === null ? paragraph : `${title}\n\n${paragraph}`);
    title = null;
  }
  if (title !== null) paragraphs.push(title);
  return paragraphs;
}

/**
 * A stretch's part of its run's record, each thing at the moment it happened
 * — the question the Mate asked, and the person's answer under it, among
 * them — and the rows it hands elsewhere: a plan to approve and a usage
 * limit's pause stand in the card after the record.
 *
 * Live, the thought the Mate is thinking and the call it is making are not in
 * it: they are the now line's, beside its face at the card's foot, and join
 * the record once they end, so nothing is ever drawn twice — a browser check
 * too, a row of takes once it is taken. A service's trouble is the working
 * row's status bar while the stretch runs, and the record's once it is over.
 */
function stretchRecord(input: {
  stretch: Stretch;
  answer: MessageEntry | null;
  /** The entries that say a usage limit in the provider's own words: its pause tells them. */
  limitTold: ReadonlySet<object>;
  /** The card's earlier runs' answers: drawn under it, never lines of its chat. */
  earlierAnswers: ReadonlyArray<MessageEntry>;
  writing: MessageEntry | null;
  brokeOffEntryId: string | null;
  pauseRow: MessagesTimelineRow | null;
  tracked: TrackedCommands;
  /** When the run ended; null while it runs. What reported after it is the next run's to tell. */
  until: string | null;
  /** The thread's calls as the batch rule reads them (`batchReadingOf`). */
  reading: BatchReading;
  /** The whole run's calls by the batch rule. */
  batch: LiveBatch<BatchEntry>;
}): { items: RecordItem[]; rows: MessagesTimelineRow[] } {
  const { stretch } = input;
  const placed: Array<{ readonly order: number; readonly item: RecordItem }> = [];
  const rows: MessagesTimelineRow[] = [];
  let order = 0;
  const push = (item: RecordItem) => {
    placed.push({ order: order++, item });
  };
  /**
   * A browser check is a step: the now line's while it is taken, its row of
   * the chat once it is (K10), and a check that follows it with nothing
   * between shares the row: a page checked on a desktop and then on a phone
   * is one row of takes. A check after other work starts a row of its own,
   * so a row above the newest never grows.
   */
  const joinCheck = (check: ZeropsOperation, at: string) => {
    const last = placed.at(-1);
    if (last !== undefined && last.item.kind === "strip") {
      placed[placed.length - 1] = {
        order: last.order,
        item: {
          ...last.item,
          strip: checksStrip([...last.item.strip.checks, check], stretch.live),
        },
      };
      return;
    }
    push({
      kind: "strip",
      key: `operation:${check.key}`,
      at,
      strip: checksStrip([check], stretch.live),
    });
  };

  // While the run goes on its services in trouble are what runs alongside,
  // the whole run's: a message sent into it must not move them into the
  // record's middle.
  const runLive = input.until === null;
  // The questions this record drew as cards, by their request: their answers are the cards' to say.
  const askedHere = new Set<string>();
  const incidentsByKey = new Map(
    (runLive ? [] : stretchIncidents(stretch)).map((incident) => [incident.key, incident] as const),
  );

  /**
   * Where a line stands: when it joined the record — a call when it returned,
   * an operation when it settled — so a line landing never pushes the lines
   * before it down (a call is first seen when it starts, and the Mate's words
   * before it can carry a later time). One still running when the person
   * wrote into the run joined at the end of its part.
   */
  const joinedAt = (ended: string | null, seen: string): string => {
    const partEnded = stretch.live ? null : stretch.endedAt;
    if (ended === null) return partEnded ?? seen;
    return partEnded !== null && Date.parse(partEnded) < Date.parse(ended) ? partEnded : ended;
  };

  // A start its completion never merged with is that completion's line.
  const returnedIds = input.reading.returned;
  // Calls an older batch left marked open, and when each went stale.
  const staleSince = new Map<WorkLogEntry, string>(
    input.batch.stale.flatMap(({ item, since }) =>
      item.kind === "operation" ? [] : [[item.entry, new Date(since).toISOString()] as const],
    ),
  );
  const staleOperationSince = new Map<string, string>(
    input.batch.stale.flatMap(({ item, since }) =>
      item.kind === "operation"
        ? [[item.operation.key, new Date(since).toISOString()] as const]
        : [],
    ),
  );
  const openCalls = new Set(
    input.batch.open.flatMap((item) => (item.kind === "operation" ? [] : [item.entry])),
  );
  let activity: WorkLogEntry[] = [];
  let reasoning: ChatMessage[] = [];
  let reasoningStart: TimelineEntry | null = null;
  // Thinking starts where what came before it ended: the Mate often says its
  // thought only as it acts on it.
  let lastEndAt = stretch.startedAt;
  let thinkingFrom = stretch.startedAt;
  const flushActivity = () => {
    if (activity.length === 0) return;
    // The current batch stands in the live slot even if the person wrote into the run.
    const entries = omitSupersededLifecycleMarkers(
      // A call that never returned stays: live, the now line's or stale; settled, "No result".
      activity.filter(
        (entry) =>
          workEntryIsVisibleInGroup(entry, true) && !startOfAReturnedCall(entry, returnedIds),
      ),
      (entry) => entry,
    );
    activity = [];
    for (const step of foldSteps(entries, input.tracked, runLive)) {
      // The call it is making stands beside its face until it returns. A
      // command it left running in the background returned: its line is
      // here, running, from the moment it started.
      // One an older batch left marked open never returns (`stretchBatch`):
      // it joins where it went stale, with no time, and settles as "No result".
      const last = step.entries.at(-1)!;
      const staleAt = staleSince.get(last);
      if (runLive && last.toolLifecycleStatus === "inProgress") {
        if (staleAt !== undefined) {
          // Over, in the past tense: an in-progress call never folds into a
          // step (`foldSteps`), so the step is this call alone.
          const over = stepOf(last, input.tracked, false);
          push({
            kind: "step",
            key: `step:${step.key}`,
            at: staleAt,
            step: { ...over, key: step.key, state: "done", endedAt: null, noResult: "stale" },
          });
          continue;
        }
        if (stretch.live || openCalls.has(last)) continue;
      }
      const call = step.entries[0]!;
      const at =
        staleAt ??
        joinedAt(
          call.toolLifecycleStatus === "inProgress" ? null : (call.updatedAt ?? call.createdAt),
          call.createdAt,
        );
      const parts =
        runLive && step.entries.length > 1
          ? step.entries.map((entry) => {
              const part = stepOf(entry, input.tracked, false);
              return { kind: "step" as const, key: `step:${part.key}`, at, step: part };
            })
          : undefined;
      push({
        kind: "step",
        key: `step:${step.key}`,
        at,
        step,
        ...(parts === undefined ? {} : { parts }),
      });
    }
  };
  /**
   * A stretch of thinking ends where what came next began; one still going is
   * the Mate's face's to show.
   */
  const flushReasoning = (endedAt: string | null) => {
    if (reasoningStart === null) return;
    const start = reasoningStart;
    const messages = reasoning;
    reasoning = [];
    reasoningStart = null;
    if (endedAt === null && stretch.live) return;
    const measured =
      endedAt === null ? null : Math.max(0, Date.parse(endedAt) - Date.parse(thinkingFrom));
    const durationMs = measured !== null && Number.isFinite(measured) ? measured : null;
    push({
      kind: "thought",
      key: `thought:${start.id}`,
      at: start.createdAt,
      messages,
      durationMs,
    });
  };
  const flush = (at: string | null) => {
    flushReasoning(at);
    flushActivity();
  };

  let previous: TimelineEntry | null = null;
  for (const entry of stretch.entries) {
    if (
      previous !== null &&
      !(previous.kind === "message" && previous.message.role === "reasoning")
    ) {
      const end = timelineEntryEnd(previous);
      if (Date.parse(end) > Date.parse(lastEndAt)) lastEndAt = end;
    }
    previous = entry;
    // Words not placed yet split nothing: a block of thinking drawn around
    // them would have the note land between its halves once it is known. The
    // thinking before them ended where they began, though: it stays in the
    // chat while they are on their way.
    if (
      entry === input.answer ||
      entry === input.writing ||
      (entry.kind === "message" && input.earlierAnswers.includes(entry))
    ) {
      flushReasoning(entry.createdAt);
      continue;
    }
    // The Mate's question tool: the question it asked and the person's answer
    // are lines of the chat, from its request to the person (below), so the
    // call itself is never a line of its own.
    if ((entry.kind === "work" || entry.kind === "generic-call") && isQuestionToolCall(entry.entry))
      continue;
    if (entry.kind === "message") {
      if (entry.message.role === "reasoning") {
        flushActivity();
        if (reasoningStart === null) {
          reasoningStart = entry;
          thinkingFrom =
            Date.parse(lastEndAt) < Date.parse(entry.createdAt) ? lastEndAt : entry.createdAt;
        }
        reasoning.push(entry.message);
        continue;
      }
      flush(entry.createdAt);
      // A provider's own words of its usage limit are its pause's to tell, in the person's time:
      // never a line of the work as well.
      if (!saysNothing(entry.message) && !input.limitTold.has(entry)) {
        push({
          kind: "note",
          key: `note:${entry.id}`,
          at: entry.createdAt,
          message: entry.message,
        });
      }
      continue;
    }
    if ((entry.kind === "work" || entry.kind === "generic-call") && isActivityWork(entry.entry)) {
      flushReasoning(entry.createdAt);
      activity.push(entry.entry);
      continue;
    }
    // A command's own task is the command's step: no line of its own.
    if (entry.kind === "work" && input.tracked.trackers.has(entry.entry.id)) continue;
    flush(entry.createdAt);
    switch (entry.kind) {
      case "operation": {
        const op = entry.operation;
        // The refusal row owns this answer. Its diagnostics go in the fix draft.
        if (op.changeRefused != null) break;
        const staleAt = staleOperationSince.get(op.key);
        if (op.kind === "browser") {
          // One an older batch left marked open joins where it went stale,
          // and stays there once the run is over.
          if (staleAt !== undefined) {
            joinCheck(op, staleAt);
            break;
          }
          // Taken now, it is the now line's; it joins where it ended.
          if (
            op.phase === "running" &&
            (stretch.live ||
              (runLive && op.returnedAt === undefined && input.batch.open.includes(entry)))
          )
            break;
          joinCheck(
            op,
            joinedAt(
              op.phase === "running" ? null : (op.settledAt ?? entry.createdAt),
              op.anchorAt,
            ),
          );
          break;
        }
        const incident = incidentsByKey.get(`incident:${op.key}`);
        if (incident !== undefined) {
          push({ kind: "incident", key: incident.key, at: incident.appearedAt, incident });
        }
        // What the Mate waits on stands in the live slot until its call
        // returns; one that runs on after (a stand-up's builds) is the band's,
        // and its line joins the record where its call returned.
        // Its call never returned: one an older batch left marked open joins
        // where it went stale, and stays there once the run is over.
        const unreturned =
          op.returnedAt === undefined && (op.phase === "running" || op.phase === "interrupted");
        if (unreturned && staleAt !== undefined) {
          push({
            kind: "operation",
            key: `operation:${op.key}`,
            at: staleAt,
            operation: op,
            noResult: runLive ? "stale" : "closed",
          });
          break;
        }
        if (
          runLive &&
          op.phase === "running" &&
          op.returnedAt === undefined &&
          (stretch.live || input.batch.open.includes(entry))
        ) {
          break;
        }
        // The run is over without it: no result.
        const closed = !runLive && unreturned;
        push({
          kind: "operation",
          key: `operation:${op.key}`,
          at: joinedAt(
            op.returnedAt ?? (op.phase === "running" ? null : (op.settledAt ?? entry.createdAt)),
            entry.createdAt,
          ),
          operation: op,
          ...(closed ? { noResult: "closed" as const } : {}),
        });
        break;
      }
      case "work": {
        const work = entry.entry;
        // What the Mate asked stands in its card, asked and answered, in its
        // own words; while it waits, the composer asks the person too.
        if (work.inputQuestions !== undefined && work.inputAnswers === undefined) {
          const questions = work.inputQuestions
            .map((question) => (question.question || question.header).trim())
            .filter((question) => question.length > 0);
          if (questions.length > 0) {
            const records = stretch.entries.map((candidate) =>
              candidate.kind !== "work"
                ? {}
                : {
                    requestId: candidate.entry.inputRequestId,
                    question: candidate.entry.inputQuestions?.[0]?.question,
                    answer:
                      candidate.entry.inputAnswers === undefined
                        ? undefined
                        : candidate.entry.inputAnswers
                            .map((given) => recommendedOption(given.answer).words)
                            .join(" · "),
                  },
            );
            const standing = askedQuestionStanding(
              records,
              stretch.entries.indexOf(entry),
              runLive,
            );
            if (work.inputRequestId !== undefined) askedHere.add(work.inputRequestId);
            push({
              kind: "question",
              key: `question:${entry.id}`,
              at: entry.createdAt,
              questions,
              askId: work.inputRequestId ?? entry.id,
              standing,
            });
          }
          break;
        }
        if (work.interruption !== undefined || work.sourceActivityKind === CHANGE_REFUSED_KIND) {
          break;
        } else if (work.crewSeam !== undefined) {
          // A session starting afresh is the engine's housekeeping: nothing to read.
          if (drawsNothing({ kind: "crew-seam", seam: work.crewSeam.seam })) break;
          push({
            kind: "crew-seam",
            key: `crew-seam:${entry.id}`,
            at: entry.createdAt,
            seam: work.crewSeam,
            words: work.label,
          });
        } else if (work.sourceActivityKind === "context-compaction") {
          // The engine condensing its context is its housekeeping: nothing to read.
          if (drawsNothing({ kind: "compacted" })) break;
          push({
            kind: "event",
            key: `event:${entry.id}`,
            at: entry.createdAt,
            event: { type: "compaction", label: work.label },
          });
        } else if (work.sourceActivityKind === "runtime.warning") {
          push({ kind: "warning", key: `warning:${entry.id}`, at: entry.createdAt, entry: work });
        } else if (isErrorEntry(entry)) {
          // Pauses and the run's terminal failure already stand outside the log.
          if (!isUsageLimitError(entry) && entry.id !== input.brokeOffEntryId) {
            push({ kind: "error", key: `error:${entry.id}`, at: entry.createdAt, entry: work });
          }
        } else if (work.inputAnswers !== undefined) {
          // A question's card says its answer once told; an answer to none drawn here stands as
          // the person's words.
          if (work.inputRequestId !== undefined && askedHere.has(work.inputRequestId)) break;
          push({
            kind: "person",
            key: `person:${entry.id}`,
            at: entry.createdAt,
            words: work.inputAnswers
              .map((given) => recommendedOption(given.answer).words)
              .join(" · "),
          });
        } else if (work.agentSpawn !== undefined) {
          push({ kind: "helpers", key: `helpers:${entry.id}`, at: entry.createdAt, entry: work });
        } else if (isTaskActivityKind(work.sourceActivityKind)) {
          // A task reporting back is a line where its result reached the run.
          // Its start is the call that launched it, and its progress the bars'.
          // A helper's row stands where it was spawned and takes each report
          // as it comes: its line is where it finished, and one that finished
          // after the run is what woke the next, never a line of this record.
          const finishedAt = work.updatedAt ?? entry.createdAt;
          // A task that names no call and ended while a command still runs
          // may be that command's own: it waits for the command to return,
          // so it never stands a moment as a line and then turns into a step.
          const commandStillRuns =
            runLive &&
            work.taskToolUseId === undefined &&
            stretch.entries.some(
              (candidate) =>
                candidate.kind === "work" &&
                candidate.entry.command !== undefined &&
                candidate.entry.toolLifecycleStatus === "inProgress" &&
                Date.parse(candidate.entry.startedAt ?? candidate.entry.createdAt) <=
                  Date.parse(finishedAt),
            );
          if (
            work.sourceActivityKind === "task.completed" &&
            !commandStillRuns &&
            (input.until === null || Date.parse(finishedAt) <= Date.parse(input.until))
          ) {
            push({ kind: "task", key: `task:${entry.id}`, at: finishedAt, entry: work });
          }
        } else {
          push({ kind: "call", key: `call:${entry.id}`, at: entry.createdAt, entry: work });
        }
        break;
      }
      case "change-notice":
        if (!drawsNotice(entry.event)) break;
        push({
          kind: "event",
          key: `event:${entry.id}`,
          at: entry.createdAt,
          event: { type: "change-notice", event: entry.event },
        });
        break;
      case "release-ended": {
        // Where production stands is never folded into a turn's work: its line stands after the
        // turn, as one no turn owns does.
        const line = {
          kind: "event",
          id: `event:${entry.id}`,
          createdAt: entry.createdAt,
          event: { type: "release", event: entry.event },
        } as const;
        rows.push(line);
        break;
      }
      case "proposed-plan":
        rows.push({
          kind: "proposed-plan",
          id: entry.id,
          createdAt: entry.createdAt,
          proposedPlan: entry.proposedPlan,
        });
        break;
      case "turn-plan":
        push({ kind: "plan", key: `plan:${entry.id}`, at: entry.createdAt, plan: entry.turnPlan });
        break;
      case "generic-call":
        push({ kind: "call", key: `call:${entry.id}`, at: entry.createdAt, entry: entry.entry });
        break;
    }
  }
  // A run's last thinking ended with the run; a live one's is still going.
  flush(stretch.live ? null : stretch.endedAt);
  if (input.pauseRow) rows.push(input.pauseRow);

  const items = placed
    .toSorted(
      (left, right) =>
        Date.parse(left.item.at) - Date.parse(right.item.at) || left.order - right.order,
    )
    .map(({ item }) => item);
  return { items, rows };
}

/** The effort of a turn no record names yet. */
const NO_EFFORT: OutcomeActivity[] = [];

/**
 * A run of background work, by task: a watch that reported three times and
 * then finished is one task, and it failed if its last word was a failure.
 */
/** The gathered helper whose finish woke a run, as its line says it. */
function helperFinishedSummary(finish: HelperFinish): {
  tasks: number;
  failed: number;
  lost?: number;
  helpers: true;
  title: string;
} {
  return {
    tasks: 1,
    failed: finish.failed ? 1 : 0,
    ...(finish.lost ? { lost: 1 } : {}),
    helpers: true,
    title: finish.title,
  };
}

function backgroundRunSummary(run: ReadonlyArray<WorkLogEntry>): {
  tasks: number;
  failed: number;
  helpers: boolean;
  title: string | null;
} {
  const lastByTask = new Map<string, WorkLogEntry>();
  for (const entry of run) lastByTask.set(entry.taskId ?? entry.id, entry);
  const last = run.at(-1);
  return {
    tasks: lastByTask.size,
    failed: [...lastByTask.values()].filter(workEntryDisplayIndicatesToolFailure).length,
    // A helper's task names the helper's role; a shell or a watch loop has none.
    helpers: run.length > 0 && run.every((entry) => entry.agentRole !== undefined),
    title: last === undefined ? null : normalizeCompactToolLabel(last.toolTitle ?? last.label),
  };
}

function localDayKey(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** Where a crewmate's conversation went on in a new session (engine `session-rotated`). */
function isRestartRow(row: MessagesTimelineRow): boolean {
  return row.kind === "crew-seam" && row.seam.seam === "stint";
}

/** A line across the conversation that says when, or that it started afresh, and nothing else. */
function isBareLine(row: MessagesTimelineRow): boolean {
  return row.kind === "seam" || isRestartRow(row);
}

/**
 * The day's and the pause's lines that date nothing: one left last (or with only the end's notices
 * after it) because the entry it was drawn for drew no row, and one right before another such
 * line. A line of time stands only before a row it dates.
 */
export function idleSeamDrops(rows: ReadonlyArray<MessagesTimelineRow>): ReadonlyArray<number> {
  const idle = (row: MessagesTimelineRow | undefined) =>
    row?.kind === "seam" && (row.seam === "day" || row.seam === "gap");
  const drops: number[] = [];
  for (const [index, row] of rows.entries()) {
    if (!idle(row)) continue;
    const next = rows[index + 1];
    if (next === undefined || next.kind === "notice" || idle(next)) drops.push(index);
  }
  return drops;
}

/**
 * The rows a stack of bare lines drops: lines nothing stands between say what the last of each
 * kind says. A crewmate's earlier conversations come in as restarts with nothing drawn between
 * them, and they stood as a ladder of the same line — "Nov 6", "It started afresh" three times, a
 * time, "It started afresh" again. Of a stack its last restart stays, and of its dates the last
 * day, else the last time; where the import cut and where the person left off stay as they are.
 */
function bareLineDrops(rows: ReadonlyArray<MessagesTimelineRow>): ReadonlySet<number> {
  const drops = new Set<number>();
  let start = 0;
  while (start < rows.length) {
    if (!isBareLine(rows[start]!)) {
      start += 1;
      continue;
    }
    let end = start;
    while (end < rows.length && isBareLine(rows[end]!)) end += 1;
    const stack = Array.from({ length: end - start }, (_, offset) => start + offset);
    const restarts = stack.filter((index) => isRestartRow(rows[index]!));
    for (const index of restarts.slice(0, -1)) drops.add(index);
    const seamOf = (index: number) => {
      const row = rows[index]!;
      return row.kind === "seam" ? row.seam : null;
    };
    const dates = stack.filter((index) => seamOf(index) === "day" || seamOf(index) === "gap");
    const kept = dates.findLast((index) => seamOf(index) === "day") ?? dates.at(-1);
    for (const index of dates) if (index !== kept) drops.add(index);
    start = end;
  }
  return drops;
}

/** A crew seam's line, placed where the engine drew it. */
function crewSeamRow(
  id: string,
  work: WorkLogEntry,
  seam: CrewSeam,
): Extract<MessagesTimelineRow, { kind: "crew-seam" }> {
  return { kind: "crew-seam", id, createdAt: work.createdAt, seam, words: work.label };
}

interface Remembered<T> {
  readonly reads: ReadonlyArray<unknown>;
  readonly value: T;
  used: number;
}

/**
 * What one conversation's derive keeps for the next: each run's batch and
 * each stretch's record, with everything it read to draw them. A streamed
 * update changes the live run's reads alone, so only the live run is read
 * again; every settled run keeps its lines, the same objects as before.
 */
export interface MessagesTimelineRowsCache {
  generation: number;
  readonly batches: Map<string, Remembered<LiveBatch<BatchEntry>>>;
  readonly records: Map<string, Remembered<{ items: RecordItem[]; rows: MessagesTimelineRow[] }>>;
}

export function createMessagesTimelineRowsCache(): MessagesTimelineRowsCache {
  return { generation: 0, batches: new Map(), records: new Map() };
}

function sameReads(left: ReadonlyArray<unknown>, right: ReadonlyArray<unknown>): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (!Object.is(left[index], right[index])) return false;
  }
  return true;
}

/** `compute()`, or what it gave last time for the same `key` from the same `reads`. */
function remembered<T>(
  store: Map<string, Remembered<T>> | undefined,
  generation: number,
  key: string,
  readsOf: () => ReadonlyArray<unknown>,
  compute: () => T,
  equalReads = sameReads,
): T {
  if (store === undefined) return compute();
  const reads = readsOf();
  const known = store.get(key);
  if (known !== undefined && equalReads(known.reads, reads)) {
    known.used = generation;
    return known.value;
  }
  const value = compute();
  store.set(key, { reads, value, used: generation });
  return value;
}

/** What the last derive did not draw is not kept: the cache holds one conversation. */
function forgetUnused(cache: MessagesTimelineRowsCache): void {
  for (const store of [cache.batches, cache.records] as const) {
    for (const [key, known] of store) if (known.used !== cache.generation) store.delete(key);
  }
}

/** Whether a call returned elsewhere in the thread: `startOfAReturnedCall`'s read of `returned`. */
function returnedRead(entry: TimelineEntry, reading: BatchReading): boolean {
  return (
    (entry.kind === "work" || entry.kind === "generic-call") &&
    entry.entry.toolCallId !== undefined &&
    reading.returned.has(entry.entry.toolCallId)
  );
}

/** Everything `stretchBatch` reads of a run: its entries, and the thread's word on their calls. */
function batchReads(
  entries: ReadonlyArray<TimelineEntry>,
  reading: BatchReading,
): ReadonlyArray<unknown> {
  const reads: unknown[] = [reading.byTiming, entries.length];
  for (const entry of entries) reads.push(entry, returnedRead(entry, reading));
  return reads;
}

/**
 * Everything `stretchRecord` reads, its pause row aside: the stretch's own
 * entries and clock, the run's, and what the thread says of each of its calls
 * — the commands tracking them, the tasks' and the saved outputs' words, the
 * calls returned elsewhere, the batch. A read added to `stretchRecord` is
 * added here, or a settled run keeps a stale line.
 */
function recordReads(input: {
  stretch: Stretch;
  answer: MessageEntry | null;
  limitTold: ReadonlySet<object>;
  earlierAnswers: ReadonlyArray<MessageEntry>;
  writing: MessageEntry | null;
  brokeOffEntryId: string | null;
  tracked: TrackedCommands;
  until: string | null;
  reading: BatchReading;
  batch: LiveBatch<BatchEntry>;
}): ReadonlyArray<unknown> {
  const { stretch, tracked } = input;
  const reads: unknown[] = [
    stretch.live,
    stretch.startedAt,
    stretch.endedAt,
    input.answer,
    ...input.limitTold,
    ...input.earlierAnswers,
    input.writing,
    input.brokeOffEntryId,
    input.until,
    input.batch,
    tracked.liveJobs ?? null,
    stretch.entries.length,
  ];
  for (const entry of stretch.entries) {
    reads.push(entry);
    if (entry.kind !== "work" && entry.kind !== "generic-call") continue;
    reads.push(returnedRead(entry, input.reading), ...trackedReadsOf(entry.entry, tracked));
  }
  return reads;
}

/**
 * A quiet stretch of the conversation this long draws a time line: minutes
 * apart are one conversation, and a line between them split it in pieces.
 */
const IDLE_SEAM_MS = 60 * 60 * 1000;

/** Finish the structural card once, before browser occupancy, folds and motion. */
export function assembleRecordCard(input: {
  items: ReadonlyArray<RecordItem>;
  now: TurnHeaderActivity | null;
  answering: boolean;
  outcome: OutcomeModel | null;
  paging?: EngineCardPaging | null;
  compacting?: boolean;
  liveLines?: ReadonlyMap<string, boolean>;
}) {
  const paging = input.paging ?? null;
  const chatItems = selectChatItems(heldLines(input.items, paging), input.liveLines);
  return {
    chatItems,
    paging,
    hasWork: (paging?.hasWork ?? false) || chatItems.length > 0,
    joined: joinedOf(input.items),
    outcome: withPagedEffort(input.outcome, paging),
    slot: {
      ...slotModelOf({
        now: input.now,
        answering: input.answering,
        compacting: input.compacting ?? false,
        items: input.items,
        ...(input.liveLines === undefined ? {} : { liveLines: input.liveLines }),
      }),
      // Dwell admits finished lines too; a wordless thought must never occupy it.
      record: input.items.filter((item) => chatItemHasLine(item, input.liveLines)),
    },
  };
}

/**
 * The one live usage-limit pause: the newest notice not picked up again, unless a card waiting on
 * the limit stands after it (a later run that worked holds the live pause itself).
 */
export function livePauseId(listRows: ReadonlyArray<MessagesTimelineRow>): string | null {
  const rows = withParts(listRows);
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index]!;
    if (row.kind === "record" && row.status?.paused !== undefined) return null;
    if (row.kind === "pause") return row.resumedAt === null ? row.id : null;
  }
  return null;
}

/**
 * The live usage-limit pause that fills the conversation as its stage: the server's own pause,
 * while the limit holds, with nothing after it. Otherwise the pause is a notice card where the run
 * ended, and what follows it (a message held for the reset) sits right under it.
 */
export function livePauseStageId(
  rows: ReadonlyArray<MessagesTimelineRow>,
  limit: MateLimit,
  serverPause: { readonly resetsAt: string } | null,
): string | null {
  if (limit.kind !== "limited" || serverPause === null) return null;
  // A notice at the end (S6) is the person's to read, not something that followed the pause.
  const last = withParts(rows).findLast((row) => row.kind !== "notice");
  return last?.kind === "pause" && last.resumedAt === null ? last.id : null;
}

/**
 * Which turn each builder piece's card stands under, by the crew's cards that open the builder's
 * turns on it (their `taskId`): a piece the person's message opened (`own`) under the first turn
 * its card opened; a piece the builder was handed (`handed`) at its chapter's foot, under the last
 * turn from that card on, before the turn of a card about another piece. A piece whose card is not
 * in the conversation, or not loaded yet, stands nowhere. No clock places one: the crew's and the
 * turn's disagree.
 */
function piecePlacement<Piece extends { readonly id: string }>(
  turns: ReadonlyArray<ConversationTurn>,
  own: ReadonlyArray<Piece>,
  handed: ReadonlyArray<Piece>,
): ReadonlyMap<string, ReadonlyArray<Piece>> {
  const first = new Map<string, string>();
  const last = new Map<string, string>();
  let chapter: string | null = null;
  for (const turn of turns) {
    const opener = turn.span.opener?.message;
    if (opener !== undefined && crewCardOf(opener) !== null)
      chapter = opener.crewCard?.taskId ?? null;
    if (chapter === null) continue;
    if (!first.has(chapter)) first.set(chapter, turn.key);
    last.set(chapter, turn.key);
  }
  const placed = new Map<string, Piece[]>();
  const place = (piece: Piece, key: string | undefined) => {
    if (key !== undefined) placed.set(key, [...(placed.get(key) ?? []), piece]);
  };
  for (const piece of own) place(piece, first.get(piece.id));
  for (const piece of handed) place(piece, last.get(piece.id));
  return placed;
}

/**
 * The same failure one after another (`foldRepeatedFailures`): its first line stands, counting
 * them and when the last came; the rest go. Says which rows go.
 */
function foldFailureRows(rows: MessagesTimelineRow[]): ReadonlySet<number> {
  const drops = new Set<number>();
  const failures = rows.map((row) => {
    if (row.kind !== "event" || row.event.type !== "failed") return null;
    const { words, changeRefusal } = row.event;
    return changeRefusal === undefined ? words : `${words}: ${changeRefusal.error}`;
  });
  for (const run of foldRepeatedFailures(failures)) {
    const first = rows[run.index]!;
    const last = rows[run.last]!;
    if (first.kind !== "event" || first.event.type !== "failed") continue;
    rows[run.index] = {
      ...first,
      event: { ...first.event, times: run.times, lastAt: last.createdAt },
    };
    for (let index = run.index + 1; index <= run.last; index += 1) drops.add(index);
  }
  return drops;
}

/** A row another part made in the conversation, and the keys its maker gave it. */
interface AttachedRow {
  readonly row: MessagesTimelineRow;
  /** The item it was made at; `null` where its maker named none (an older Mate's). */
  readonly itemId: string | null;
  /** The Board task whose chapter it closes; `null` for none. */
  readonly taskId: string | null;
  /**
   * A crew run's: it runs or waits on the person, never above the loaded turns' line, so its Stop
   * stays in reach; `false`, it ended and stands only at its own chapter or item. A put names neither.
   */
  readonly live?: boolean;
  /**
   * A crew run's: when its work last changed (a piece it worked went into the Mate's code), by the
   * Mate's clock; `null` before it did. A put names none.
   */
  readonly changedAt?: string | null;
}

/** Words that hold a crew's card: a `crew-run` or `crew-ask` fence (`ChatMarkdown`). */
const CREW_FENCE = /^\s*```\s*crew-(?:run|ask)\b/mu;

/**
 * Which taken Board tasks a crew's card stands for in the conversation, decided from its rows so
 * it holds after the run ended: a task whose chapter holds the Mate's words with a crew fence
 * (those rows: `cards`), or whose crew run stands as its own row here. That card is the task's
 * one card, titled by it; its chapter's heading and its Board card draw nothing.
 */
function crewCardTasks(
  rows: ReadonlyArray<MessagesTimelineRow>,
  chapters: ReadonlyMap<number, ChapterTask>,
): { readonly tasks: ReadonlySet<string>; readonly cards: ReadonlySet<number> } {
  const tasks = new Set<string>();
  const cards = new Set<number>();
  for (const [index, chapter] of chapters) {
    const row = rows[index];
    if (row?.kind !== "message" || !CREW_FENCE.test(row.message.text)) continue;
    tasks.add(chapter.taskId);
    cards.add(index);
  }
  for (const row of rows)
    if (row.kind === "crew-run" && row.run.taskId !== null) tasks.add(row.run.taskId);
  return { tasks, cards };
}

/**
 * The row that draws the item by that id: its own row, or the card that holds it among its run's
 * record (a note the Mate wrote mid-run, a message sent into the run).
 */
export function holdsItem(row: MessagesTimelineRow, itemId: string): boolean {
  if (row.id === itemId || (row.kind === "message" && row.message.id === itemId)) return true;
  return (
    row.kind === "record" &&
    row.items.some((item) => "message" in item && item.message?.id === itemId)
  );
}

/**
 * The rows other parts made in the conversation, each where its keys say: at the foot of its task's
 * chapter (before the next task's heading, and the date over it), whatever else the chapter holds;
 * else after the item it was made at, or after the card holding the item's run when the page holds
 * the card but not that item yet, before the first thing that opened after that; one that names
 * neither at the conversation's end, in the order given, except a run that ended: with neither held
 * here it is not drawn. One whose item is in the turns not loaded yet stands there, not here, and
 * so does one that names neither while turns are not loaded, as it may have been made among them (a
 * board ask's put, whose ask is in them), unless it is live: a live one stands no higher than the
 * loaded turns' line (`seam:earlier`), right under it when its item is above. Never inside another
 * card: a card's rows (`cardRanges`) move down under it. No clock places one where it began: HQ's,
 * the crew's, the Mate's and the browser's disagree. Its work changed since (`changedAt`), it
 * follows that change down as a Draft's card follows the turn that changed it: after the newest
 * item the Mate drew before the change, within its chapter, before the first thing that opened
 * after that, so what is said later stacks under it. The Mate's own clock dates both that change
 * and its items.
 */
function placeAttached(
  rows: MessagesTimelineRow[],
  cardRanges: Array<readonly [start: number, end: number]>,
  attached: ReadonlyArray<AttachedRow>,
  allLoaded: boolean,
  cardOfItem: (itemId: string) => string | null,
): void {
  for (const { row, itemId, taskId, live, changedAt } of attached) {
    const head =
      taskId === null ? -1 : rows.findLastIndex((other) => headedTask(other)?.taskId === taskId);
    const own =
      head >= 0 || itemId === null ? -1 : rows.findIndex((other) => holdsItem(other, itemId));
    // Its item in a stretch of a card the page holds but not that item yet: that card's last row.
    const card = own < 0 && itemId !== null ? cardOfItem(itemId) : null;
    const began =
      head >= 0 || own >= 0 || card === null
        ? own
        : rows.findLastIndex((other) => other.kind === "record" && other.turnId === card);
    const foot =
      head < 0 ? -1 : rows.findIndex((other, index) => index > head && headedTask(other) !== null);
    // The newest of its chapter's items the Mate drew before its work last changed: never above
    // where it began.
    const changed =
      changedAt == null
        ? -1
        : rows.findLastIndex(
            (other, index) =>
              index > head &&
              (foot < 0 || index < foot) &&
              (other.kind === "message" || other.kind === "record") &&
              Date.parse(other.createdAt) <= Date.parse(changedAt),
          );
    const item = Math.max(began, changed);
    const floor = live === true ? rows.findIndex((other) => other.id === EARLIER_SEAM_ID) + 1 : 0;
    const above = head < 0 && item < 0 && !allLoaded && (itemId !== null || live !== true);
    // Not live, it stands among the turns not loaded yet; live, under the load-earlier line, at the
    // top of the loaded turns where that line is drawn over the rows.
    if (above && !live) continue;
    // Ended, with neither its chapter nor its item held here (or named), it has no place here.
    if (live === false && head < 0 && item < 0) continue;
    const anchor = above ? floor - 1 : Math.max(head, item);
    const next =
      item >= 0
        ? rows.findIndex((other, index) => index > item && opens(other))
        : head >= 0
          ? foot
          : -1;
    let at = Math.max(above ? floor : next < 0 ? rows.length : next, floor);
    while (at > Math.max(anchor + 1, floor) && rows[at - 1]?.kind === "seam") at -= 1;
    for (const [start, end] of cardRanges) if (start < at && at < end) at = end;
    rows.splice(at, 0, row);
    cardRanges.forEach(([start, end], index) => {
      if (start >= at) cardRanges[index] = [start + 1, end + 1];
    });
  }
}

/** A run's end report, as a crew card carries it. */
type RunEnd = NonNullable<
  NonNullable<Extract<MessagesTimelineRow, { kind: "crew-card" }>["task"]["typed"]>["runEnd"]
>;

/** The run a crew card's end report names; none for a report recorded before it named one. */
function reportedRun(row: MessagesTimelineRow | undefined): string | undefined {
  return row?.kind === "crew-card" ? row.task.typed?.runEnd?.run : undefined;
}

/**
 * The reports that stand right under their own run's card: that card says how the run ended, and
 * the answer under it is the turn its report woke, so the report draws no row of its own.
 */
function reportsUnderTheirRun(rows: ReadonlyArray<MessagesTimelineRow>): ReadonlyArray<number> {
  return rows.flatMap((row, index) => {
    const run = reportedRun(row);
    const above = rows[index - 1];
    return run !== undefined && above?.kind === "crew-run" && above.run.runId === run
      ? [index]
      : [];
  });
}

/**
 * The crew's end reports a run's card already says, so the run says itself once: a report naming
 * the card whose press started the run (that card draws it), and one whose run has its card in the
 * conversation (`crewRunsIn`), loaded or not, so a report keeps one look however far back the
 * conversation is read. With no card of its run here, a report is a card of its own. A run
 * reported again (a stopped run's piece accepted afterwards lands, and its report is sent anew)
 * says itself where it first reported, with what its newest report says (`restated`); each later
 * report of it is the crew's one line.
 */
function runReports(
  rows: ReadonlyArray<MessagesTimelineRow>,
  /** The runs that have their own card in the conversation, wherever it stands. */
  runCards: ReadonlySet<string>,
): {
  readonly told: ReadonlySet<number>;
  readonly restated: ReadonlyMap<number, RunEnd>;
} {
  const told = new Set<number>();
  const first = new Map<string, { readonly index: number; readonly receipt: RunEnd }>();
  const newest = new Map<string, RunEnd>();
  rows.forEach((row, index) => {
    const receipt = row.kind === "crew-card" ? row.task.typed?.runEnd : undefined;
    if (receipt === undefined) return;
    if (receipt.ask !== undefined || (receipt.run !== undefined && runCards.has(receipt.run)))
      told.add(index);
    if (receipt.run === undefined) return;
    newest.set(receipt.run, receipt);
    if (first.has(receipt.run)) told.add(index);
    else first.set(receipt.run, { index, receipt });
  });
  const restated = new Map<number, RunEnd>();
  for (const [run, { index, receipt }] of first) {
    const latest = newest.get(run);
    if (latest !== undefined && latest !== receipt) restated.set(index, latest);
  }
  return { told, restated };
}

export function deriveMessagesTimelineRows(input: {
  readonly mate?: Pick<ZeropsMateIdentity, "name" | "projectId"> | undefined;
  /**
   * The application the conversation's Mate is in: what a call that names none (a push) left or
   * was refused on is a Draft of. None while it is unread.
   */
  readonly appId?: string | undefined;
  /**
   * A crewmate's conversation: an answer to its message to another Mate goes to its Mate's main
   * conversation (the crew is its only door), so it never waits on one here.
   */
  readonly crewmate?: boolean;
  readonly limit?: MateLimit;
  /** Since when the engine summarises the earlier conversation on its own (`engineCompacting`). */
  readonly compactingSince?: number | null;
  /** The Mate is out of reach: a live card says so and its clock stands (`MateAway`). */
  readonly away?: MateAway | null;
  /** The engine's cards of the conversation's runs, by run; none while its record has not come. */
  readonly runCards: Readonly<Record<string, EngineRunCard>>;
  timelineEntries: ReadonlyArray<TimelineEntry>;
  latestTurn?: TimelineLatestTurn | null;
  runningTurnId?: TurnId | null;
  isWorking: boolean;
  activeTurnStartedAt: string | null;
  /** Messages sent during the running turn, rendered after the live rows. */
  queuedMessages?: ReadonlyArray<QueuedComposerMessage>;
  /** The tasks taken into this Mate that wait their turn, in the order they start (`upNextOnMate`). */
  upNext?: ReadonlyArray<UpNextTask>;
  /** The crews' runs that report here as cards of their own (`crewRunsIn`). */
  crewRuns?: ReadonlyArray<CrewRunHere>;
  /** The tasks the person put from here as written (`boardPutsHere`), oldest first. */
  boardPuts?: ReadonlyArray<BoardPutHere>;
  /** What happened that still holds, by id: the conversation's last rows, in this order. */
  notices?: ReadonlyArray<string>;
  /** When the person last saw this conversation, if something came since. */
  newSince?: string | null;
  /** When the loaded turns begin, while earlier ones are not loaded (`windowFrom`). */
  earlierFrom?: string | null;
  /** The dock has helpers to show after the turn. */
  afterWorkHasRows?: boolean;
  /** A failure no run shows, at the conversation's end (`threadErrorNotice`). */
  endNotice?: ThreadEndNotice | null;
  /** The background jobs the server holds live (`~/zerops/runSteps/liveJobs`): one it does not never reports. */
  liveJobs?: LiveJobs | null;
  /** The clock a running turn's last words wait against (`LAST_WORDS_GRACE_MS`). */
  nowMs?: number;
  /** When each helper finished, as the helpers panel knows it (`helperFinishesOf`). */
  helperFinishes?: ReadonlyArray<HelperFinish>;
  /** Something runs alongside the live run: its panel draws a bar (`dockDraws`). */
  alongside?: boolean;
  /**
   * The thread's provider driver: whether its calls go stale by timing
   * (`batchesByTiming`); not known, nothing does.
   */
  provider?: string | null;
  /** Account coverage and summaries, keyed by rendered card identity. */
  cardPaging?: Readonly<Record<string, EngineCardPaging>>;
  isCompacting?: boolean;
  /** Structural visibility only; streamed bytes stay at the leaf. */
  liveLines?: ReadonlyMap<string, boolean>;
  /** The origins the engine asked of the person, each by the run card it was asked in. */
  originAsks?: ReadonlyArray<OriginAskPlace>;
  /** The repositories the engine asked the person to connect to GitHub, by run card. */
  mirrorAsks?: ReadonlyArray<MirrorAskPlace>;
  startAsks?: ReadonlyArray<StartAskPlace> | undefined;
  /** The work the engine proposed for the Board, by run card. */
  boardAsks?: ReadonlyArray<BoardAskPlace>;
  /** HQ reports the Mate's work in this conversation that no Draft holds yet (`chatDraftlessWork`). */
  draftlessWork?: boolean;
  /** A builder's own pieces in its own conversation, each by when the person's message opened it. */
  builderPieces?: ReadonlyArray<{ readonly id: string; readonly createdAt: string }>;
  /** The pieces a builder was handed, in its own conversation, each by its task's id. */
  handedPieces?: ReadonlyArray<{ readonly id: string; readonly createdAt: string }>;
  /** The tasks whose first card in this conversation is the crew's lead handing them out. */
  leadHandOuts?: ReadonlySet<string>;
  /**
   * What the last derive of this conversation read and drew
   * (`createMessagesTimelineRowsCache`): a run whose reads are the same draws
   * the same, and is not read again. The rows are the same with it or without.
   */
  cache?: MessagesTimelineRowsCache;
}): MessagesTimelineRow[] {
  const drawAfterWork = !input.isWorking && input.afterWorkHasRows === true;
  // Where the history import cut: a line at the conversation's top, never a step of the run it
  // was recorded in.
  const cut = input.timelineEntries.find(
    (entry) => entry.kind === "work" && entry.entry.sourceActivityKind === HISTORY_CUT_KIND,
  );
  // A task's brief still waiting for its turn has no place in the story yet (`personStoryAt`): it
  // stands under the working turn as the task next, after everything the turn drew, until its run
  // takes it. The person's own waiting words stand under the working card, the next turn's opener; and so does a brief a usage limit holds, under the pause that holds it.
  const waits = (entry: TimelineEntry): entry is MessageEntry =>
    entry.kind === "message" &&
    entry.message.queued === true &&
    entry.message.role === "user" &&
    entry.message.task !== undefined &&
    input.limit?.kind !== "limited";
  const waiting = input.timelineEntries.filter(waits);
  const entries = input.timelineEntries.filter((entry) => entry !== cut && !waits(entry));
  const drafts = {
    takenAt: -Infinity,
    takenTurns: new Set<string>(),
    endedAt: -Infinity,
    ended: new Set<number>(),
  };
  for (const entry of entries) {
    if (entry.kind === "change-notice" && entry.event.phraseKey !== "commented") {
      drafts.ended.add(entry.event.changeRef.number);
      const at = Date.parse(entry.createdAt);
      if (at > drafts.endedAt) drafts.endedAt = at;
    } else if (
      entry.kind === "generic-call" &&
      takenDraftOfCall({
        toolName: entry.entry.label,
        input: entry.entry.toolInput,
        completed: entry.entry.toolLifecycleStatus === "completed",
        resultText: entry.entry.detail,
      })
    ) {
      const at = Date.parse(entry.entry.updatedAt ?? entry.createdAt);
      if (at > drafts.takenAt) drafts.takenAt = at;
      if (entry.entry.turnId != null) drafts.takenTurns.add(entry.entry.turnId);
    }
  }
  const cache = input.cache;
  if (cache !== undefined) cache.generation += 1;
  const reading = batchReadingOf(entries, { byTiming: batchesByTiming(input.provider) });
  const structure = deriveConversationStructure({
    timelineEntries: entries,
    runCards: input.runCards,
    latestTurn: input.latestTurn ?? null,
    runningTurnId: input.runningTurnId ?? null,
    isWorking: input.isWorking,
    activeTurnStartedAt: input.activeTurnStartedAt,
    provider: input.provider,
    ...(input.nowMs === undefined ? {} : { nowMs: input.nowMs }),
  });
  const turnByKey = new Map(structure.turns.map((turn) => [turn.key, turn]));
  // Which agent wrote a turn, named on its line where it ran on another agent than the turn
  // before it (`EngineRunCard.agent`).
  const agentByTurnKey = new Map(
    structure.turns.flatMap((turn) => {
      const name = input.runCards[turn.turnId ?? ""]?.agent;
      return name === undefined ? [] : [[turn.key, name] as const];
    }),
  );
  // Which turn each change's card, and the work no Draft holds yet, stands under.
  const piecesByTurn = piecePlacement(
    structure.turns,
    input.builderPieces ?? [],
    input.handedPieces ?? [],
  );
  const placement = conversationWorkPlacement(
    structure.turns,
    (turn) => {
      const card = input.runCards[turn.turnId ?? ""];
      const effort = card === undefined ? NO_EFFORT : engineCardEffort(card.runs);
      return effort.some(({ kind }) => kind === "edit");
    },
    (turn) => input.runCards[turn.turnId ?? ""],
    input.appId,
  );
  const came = turnsThatCame(entries, input.latestTurn ?? null);
  // Which tasks are the commands they track: a command's words, and no row of their own.
  const tracked = {
    ...trackCommands(
      entries.flatMap((entry) =>
        entry.kind === "work" || entry.kind === "generic-call" ? [entry.entry] : [],
      ),
    ),
    liveJobs: input.liveJobs ?? null,
  };

  // Usage limits: the first refusal draws the pause; the attempts after it
  // that did nothing else fold into it, until a turn does real work again.
  const pauseByTurnKey = new Map<
    string,
    { row: Extract<MessagesTimelineRow, { kind: "pause" }> }
  >();
  const foldedTurnKeys = new Set<string>();
  let openPause: Extract<MessagesTimelineRow, { kind: "pause" }> | null = null;
  const pauseRows: Array<Extract<MessagesTimelineRow, { kind: "pause" }>> = [];
  // The limit refused the turn before it did anything: a page that holds only its words is no
  // proof, its card's summary is (a reload holds the person's message and the run's last words).
  const refusedOnlyOf = (turn: ConversationTurn) =>
    turn.limitOnly && !(input.cardPaging?.[turn.turnId ?? ""]?.hasWork ?? false);
  // The server's resume messages a pause already tells as picked up: the pause says it, once.
  const resumesToldByPause = new Set<string>();
  // Picked up when it ran again: a held message was sent long before.
  const resumeOpenPause = (turn: ConversationTurn) => {
    if (openPause === null) return;
    const opener = turn.span.opener;
    if (opener !== null && isResumePrompt(opener.message.text)) resumesToldByPause.add(opener.id);
    const index = pauseRows.indexOf(openPause);
    const resumed = {
      ...openPause,
      resumedAt: turn.ranFrom ?? turn.stretches[0]?.startedAt ?? null,
    };
    pauseRows[index] = resumed;
    for (const [key, value] of pauseByTurnKey)
      if (value.row === openPause) pauseByTurnKey.set(key, { row: resumed });
    openPause = null;
  };
  // The card the limit held went on by itself, its own runs after the limit (a resume, a probe,
  // or the person's Continue on another agent): picked up when that run started, on the agent it
  // ran on, never only once a later turn runs.
  const settleWithinCard = (turn: (typeof structure.turns)[number]) => {
    if (openPause === null) return;
    const card = input.runCards[turn.turnId ?? ""];
    const wait = card?.limitWaits.at(-1);
    if (card === undefined || wait === undefined || card.runs.at(-1)?.end?.kind === "usage-limit")
      return;
    const index = pauseRows.indexOf(openPause);
    const resumed = {
      ...openPause,
      resumedAt: new Date(wait.to).toISOString(),
      ...(wait.on === undefined ? {} : { resumedOn: wait.on }),
    };
    pauseRows[index] = resumed;
    for (const [key, value] of pauseByTurnKey)
      if (value.row === openPause) pauseByTurnKey.set(key, { row: resumed });
    openPause = null;
  };
  for (const turn of structure.turns) {
    if (turn.limit === null) {
      const didWork = turn.stretches.some((stretch) => stretch.entries.length > 0) || turn.live;
      if (didWork) resumeOpenPause(turn);
      continue;
    }
    // A run that worked before the limit cut it ends the pause before it: one live pause, the
    // newest (review of B5, 2026-10-12).
    if (!refusedOnlyOf(turn)) resumeOpenPause(turn);
    if (openPause && turn.limitOnly) {
      const index = pauseRows.indexOf(openPause);
      const grown: Extract<MessagesTimelineRow, { kind: "pause" }> = {
        ...openPause,
        held: openPause.held + 1,
        resetsAt: turn.limit.resetsAt ?? openPause.resetsAt,
      };
      pauseRows[index] = grown;
      for (const [key, value] of pauseByTurnKey)
        if (value.row === openPause) pauseByTurnKey.set(key, { row: grown });
      openPause = grown;
      if (turn.span.opener === null) foldedTurnKeys.add(turn.key);
      settleWithinCard(turn);
      continue;
    }
    const provider = turn.limit.provider;
    const answerAt = turn.limit.createdAt;
    const row: Extract<MessagesTimelineRow, { kind: "pause" }> = {
      kind: "pause",
      id: `pause:${turn.key}`,
      ...(provider === null ? {} : { provider }),
      ...(turn.limit.window === undefined ? {} : { window: turn.limit.window }),
      createdAt: answerAt,
      resetsAt: turn.limit.resetsAt,
      resumedAt: null,
      held: 0,
      ...(refusedOnlyOf(turn) ? { beforeStart: true as const } : {}),
    };
    pauseRows.push(row);
    pauseByTurnKey.set(turn.key, { row });
    openPause = row;
    settleWithinCard(turn);
  }

  const landedByTurnKey = new Map<
    string,
    Array<Extract<TimelineEntry, { kind: "change-notice" }>>
  >();
  for (const [index, entry] of entries.entries()) {
    if (!isLandedNotice(entry)) continue;
    const stretch = structure.stretchByIndex.get(index);
    if (!stretch) continue;
    const list = landedByTurnKey.get(stretch.turnKey);
    if (list) list.push(entry);
    else landedByTurnKey.set(stretch.turnKey, [entry]);
  }

  const rows: MessagesTimelineRow[] =
    cut?.kind === "work"
      ? [
          {
            kind: "seam",
            id: "seam:cut",
            createdAt: cut.createdAt,
            seam: "cut",
            words: cut.entry.label,
          },
        ]
      : [];
  let lastDay: string | null = null;
  let lastEnd: string | null = null;
  const newSinceMs = input.newSince ? Date.parse(input.newSince) : NaN;
  let newSinceDrawn = !Number.isFinite(newSinceMs);
  const earlierFromMs = input.earlierFrom ? Date.parse(input.earlierFrom) : NaN;
  let earlierPlaced = !Number.isFinite(earlierFromMs);
  const seamBefore = (at: string, id: string, flow = false) => {
    if (!earlierPlaced && Date.parse(at) >= earlierFromMs) {
      // Rows before the loaded turns were kept from earlier ones on their own: the line stands
      // where those turns go, in time order, and loads them.
      if (rows.some((row) => row.kind !== "seam")) {
        rows.push({
          kind: "seam",
          id: EARLIER_SEAM_ID,
          createdAt: input.earlierFrom!,
          seam: "earlier",
        });
      }
      earlierPlaced = true;
    }
    const day = localDayKey(at);
    const atMs = Date.parse(at);
    const endMs = lastEnd === null ? NaN : Date.parse(lastEnd);
    // The conversation is dated at its top; after that a line stands only
    // where an hour or a day passed — the day where a new one began, else the
    // time. Midnight between two messages minutes apart is no reason for one.
    const quiet =
      !Number.isFinite(endMs) || (Number.isFinite(atMs) && atMs - endMs >= IDLE_SEAM_MS);
    if (quiet && day !== null && day !== lastDay) {
      rows.push({
        kind: "seam",
        id: `seam:day:${day}`,
        createdAt: at,
        seam: "day",
        ...(flow ? { flow: true as const } : {}),
      });
      lastDay = day;
    } else if (quiet && Number.isFinite(endMs)) {
      rows.push({
        kind: "seam",
        id: `seam:gap:${id}`,
        createdAt: at,
        seam: "gap",
        ...(flow ? { flow: true as const } : {}),
      });
    }
    if (!newSinceDrawn && Number.isFinite(atMs) && atMs > newSinceMs) {
      rows.push({ kind: "seam", id: "seam:new", createdAt: input.newSince!, seam: "new" });
      newSinceDrawn = true;
    }
  };
  // A task's first message is its brief, never drawn: its turn opens with the task's card instead
  // — where it came from, its title, and what its asker wrote (none where the ask had no more
  // text, or its Mate came before asks were kept). An automated Mate works every task in its one
  // conversation, so a card stands at each task's start; a brief sent again for a task already
  // drawn (a task put back in line and taken again) draws nothing. A brief with no task's id is
  // of the conversation's own task, an older server's. A brief still queued behind another task's
  // turn has not started its own: it is the pending message any queued message is, and its card
  // stands at its turn once it is delivered.
  const briefIds = new Set<string>();
  // Each task's source, by HQ's id of it: where what is said of it after came from.
  const briefTasks = new Map<string | null, MateTaskSource>();
  for (const entry of entries) {
    if (entry.kind !== "message" || entry.message.task === undefined) continue;
    if (entry.message.queued === true) continue;
    const taskId = entry.message.taskId ?? null;
    if (briefTasks.has(taskId)) continue;
    briefTasks.set(taskId, entry.message.task);
    briefIds.add(entry.id);
  }
  // A task proposed here and taken here is headed by its proposal's card: its brief draws no row.
  const askHeads = taskAskHeads(input.boardAsks ?? [], [...briefTasks.keys()]);
  // One row per Mate's message: an earlier send of it the conversation took back draws none.
  const lastOfMateMessage = new Map<string, string>();
  const endedChanges = new Set<string>();
  for (const entry of input.timelineEntries) {
    if (entry.kind === "change-notice") {
      const { changeRef, phraseKey } = entry.event;
      if (phraseKey === "merged" || phraseKey === "dropped") {
        endedChanges.add(changeRoutePath(changeRef.appId, changeRef.number));
      }
    }
    const fromMate = entry.kind === "message" ? entry.message.mateMessage : undefined;
    if (fromMate !== undefined) lastOfMateMessage.set(fromMate.id, entry.id);
  }
  const personRow = (
    entry: MessageEntry,
    index: number,
    aside: boolean,
  ): MessagesTimelineRow | null => {
    const { task: source, taskAsk, taskId } = entry.message;
    if (source !== undefined && entry.message.queued !== true) {
      return !briefIds.has(entry.id) || (taskId != null && askHeads.has(taskId))
        ? null
        : {
            kind: "task-ask",
            id: entry.id,
            createdAt: entry.createdAt,
            source,
            text: taskAsk ?? "",
            taskId: taskId ?? null,
            images: (entry.message.attachments ?? []).filter(isImageAttachment),
          };
    }
    // A request a panel sent stands as that request, never as the person's own words.
    if (entry.message.fromPanel === true) {
      const { name, words } = panelSenderOf(entry.message.text);
      return { kind: "panel-message", id: entry.id, createdAt: entry.createdAt, name, text: words };
    }
    const fromMate = entry.message.mateMessage;
    if (fromMate !== undefined) {
      if (lastOfMateMessage.get(fromMate.id) !== entry.id) return null;
      // The change ended: its box says how, and the repair it asked for is moot.
      if (
        fromMate.kind === "notice" &&
        ("conflict" in fromMate.about || "refused" in fromMate.about)
      ) {
        const { appId, number } = fromMate.about;
        if (endedChanges.has(changeRoutePath(appId, number))) return null;
      }
      return {
        kind: "mate-message",
        id: entry.id,
        createdAt: entry.createdAt,
        item: fromMate,
        text: entry.message.text,
      };
    }
    const heard = entry.message.taskMessage;
    if (heard !== undefined) {
      const taskId = entry.message.taskId ?? null;
      return {
        kind: "task-message",
        id: entry.id,
        createdAt: entry.createdAt,
        message: heard,
        taskId,
        source: briefTasks.get(taskId) ?? null,
      };
    }
    const task = crewCardOf(entry.message);
    if (task !== null) {
      const handOut =
        task.typed?.kind === "task" &&
        task.typed.taskId !== null &&
        input.leadHandOuts?.has(task.typed.taskId) === true;
      const turnId = entry.message.turnId;
      return {
        kind: "crew-card",
        id: entry.id,
        createdAt: entry.createdAt,
        task,
        ...(handOut ? { handOut: true as const } : {}),
        ...(turnId === null ? {} : { turnId }),
      };
    }
    if (isResumePrompt(entry.message.text)) {
      if (resumesToldByPause.has(entry.id)) return null;
      return {
        kind: "event",
        id: entry.id,
        createdAt: entry.createdAt,
        event: { type: "resumed" },
      };
    }
    const report = crewReportOf(entry.message.text);
    if (report !== null) {
      return {
        kind: "event",
        id: entry.id,
        createdAt: entry.createdAt,
        event: { type: "crew-report", text: report },
      };
    }
    const command = readSlashCommand(entry.message.text);
    if (command !== null && (entry.message.attachments?.length ?? 0) === 0) {
      const stretch = structure.stretchByIndex.get(index);
      return {
        kind: "event",
        id: entry.id,
        createdAt: entry.createdAt,
        // A command no turn owns ran without one and is over.
        event: {
          type: "command",
          command,
          done:
            stretch === undefined ||
            !stretch.live ||
            stretch.entries.some(
              (candidate) =>
                candidate.kind === "work" &&
                candidate.entry.sourceActivityKind === "context-compaction",
            ),
        },
      };
    }
    return {
      kind: "message",
      id: entry.id,
      createdAt: entry.createdAt,
      message: entry.message,
      // The engine queued it while the limit holds: it goes when the limit resets.
      // Steered into a turn the person stopped before the Mate read it: never read, said so.
      receipt:
        entry.message.stoppedUnread !== undefined
          ? "stopped"
          : entry.message.unconfirmed === true
            ? "unconfirmed"
            : entry.message.queued === true && input.limit?.kind === "limited"
              ? "held"
              : messageReceipt(entry.message, structure, index, came),
      aside,
      imageOnly: isImageOnlyPlaceholder(entry.message.text),
      showAssistantMeta: false,
    };
  };

  const emitted = new Set<string>();
  // Each stretch's card, as the rows it drew: its line first.
  const cardRanges: Array<readonly [start: number, end: number]> = [];
  // Work no turn owns — background tasks finishing after their turn ended —
  // is gathered, a task that failed included, unless it is something to show
  // on its own: an error that stopped the Mate, an answer, a compaction.
  const isLooseActivity = (index: number) => {
    const candidate = entries[index];
    return (
      candidate !== undefined &&
      structure.looseIndexes.has(index) &&
      (candidate.kind === "work" || candidate.kind === "generic-call") &&
      (candidate.entry.tone !== "error" ||
        isTaskActivityKind(candidate.entry.sourceActivityKind)) &&
      candidate.entry.questionAnswer === undefined &&
      candidate.entry.sourceActivityKind !== "context-compaction" &&
      candidate.entry.crewSeam === undefined &&
      // A command's own task is told on its command's card (`jobs:`), never loose.
      !tracked.trackers.has(candidate.entry.id)
    );
  };
  /** When a background task or a helper finished: a helper's row takes each report as it comes. */
  const finishedAt = (work: WorkLogEntry) => Date.parse(work.updatedAt ?? work.createdAt);
  // The tasks that finished, by their task. A command's own job is among them: its end is told on
  // its command's step, never as a line, and when its end woke a run it is quoted there: without
  // it a turn nobody wrote to opened on reading its tests' output, woken by nothing. Rows
  // gathering several helpers say only the latest report: which of them finished is the helpers
  // panel's to say (`helperFinishes`).
  const finishedTasks = new Map<string, WorkLogEntry[]>();
  entries.forEach((entry, index) => {
    if (
      entry.kind !== "work" ||
      entry.entry.sourceActivityKind !== "task.completed" ||
      entry.entry.taskId === undefined ||
      structure.looseIndexes.has(index) ||
      (entry.entry.agentSpawn?.agentTaskIds.length ?? 1) > 1 ||
      Number.isNaN(finishedAt(entry.entry))
    ) {
      return;
    }
    const reports = finishedTasks.get(entry.entry.taskId);
    if (reports === undefined) finishedTasks.set(entry.entry.taskId, [entry.entry]);
    else reports.push(entry.entry);
  });
  const helperFinishes = new Map((input.helperFinishes ?? []).map((finish) => [finish.id, finish]));
  const turnIndex = new Map(structure.turns.map((turn, index) => [turn, index] as const));
  /**
   * What woke a run nobody wrote to start, as its record names it: the background work whose end
   * the engine saw wake it (`trigger.wokenBy`). Its tasks, in the order they finished; with none
   * of them a line of its own, a helper of a row that gathers several. A run whose record names
   * nothing says nothing of what woke it.
   */
  const wokeBy = (
    turn: ConversationTurn,
  ): {
    readonly woke: WorkLogEntry[];
    readonly helper: HelperFinish | null;
    /** The Draft whose merge woke it, as its card says (`EngineRunCard.wokeByMerge`). */
    readonly merged: Extract<RunWoke, { kind: "merged" }>["draft"] | null;
  } => {
    const card = input.runCards[turn.turnId ?? ""];
    const runs = card?.runs ?? [];
    const trigger = (runs.find((run) => String(run.id) === turn.turnId) ?? runs[0])?.trigger;
    const named = trigger?.kind === "wake" ? (trigger.wokenBy ?? []) : [];
    const woke = named
      .flatMap((task) => finishedTasks.get(task) ?? [])
      .toSorted((left, right) => finishedAt(left) - finishedAt(right));
    const helper =
      woke.length > 0
        ? null
        : (named.flatMap((task) => helperFinishes.get(task) ?? []).at(0) ?? null);
    return { woke, helper, merged: card?.wokeByMerge ?? null };
  };
  /**
   * One run of the Mate as the conversation draws it — a turn, from the
   * person's message that started it to its answer — as one card, however
   * often the person wrote while it worked. A message sent into the run is
   * delivered at the Mate's next step and the run goes on: it stands inside
   * the card where it arrived, under the Mate's words just before it, and
   * the line keeps saying the Mate is working until the run ends (the owner,
   * 2026-09-26: a message queued mid-run split the work into "Juno worked
   * for 1m 4s" and a reply, as if the Mate had finished — "it needs to be
   * handled properly").
   */
  // Turns brought over from the Mate's first version stand under one line that says so.
  const importedTurn = (turn: ConversationTurn) =>
    turn.turnId !== null && input.runCards[turn.turnId]?.runs[0]?.trigger.kind === "imported";
  let afterImported = false;
  const emitTurn = (turn: ConversationTurn) => {
    const imported = importedTurn(turn);
    if (imported && !afterImported) {
      rows.push({
        kind: "seam",
        id: `seam:imported:${turn.key}`,
        createdAt: turn.stretches[0]?.startedAt ?? "",
        seam: "imported",
        words: "Earlier, from Mate V1",
      });
    }
    afterImported = imported;
    emitTurnRows(turn);
    for (const piece of piecesByTurn.get(turn.key) ?? []) {
      rows.push({
        kind: "builder-piece",
        id: `builder-piece:${piece.id}`,
        createdAt: piece.createdAt,
        taskId: piece.id,
      });
    }
    if (input.draftlessWork === true && turn.key === placement.draftless) {
      // A turn nobody wrote to (its background work woke it, a usage limit's resume) goes on with
      // the latest request's work: that request names it.
      const at = turnIndex.get(turn) ?? -1;
      const lead = structure.turns
        .slice(0, at + 1)
        .findLast((candidate) => candidate.stretches[0]?.lead != null)?.stretches[0]?.lead;
      const request = quotedRequest(lead?.message.text ?? "", lead?.message.attachments ?? []);
      rows.push({
        kind: "draftless-work",
        id: `draftless-work:${turn.key}`,
        createdAt: turn.stretches.at(-1)?.endedAt ?? turn.stretches[0]?.startedAt ?? "",
        request,
        running: turn.live,
      });
    }
  };
  // Each turn's worked time as it is drawn: a work's card says what all the turns it took worked.
  const worked = new Map<string, number>();
  const indexOf = (turnKey: string): number | undefined => {
    const turn = turnByKey.get(turnKey);
    return turn === undefined ? undefined : turnIndex.get(turn);
  };
  const cardWorkedMs = (turnKey: string): number => {
    const from = indexOf(placement.since.get(turnKey) ?? turnKey) ?? 0;
    const to = indexOf(turnKey) ?? from;
    let total = 0;
    for (let index = from; index <= to; index += 1)
      total += worked.get(structure.turns[index]!.key) ?? 0;
    return total;
  };
  const emitTurnRows = (turn: ConversationTurn) => {
    if (foldedTurnKeys.has(turn.key)) return;
    const first = turn.stretches[0];
    const last = turn.stretches.at(-1);
    if (first === undefined || last === undefined) return;

    const lead = first.lead !== null && first.leadIndex !== null ? first.lead : null;
    let noticeLead: {
      readonly row: MessagesTimelineRow;
      readonly about: NoticeKey["about"];
    } | null = null;
    if (lead !== null) {
      // Keyed by the message, as a loose message's seam is: the seam must not
      // change its identity when a turn claims the message it stands before.
      seamBefore(lead.createdAt, lead.id);
      const person = personRow(lead, first.leadIndex!, first.aside);
      // HQ's notice that woke the run is quoted inside its card once the card is drawn.
      if (person?.kind === "mate-message" && person.item.kind === "notice")
        noticeLead = { row: person, about: person.item.about };
      else if (person !== null) rows.push(person);
      // A /compact is its own event line: it says when the context is
      // condensed, so its run draws no card and no second compaction line.
      // What the person sent while it ran is theirs all the same: it stands
      // after the line, and the run it started is drawn as any other.
      if (readSlashCommand(lead.message.text)?.name === "compact") {
        lastEnd = first.endedAt ?? first.startedAt;
        const [, next, ...rest] = turn.stretches;
        if (next !== undefined)
          emitTurn({ ...turn, stretches: [{ ...next, aside: false }, ...rest] });
        return;
      }
    }

    // An answer that is the limit's own notice is the pause's to tell; one with no words draws
    // nothing (Milo's run 4: the limit's end carried its answer empty for 154 ms).
    const answer =
      turn.answerIsRefusal ||
      (turn.answer !== null &&
        !turn.answer.message.streaming &&
        turn.answer.message.text.trim().length === 0 &&
        (turn.answer.message.attachments?.length ?? 0) === 0)
        ? null
        : turn.answer;
    const pause = pauseByTurnKey.get(turn.key)?.row ?? null;
    // A card the limit held that went on by its own runs (`settleWithinCard`) is no pause here: it
    // ran, its head says on what, and its pause, picked up, stands before it.
    const heldCard = input.runCards[turn.turnId ?? ""];
    const wentOn =
      heldCard !== undefined &&
      heldCard.limitWaits.length > 0 &&
      heldCard.runs.at(-1)?.end?.kind !== "usage-limit";
    const pausedHere = !wentOn && (pause !== null || turn.limitOnly);

    // A message still queued behind the run stands after its card (and after what the run left
    // for the person), in the order it was sent: the card belongs to the message that started it,
    // and a queued one starts a card of its own under itself once its run takes it (the owner,
    // 2026-12-18: "ta další zpráva se teda zařadí pod to a je možný, že si rozběhne taky další
    // fold"). A message the run took stands in its card, where the Mate read it.
    // What woke a run nobody wrote to start, as its record names it (`wokeBy`).
    const { woke, helper, merged } =
      lead === null ? wokeBy(turn) : { woke: [], helper: null, merged: null };
    /** What woke a run nobody wrote to, and whether its card quotes it. */
    let wokeFacts: BackgroundOpener | null = null;
    let quoted = false;
    const wokeIds = new Set(woke.map((entry) => entry.id));
    const exchanges: MessagesTimelineRow[] = [];
    // What the card holds besides its record: a plan to approve, a pause.
    const extras: MessagesTimelineRow[] = [];
    const items: RecordItem[] = [];
    // The batch rule reads the whole run: a call left open before the person
    // wrote into it goes stale too.
    const runEntries = turn.stretches.flatMap((part) => part.entries);
    const batch = remembered(
      cache?.batches,
      cache?.generation ?? 0,
      turn.key,
      () => batchReads(runEntries, reading),
      () => stretchBatch({ entries: runEntries }, reading),
    );
    turn.stretches.forEach((stretch, index) => {
      const person =
        index > 0 && stretch.lead !== null && stretch.leadIndex !== null
          ? personRow(stretch.lead, stretch.leadIndex, stretch.aside)
          : null;
      if (person !== null && stretch.lead !== null) {
        // A message sent into the run stands in its card, where the agent got it; one still queued
        // behind the run stands after the card.
        const into = stretch.lead.message.queued !== true;
        if (!into) exchanges.push(person);
        // Its delivery in words, from the engine's record of when the agent's model took it: never
        // inferred from what the run did after it.
        const delivery = sentInto(stretch.lead.message, turn.live);
        // Its bubble in the card, where the Mate read it; one still queued stands after the card
        // alone, said once.
        if (delivery !== null)
          items.push({
            kind: "person",
            key: `person:${stretch.lead.id}`,
            at: stretch.lead.createdAt,
            message: stretch.lead.message,
            into: delivery,
          });
      }
      const recordInput = {
        stretch,
        answer: turn.answer,
        limitTold: turn.limitTold,
        earlierAnswers: turn.earlierAnswers,
        writing: turn.writing,
        brokeOffEntryId: turn.brokeOff?.entryId ?? null,
        tracked,
        until: turn.live ? null : last.endedAt,
        reading,
        batch,
      };
      const record = remembered(
        cache?.records,
        cache?.generation ?? 0,
        `${turn.key}\u0000${stretch.key}`,
        () => recordReads(recordInput),
        () => stretchRecord({ ...recordInput, pauseRow: null }),
      );
      const built = record;
      // What woke the run is said once, over it (`wokeBy`), never again as its line.
      items.push(
        ...built.items.filter((item) => item.kind !== "task" || !wokeIds.has(item.entry.id)),
      );
      extras.push(...built.rows);
    });
    const paging = input.cardPaging?.[turn.turnId ?? ""] ?? null;
    // An engine Mate's card: the runs it draws, as the engine records them.
    const engineCard = input.runCards[turn.turnId ?? ""];
    // Where a usage limit cut a run of the card and the card went on: its history says the wait,
    // at the seam, and its clock leaves it out (the owner's B5, 2026-10-12).
    let limitWaitMs = 0;
    engineCard?.limitWaits.forEach((wait) => {
      const from = new Date(wait.from).toISOString();
      const to = new Date(wait.to).toISOString();
      limitWaitMs += Math.max(0, wait.to - wait.from);
      // Gone on with another agent, it waited for nothing: its pause says where it went on.
      if (wait.on !== undefined) return;
      const at = items.findIndex((item) => Date.parse(item.at) >= wait.to);
      items.splice(at === -1 ? items.length : at, 0, {
        kind: "event",
        key: `waited:${wait.runId}`,
        at: to,
        event: { type: "waited", from, to },
      });
    });
    const unheld = paging?.hasWork ?? false;
    const refusedOnly = refusedOnlyOf(turn);
    // A message sent into the run is part of its record: its card holds it, even with no step yet.
    const hasRecord =
      unheld || items.some((item) => item.kind !== "person" || item.into !== undefined);
    // A live run with nothing in its record whose answer is known already is
    // drawn as it will settle: a result that woke the Mate and was answered in
    // one breath flashed a card for a frame, and the answer jumped up as it
    // went (Nova, 2026-09-26).
    const answeredAlone =
      turn.live &&
      !hasRecord &&
      answer !== null &&
      (engineCard?.liveCalls.length ?? batch.open.length) === 0;
    const working = last.live && !answeredAlone;
    // A run an engine Mate answered with words alone is a run all the same: its card says it
    // wrote, live and after a reload (Milo's stress run 5: wake 92's answer stood bare under the
    // answer before it; run 6: a person's "no tools" run lost its "Milo wrote" card).
    const spokeOnly = engineCard !== undefined && answer !== null;
    const carded =
      spokeOnly ||
      (turn.live && !answeredAlone) ||
      hasRecord ||
      pausedHere ||
      turn.interruption !== undefined ||
      turn.brokeOff !== null ||
      turn.interrupted ||
      extras.length > 0;
    /** The run holds chat of its own: lines, a live edge, or a stop. */
    const chatted = hasRecord || working || turn.interruption !== undefined;
    // B5 (the owner, 2026-10-12): a run the usage limit cut has not answered. While the limit
    // holds, its card waits open, its face asleep and its last line in its slot, and goes on in
    // place; no notice stands under it. Only the latest limit, not lifted yet, keeps a card waiting.
    const cutByLimit =
      pausedHere &&
      !refusedOnly &&
      (engineCard === undefined || engineCard.runs.at(-1)?.end?.kind === "usage-limit");
    const waitsOnLimit =
      pause !== null &&
      pause === pauseRows.at(-1) &&
      pause.resumedAt === null &&
      cutByLimit &&
      hasRecord &&
      !turn.live &&
      input.limit !== undefined &&
      input.limit.kind !== "none";
    const outcome = turn.live
      ? null
      : deriveOutcome({
          turn,
          landed: landedByTurnKey.get(turn.key) ?? [],
          // Its records' count; a turn no record names yet has done nothing.
          activity: engineCard === undefined ? NO_EFFORT : engineCardEffort(engineCard.runs),
          later: turnsAfter(structure, turn.key),
          cards: placement.cards.get(turn.key),
          ...(unheld ? { unheld } : {}),
        });
    // What the result draws under the line: an outcome of what its calls came
    // to alone is said on the line (`outcomeDraws`).
    // A card waiting on the limit is live for it too: its result stands once it settles.
    const result = !waitsOnLimit && outcome !== null && outcomeDraws(outcome) ? outcome : null;

    if (lead === null) {
      // A run nobody wrote to start opens with what woke it, where the
      // person's message would stand (Nova, 2026-09-26: a helper's review
      // came back, and the run it woke began with no word of why) — when it
      // shows anything at all. One that did nothing to see is nothing to
      // announce (the owner, 2026-09-27, of a lone "Background task
      // finished" line: "why does it say here?").
      // Taken even by a run that shows nothing: it was woken all the same.
      if (!carded && answer === null) {
        lastEnd = last.endedAt ?? last.startedAt;
        return;
      }
      seamBefore(first.startedAt, first.key);
      wokeFacts =
        woke.length > 0
          ? { key: `woke:${first.key}`, entries: woke, ...backgroundRunSummary(woke) }
          : helper !== null
            ? { key: `woke:${first.key}`, entries: [], ...helperFinishedSummary(helper) }
            : null;
      // What woke it is quoted inside its card where the card holds its lines (the owner,
      // 2026-10-14: the line "floating in space" over its card).
      quoted = wokeFacts !== null && carded && chatted;
      if (wokeFacts !== null && !quoted) {
        const { key, ...facts } = wokeFacts;
        rows.push({ kind: "background", id: key, createdAt: first.startedAt, ...facts });
      }
    }
    // HQ's notice opens its run the same way: quoted inside the card, or its own row with no card.
    const noticeQuoted = noticeLead !== null && carded && chatted;
    if (noticeLead !== null && !noticeQuoted) rows.push(noticeLead.row);
    // A merged Draft's wake is quoted as its notice is, inside the card that holds its lines.
    const runWoke: RunWoke | null =
      noticeQuoted && noticeLead !== null
        ? { kind: "notice", about: noticeLead.about }
        : quoted && wokeFacts !== null
          ? backgroundWoke(wokeFacts)
          : merged !== null && carded && chatted
            ? { kind: "merged", draft: merged }
            : null;
    // The Drafts its head names; the one quoted under the head (HQ's notice, a merge) is named
    // there, once. By number alone: a push the turn made names no application and is read in the
    // Mate's, so the same Draft may stand on the head under another application than the quote's.
    const quotedNumber =
      runWoke?.kind === "notice"
        ? runWoke.about.number
        : runWoke?.kind === "merged"
          ? runWoke.draft.number
          : null;
    const named = placement.drafts.get(turn.key)?.filter((draft) => draft.number !== quotedNumber);
    // The pause a card went on from says where it was picked up, over the card that went on.
    const pauseRow = pause !== null && !(carded && chatted && !refusedOnly) ? pause : null;
    if (wentOn && pauseRow !== null) rows.push(pauseRow);
    const { personMs, ...waited } = waitedOn(turn);
    const engineRan = engineCard === undefined ? undefined : engineRanSoFar(engineCard.runs);
    const engineWorked =
      engineRan === undefined || turn.live || engineRan.since !== null
        ? undefined
        : Math.max(0, engineRan.ms - personMs);
    // Words to the person, held or counted by its summary: a run with no call wrote.
    const wrote =
      (paging?.counts.answered ?? false) ||
      answer !== null ||
      items.some((item) => item.kind === "note" && item.message.text.trim().length > 0);
    // How its engine recorded the end of the card's last run, where it has one.
    const endKind = engineCard?.runs.at(-1)?.end?.kind;
    // Whether its Mate is at work on it: its engine card says (`EngineRunCard.atWork`).
    const atWork = engineCard?.atWork === true;
    const status: RunStatus = {
      // A run that waits for the limit to reset is not over.
      live: turn.live || waitsOnLimit,
      ...(atWork ? { atWork: true as const } : {}),
      face: pausedHere
        ? input.limit?.kind === "limited"
          ? "paused"
          : "idle"
        : stretchFace({ stretch: last, turn, pausedHere: false }),
      startedAt: first.startedAt,
      endedAt: waitsOnLimit ? null : last.endedAt,
      ...(!turn.live && engineCard !== undefined && ranNone(engineCard.runs)
        ? { neverStarted: true as const }
        : {}),
      ...(turn.brokeOff === null ? {} : { brokeOff: turn.brokeOff }),
      ...(turn.stoppedByPerson ? { stoppedBy: "person" as const } : {}),
      ...(turn.latest ? { latest: true as const } : {}),
      ...(agentByTurnKey.has(turn.key) ? { agent: agentByTurnKey.get(turn.key)! } : {}),
      ...(cutByLimit || (endKind !== undefined && endKind !== "completed")
        ? { unfinished: true as const }
        : {}),
      ...(turn.interruption === undefined ? {} : { interruption: turn.interruption }),
      ...waited,
      waitedMs: waited.waitedMs + limitWaitMs,
      // Waiting for the reset, its clock stands where the limit cut it.
      ...(waitsOnLimit
        ? {
            waitingSince: last.endedAt ?? pause.createdAt,
            paused: {
              // The live limit's reset, as the pause's notice read it; else its record's.
              resetsAt: input.limit.resetsAt ?? pause.resetsAt,
              ...(pause.provider === undefined ? {} : { provider: pause.provider }),
            },
          }
        : {}),
      // Out of reach, the run's records stop where the Mate was last heard: the card holds there,
      // its clock standing, and says what the notice says (Milo's stress run 6: "Thinking", 0:06 →
      // 0:36, through a planned restart).
      ...(turn.live && input.away != null
        ? { waitingSince: waited.waitingSince ?? input.away.since, away: input.away.words }
        : {}),
      ...(engineWorked === undefined ? {} : { workedMs: engineWorked }),
      ...(engineCard !== undefined && turn.live ? { ran: { ...engineRan!, personMs } } : {}),
      // A question it asked is work too: a run that only asked read "thought". A card not held
      // whole worked when its summary counts a call: its notes alone are no work (it read
      // "worked" after a reload where it had "thought" live).
      worked:
        (paging !== null && Object.keys(paging.counts.calls).length > 0) ||
        items.some(
          (item) =>
            item.kind !== "thought" &&
            item.kind !== "note" &&
            item.kind !== "person" &&
            item.kind !== "crew-seam",
        ) ||
        turn.stretches.some((stretch) =>
          stretch.entries.some(
            (candidate) =>
              (candidate.kind === "work" || candidate.kind === "generic-call") &&
              (isQuestionToolCall(candidate.entry) || candidate.entry.inputQuestions !== undefined),
          ),
        ),
      ...(wrote ? { wrote: true as const } : {}),
      ...(answer?.message.mateAnswerTo === undefined
        ? {}
        : {
            answerTo: mateMessageSenderName(answer.message.mateAnswerTo),
            ...(answer.message.mateFollowUp === true ? { followedUp: true as const } : {}),
          }),
    };
    worked.set(turn.key, workedMs(status));
    // Who worked and for how long is said once, on the chat's last line,
    // where the Mate's face stands — the live edge while it works, the run's
    // end once it is over. A run with no chat keeps it as a line of its own.
    // A run that failed before it did or said anything is its failure, once, in the danger tone:
    // no name line over nothing but the error.
    const failedAtOnce =
      !status.live &&
      status.brokeOff !== undefined &&
      status.brokeOff.quiet !== true &&
      answer === null &&
      extras.length === 0 &&
      items.every((item) => item.kind === "error");
    if (failedAtOnce && status.brokeOff !== undefined) {
      rows.push({
        kind: "event",
        id: `failed:${first.key}`,
        createdAt: first.startedAt,
        event: {
          type: "failed",
          words:
            status.brokeOff.reason === null
              ? "Didn't start"
              : `Didn't start: ${status.brokeOff.reason}`,
          ...(status.brokeOff.next === null ? {} : { next: status.brokeOff.next }),
        },
      });
    } else if (carded && (!pausedHere || chatted || extras.length > 0)) {
      const cardStart = rows.length;
      if (!chatted && !pausedHere) {
        rows.push({
          kind: "work-line",
          id: `work-line:${first.key}`,
          createdAt: first.startedAt,
          stretchKey: first.key,
          turnId: first.turnId,
          ...status,
        });
      } else if (chatted) {
        // Not started yet, it says what it does first: never "Thinking" (Milo's stress run sat
        // 22 s "Thinking" while its engine held the run for a snapshot). Sent and not taken up yet,
        // it says the engine's first step already, so its words only ever go forward.
        const starting = engineCard === undefined ? "admission" : engineStartOf(engineCard);
        const now =
          status.away !== undefined
            ? { kind: "away" as const, words: status.away }
            : waitsOnLimit
              ? {
                  kind: "paused" as const,
                  key:
                    items.findLast((item) => chatItemHasLine(item, input.liveLines))?.key ?? null,
                }
              : working
                ? starting === null
                  ? liveActivity(last, turn.writing, tracked, batch, engineCard?.liveCalls)
                  : { kind: "starting" as const, on: starting }
                : null;
        const source = {
          kind: "record" as const,
          id: `record:${first.key}`,
          createdAt: first.startedAt,
          ...(runWoke === null ? {} : { woke: runWoke }),
          turnKey: turn.key,
          turnId: turn.turnId,
          live: turn.live || waitsOnLimit,
          items,
          now,
          answering: answer !== null,
          status,
          outcome,
          ...(named === undefined || named.length === 0 ? {} : { drafts: named }),
        };
        const compacting = source.live && (input.isCompacting ?? false);
        const messages = [
          ...items.flatMap((item) =>
            item.kind === "thought" ? item.messages : item.kind === "note" ? [item.message] : [],
          ),
          ...(now?.kind === "thinking"
            ? now.messages
            : now?.kind === "writing" && now.note !== undefined
              ? [now.note.message]
              : []),
        ];
        // The existing record cache also keeps its finished card. Only this card's coverage and
        // streamed visibility are reads; bytes and other cards' paging never invalidate it.
        const assembled = remembered(
          cache?.records,
          cache?.generation ?? 0,
          `card:${turn.key}`,
          () => [
            source,
            paging,
            compacting,
            ...messages
              .filter((message) => message.streaming)
              .map((message) => input.liveLines?.get(message.id)),
          ],
          () => ({
            items,
            rows: [
              {
                ...source,
                ...assembleRecordCard({
                  ...source,
                  paging,
                  compacting,
                  ...(input.liveLines === undefined ? {} : { liveLines: input.liveLines }),
                }),
              },
            ],
          }),
          sameValue,
        );
        rows.push(...assembled.rows);
      }
      rows.push(...extras);
      if (working) {
        // What runs alongside is the whole run's, however often the person wrote into it.
        const wholeRun: Stretch = {
          ...last,
          entries: turn.stretches.flatMap((stretch) => stretch.entries),
        };
        rows.push({
          kind: "working",
          // The card's own: keyed by its last stretch, it moved to the next
          // card when the person's message became that run's opener, and
          // the list drew rows twice and lost the card's edge (Rhea, run 11).
          id: `working:${first.key}`,
          createdAt: last.startedAt,
          stretchKey: last.key,
          turnKey: turn.key,
          cardKey: first.key,
          incidents: standingIncidents(wholeRun),
        });
      }
      // Settled with no words, what runs alongside becomes the run's result, where it was — its
      // rows under the now line — easing from its height. With words, the result follows them.
      if (result !== null && answer === null) {
        rows.push({
          kind: "outcome",
          id: result.key,
          createdAt: turn.answer?.createdAt ?? last.endedAt ?? last.startedAt,
          outcome: result,
        });
      }
      // What it sent to the background, on its own card: one line, the jobs
      // as they stand now — reported since. While they run, the card waits
      // on them, and what runs alongside says them.
      // While the conversation works, what still runs of it is the working card's: its band holds
      // every job running now, from any turn (`backgroundRunning`), and says each once there.
      if (!turn.live && !waitsOnLimit) {
        const jobs = turn.stretches.flatMap((stretch) =>
          stretch.entries.flatMap((candidate) => {
            if (candidate.kind !== "work") return [];
            const job = backgroundJobOf(candidate.entry, tracked);
            return job === null || (input.isWorking && job.state === "running") ? [] : [job];
          }),
        );
        if (jobs.length > 0) {
          rows.push({
            kind: "background",
            id: `jobs:${first.key}`,
            createdAt: last.endedAt ?? last.startedAt,
            entries: [],
            tasks: jobs.length,
            failed: jobs.filter((job) => job.state === "failed").length,
            helpers: false,
            title: jobs.at(-1)?.title ?? null,
            jobs,
            ...(failureStanding(status) !== "ended" ? { quiet: true as const } : {}),
          });
        }
      }
      // A line with nothing under it is no card: one quiet line, not an
      // empty box.
      if (rows.length > cardStart + (chatted ? 0 : 1)) {
        rows.push({
          kind: "card-end",
          id: `card-end:${first.key}`,
          createdAt: rows.at(-1)!.createdAt,
        });
        cardRanges.push([cardStart, rows.length]);
      }
    }

    // With nothing to report, the Mate's last word under the run eases up
    // from where what ran alongside it stood.
    const pages = turnPages(turn);
    const foldsFrom: FoldsFrom | undefined =
      (result !== null && answer === null) || pages.length > 0 || (turn.live && !answeredAlone)
        ? undefined
        : {
            turnKey: turn.key,
            cardKey: first.key,
            cardClosed: !carded || rows.at(-1)?.kind !== "card-end",
          };
    // A provider pause owns its stage where the limit refused the turn before it did anything; a
    // card the limit cut holds its pause itself (B5).
    if (!wentOn && pauseRow !== null) rows.push(pauseRow);
    // What the Mate published for the person stands right above its answer, outside the card.
    for (const page of pages) rows.push(page);
    // Each earlier run's answer stays under the card where it stood; the latest follows them.
    for (const earlier of turn.earlierAnswers) {
      if (turn.limitTold.has(earlier)) continue;
      rows.push({
        kind: "message",
        id: earlier.id,
        createdAt: earlier.createdAt,
        message: earlier.message,
        receipt: null,
        aside: false,
        imageOnly: false,
        showAssistantMeta: true,
      });
    }
    const turnIds = new Set([turn.turnId, ...turn.stretches.map((stretch) => stretch.turnId)]);
    // What it asked the person for, in the order it asked: each its own card under the answer,
    // where it stays through its life — answered, put off or replaced, only its presses turn into
    // words (the owner, 2026-12-02: a card that changed its look once confirmed "is really
    // disruptive").
    const asks: AskRow[] = [];
    // What the run leaves for the person — a release it offered (`proposalIsOffer`), a call of its
    // HQ refused — stands once its Mate is no longer at work on it (`atWork`). While it works the
    // Mate has it and is on it. What the Mate waits on (an ask) stands at once.
    for (const item of items) {
      if (item.kind !== "operation") continue;
      if (
        atWork &&
        item.operation.proposal !== undefined &&
        proposalIsOffer(item.operation.proposal)
      )
        continue;
      if (vaultAskOf(item.operation) !== null)
        asks.push({
          kind: "vault-request",
          id: `vault-request:${item.operation.key}`,
          createdAt: item.operation.anchorAt,
          operation: item.operation,
        });
      else if (item.operation.proposal !== undefined)
        asks.push({
          kind: "proposal",
          id: `proposal:${item.operation.key}`,
          createdAt: item.operation.anchorAt,
          operation: item.operation,
        });
    }
    for (const ask of input.originAsks ?? []) {
      if (!turnIds.has(ask.turnId)) continue;
      asks.push({
        kind: "origin-request",
        id: `origin-request:${ask.requestId}`,
        createdAt: ask.createdAt,
        requestIds: ask.requestIds,
      });
    }
    for (const ask of input.mirrorAsks ?? []) {
      if (!turnIds.has(ask.turnId)) continue;
      asks.push({
        kind: "mirror-request",
        id: mirrorAskRowId(ask.requestId),
        createdAt: ask.createdAt,
        requestId: ask.requestId,
      });
    }
    for (const ask of input.startAsks ?? []) {
      if (!turnIds.has(ask.turnId)) continue;
      asks.push({
        kind: "start-request",
        id: `start-request:${ask.requestId}`,
        createdAt: ask.createdAt,
        ask,
      });
    }
    for (const ask of input.boardAsks ?? []) {
      if (!turnIds.has(ask.turnId)) continue;
      const source = ask.taskId === null ? undefined : briefTasks.get(ask.taskId);
      asks.push({
        kind: "board-request",
        id: boardAskRowId(ask.requestId),
        createdAt: ask.createdAt,
        requestId: ask.requestId,
        ...(ask.taskId === null ? {} : { putTaskId: ask.taskId }),
        ...(ask.taskId === null ||
        source === undefined ||
        askHeads.get(ask.taskId) !== ask.requestId
          ? {}
          : { task: { taskId: ask.taskId, source } }),
      });
    }
    asks.sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt));
    // The answer follows the card, settled or still streaming.
    if (answer !== null) {
      const change = outcome?.changes.at(-1);
      rows.push({
        kind: "message",
        id: answer.id,
        createdAt: answer.createdAt,
        message: answer.message,
        receipt: null,
        aside: false,
        imageOnly: false,
        showAssistantMeta: !answer.message.streaming,
        ...(foldsFrom === undefined ? {} : { foldsFrom }),
        ...(change === undefined ? {} : { change }),
        ...(result === null ? {} : { report: { ...result, workedMs: cardWorkedMs(turn.key) } }),
        ...(status.face === "stopped" ? { cutByStop: true as const } : {}),
      });
    }
    // A refusal about a change stands once under the answer, even if the Mate says nothing of it:
    // the turn's last one, however many times the Mate tried.
    const refusal = turn.stretches
      .flatMap((stretch) => stretch.entries)
      .map((entry) => changeRefusalRow(entry, input.mate, drafts, input.appId))
      .findLast((row) => row !== null);
    if (refusal != null && !atWork) rows.push(refusal);
    // What it asked the person for follows its words: they answer it there.
    for (const ask of asks) rows.push(ask);
    rows.push(...exchanges);
    lastEnd = last.endedAt ?? last.startedAt;
  };

  // A settled card the page holds nothing of yet (its lines page in as it opens) has no entry to
  // stand at: it stands after the card before it in its runs' order (the run-card oracle: a wake
  // that only ran commands lost its card on a reload, and with it the word of what woke it).
  const unheld = structure.turns.filter(
    (turn) => !turn.live && turn.span.openerIndex === null && turn.span.entryIndexes.length === 0,
  );
  const emitUnheldBefore = (index: number) => {
    while (unheld.length > 0) {
      const next = unheld[0]!;
      if (next.span.at >= index) return;
      unheld.shift();
      if (emitted.has(next.key)) continue;
      emitted.add(next.key);
      emitTurn(next);
    }
  };
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]!;
    emitUnheldBefore(index);
    if (isLooseActivity(index)) {
      // A run of background work no turn owns: one line, its tasks one click away.
      const run: WorkLogEntry[] = [];
      let cursor = index;
      while (isLooseActivity(cursor)) {
        run.push((entries[cursor] as Extract<TimelineEntry, { kind: "work" }>).entry);
        cursor += 1;
      }
      seamBefore(entry.createdAt, entry.id);
      rows.push({
        kind: "background",
        id: `background:${entry.id}`,
        createdAt: entry.createdAt,
        entries: run,
        ...backgroundRunSummary(run),
      });
      lastEnd = timelineEntryEnd(entries[cursor - 1]!);
      index = cursor - 1;
      continue;
    }
    if (structure.looseIndexes.has(index)) {
      // A command's own task, reporting after its turn: its card tells it (`jobs:`).
      if (
        (entry.kind === "work" || entry.kind === "generic-call") &&
        tracked.trackers.has(entry.entry.id)
      ) {
        continue;
      }
      // A notice the conversation doesn't draw marks no time either.
      if (entry.kind === "change-notice" && !drawsNotice(entry.event)) continue;
      seamBefore(
        entry.createdAt,
        entry.id,
        entry.kind === "change-notice" || entry.kind === "release-ended",
      );
      const refusal = changeRefusalRow(entry, input.mate, drafts, input.appId);
      if (refusal !== null) {
        rows.push(refusal);
      } else if (isUserMessageEntry(entry)) {
        const person = personRow(entry, index, false);
        if (person !== null) rows.push(person);
      } else if (entry.kind === "message" && entry.message.role === "assistant") {
        // A message no turn owns (a notice from before turns were recorded): the Mate's words all the same.
        rows.push({
          kind: "message",
          id: entry.id,
          createdAt: entry.createdAt,
          message: entry.message,
          receipt: null,
          aside: false,
          imageOnly: false,
          showAssistantMeta: !entry.message.streaming,
        });
      } else if (entry.kind === "change-notice" && drawsNotice(entry.event)) {
        rows.push({
          kind: "event",
          id: `event:${entry.id}`,
          createdAt: entry.createdAt,
          event: { type: "change-notice", event: entry.event },
        });
      } else if (entry.kind === "release-ended") {
        rows.push({
          kind: "event",
          id: `event:${entry.id}`,
          createdAt: entry.createdAt,
          event: { type: "release", event: entry.event },
        });
      } else if (entry.kind === "work" && entry.entry.crewSeam !== undefined) {
        if (!drawsNothing({ kind: "crew-seam", seam: entry.entry.crewSeam.seam }))
          rows.push(crewSeamRow(entry.id, entry.entry, entry.entry.crewSeam));
      } else if (entry.kind === "work" && isErrorEntry(entry)) {
        rows.push({ kind: "error", id: entry.id, createdAt: entry.createdAt, entry: entry.entry });
      } else if (entry.kind === "operation" && entry.operation.changeRefused == null) {
        // An operation no turn owns has no line to open: its card is all there is.
        rows.push({
          kind: "operation",
          id: `card:${entry.operation.key}`,
          createdAt: entry.createdAt,
          operation: entry.operation,
        });
      } else if (entry.kind === "proposed-plan") {
        rows.push({
          kind: "proposed-plan",
          id: entry.id,
          createdAt: entry.createdAt,
          proposedPlan: entry.proposedPlan,
        });
      } else if (entry.kind === "work" || entry.kind === "generic-call") {
        rows.push({
          kind: "work",
          id: entry.id,
          createdAt: entry.createdAt,
          groupedEntries: [entry.entry],
          isExpandedToolGroupEntry: false,
        });
      }
      lastEnd = timelineEntryEnd(entry);
      continue;
    }
    const stretch = structure.stretchByIndex.get(index);
    if (stretch === undefined) continue;
    const turn = turnByKey.get(stretch.turnKey)!;
    if (emitted.has(turn.key)) continue;
    emitted.add(turn.key);
    emitTurn(turn);
  }
  emitUnheldBefore(Infinity);
  // A live turn that has drawn nothing yet — one a finished background task
  // woke, before its first words — is the conversation's bottom all the same.
  for (const turn of structure.turns) {
    if (!turn.live || emitted.has(turn.key)) continue;
    emitted.add(turn.key);
    emitTurn(turn);
  }
  placeAttached(
    rows,
    cardRanges,
    [
      ...(input.crewRuns ?? []).map((run) => ({
        row: {
          kind: "crew-run" as const,
          id: `crew-run:${run.runId}`,
          createdAt: run.startedAt,
          run,
        },
        itemId: run.itemId,
        taskId: run.taskId,
        live: run.live,
        changedAt: run.landedAt,
      })),
      ...(input.boardPuts ?? []).map((put) => ({
        row: {
          kind: "board-put" as const,
          id: `board-put:${put.taskId}`,
          createdAt: put.createdAt,
          taskId: put.taskId,
        },
        itemId: put.itemId,
        taskId: null,
      })),
    ],
    (input.earlierFrom ?? null) === null,
    // An engine item's id is its run's and its ordinal (`${run}/i/${n}`): the card holding that run.
    (itemId) =>
      Object.entries(input.runCards).find(([, card]) =>
        card.runs.some((each) => itemId.startsWith(`${String(each.id)}/i/`)),
      )?.[0] ?? null,
  );

  // The after-turn tray stands under the last answer while helpers work on.
  if (drawAfterWork) {
    rows.push({
      kind: "after-work",
      id: "after-work",
      createdAt: rows.at(-1)?.createdAt ?? "",
    });
  } else if (!input.isWorking && input.crewmate !== true) {
    // Nothing at work: a message sent to another Mate that has no answer yet is what it waits on.
    const awaited = awaitedMateAnswers(entries);
    if (awaited.length > 0) {
      rows.push({
        kind: "mate-wait",
        id: "mate-wait",
        createdAt: rows.at(-1)?.createdAt ?? "",
        awaited,
      });
    }
  }
  // A Stop that ended the last run is its card's to say ("stopped after 28s"); the line says it only
  // when what was stopped is work that run left behind.
  const lastTurn = structure.turns.at(-1);
  const cardSaysStopped =
    lastTurn !== undefined &&
    (lastTurn.brokeOff !== null ||
      (lastTurn.interrupted && lastTurn.interruption?.continuation !== "manual"));
  // A failure the last card already says under its line is said once, there.
  const cardSaysFailure =
    input.endNotice != null &&
    lastTurn?.brokeOff != null &&
    lastTurn.brokeOff.quiet !== true &&
    lastTurn.brokeOff.reason !== null &&
    input.endNotice.words.includes(lastTurn.brokeOff.reason);
  if (
    input.endNotice != null &&
    !(input.endNotice.stop === true && cardSaysStopped) &&
    !cardSaysFailure
  ) {
    const at = rows.at(-1)?.createdAt ?? "";
    rows.push({
      kind: "error",
      id: "thread-error",
      createdAt: at,
      entry: {
        id: "thread-error",
        createdAt: at,
        label: input.endNotice.words,
        tone: input.endNotice.calm ? "info" : "error",
      },
      calm: input.endNotice.calm,
      dismissible: true,
    });
  }
  // The engine summarising the earlier conversation on its own is no turn of the Mate's: no card,
  // nothing working. It draws the line a typed /compact draws while it runs, its clock its sign of
  // life, so what waits behind it reads why; it goes when the compaction ends.
  if (input.compactingSince != null) {
    rows.push({
      kind: "event",
      id: "engine-compaction",
      createdAt: new Date(input.compactingSince).toISOString(),
      event: { type: "command", command: { name: "compact", args: "" }, done: false },
    });
  }
  // The tasks waiting their turn, as HQ holds them, in the order they start: a brief still queued
  // behind the turn under way is one of them, so it draws no row of its own.
  for (const task of input.upNext ?? []) {
    rows.push({
      kind: "up-next",
      id: `up-next:${task.id}`,
      createdAt: task.takenAt || (rows.at(-1)?.createdAt ?? ""),
      task,
    });
  }
  for (const entry of waiting) {
    if (entry.message.task !== undefined) continue;
    const row = personRow(entry, -1, false);
    if (row !== null) rows.push(row);
  }
  input.queuedMessages?.forEach((queuedMessage, index) => {
    rows.push({
      kind: "queued-message",
      id: `queued-message:${queuedMessage.id}`,
      createdAt: queuedMessage.createdAt,
      queuedMessage,
      isNext: index === 0,
      heldAhead: (input.queuedMessages ?? [])
        .slice(0, index)
        .some((ahead) => ahead.holdUntilUserAction === true),
    });
  });
  for (const noticeId of input.notices ?? []) {
    rows.push({
      kind: "notice",
      id: `${NOTICE_ROW}${noticeId}`,
      createdAt: rows.at(-1)?.createdAt ?? "",
      noticeId,
    });
  }
  const drops = new Set([
    ...bareLineDrops(rows),
    ...foldFailureRows(rows),
    ...foldCrewNotes(rows),
    ...idleSeamDrops(rows),
    ...reportsUnderTheirRun(rows),
  ]);
  if (drops.size > 0) {
    const before = (index: number) => [...drops].filter((dropped) => dropped < index).length;
    for (const [at, [start, end]] of cardRanges.entries()) {
      cardRanges[at] = [start - before(start), end - before(end)];
    }
    for (const index of [...drops].toSorted((a, b) => b - a)) rows.splice(index, 1);
  }
  const cards = new Map<number, CardSlice>();
  const whole = new Set<number>();
  const over = new Map<number, string>();
  const listed = new Set<number>();
  for (const [start, end] of cardRanges) {
    const head = rows[start];
    const finished =
      head?.kind === "record" && head.status !== null && !head.live ? head.turnKey : undefined;
    for (let index = start; index < end; index += 1) {
      cards.set(index, index === start ? "top" : index === end - 1 ? "bottom" : "middle");
      if (finished !== undefined) over.set(index, finished);
    }
    // Nothing under the line but what runs alongside, while nothing does.
    const body = rows.slice(start + 1, end - 1);
    const bare =
      rows[start]?.kind === "record" &&
      body.every(
        (row) => row.kind === "working" && row.incidents.length === 0 && input.alongside !== true,
      );
    if (bare) {
      for (let index = start; index < end; index += 1) whole.add(index);
    }
    const lists = rows
      .slice(start, end)
      .some(
        (row) =>
          row.kind === "background" && row.jobs !== undefined && jobsListStands(row, "folded"),
      );
    if (lists) for (let index = start; index < end; index += 1) listed.add(index);
  }
  // A finished run's answer, the row right after its card, stands in that card; of several said
  // one after another, the first.
  const worded = new Set<number>();
  for (const [start, end] of cardRanges) {
    const answer = rows[end];
    if (!over.has(start) || answer === undefined || !isMateProse(answer)) continue;
    for (let index = start; index <= end; index += 1) worded.add(index);
  }
  // A finished run with nothing under its line is that line alone: it heads its answer the same.
  rows.forEach((row, index) => {
    const answer = rows[index + 1];
    if (row.kind === "work-line" && !row.live && answer !== undefined && isMateProse(answer)) {
      worded.add(index);
      worded.add(index + 1);
    }
  });
  // The answers in a task's chapter (`rowChapters`), the Board task each stands in where HQ names
  // it, and those a newer chapter's heading follows.
  const underTask = new Set<number>();
  const chapters = new Map<number, ChapterTask>();
  const older = new Set<number>();
  const lastHeading = rows.findLastIndex((row) => headedTask(row) !== null);
  // The person's last request: every answer above it was asked past.
  const lastAsk = rows.findLastIndex(
    (row) => row.kind === "message" && row.message.role === "user",
  );
  const lastAskRow = rows[lastAsk];
  const askedSince = lastAskRow?.kind === "message" ? String(lastAskRow.message.id) : undefined;
  // Work with no Draft yet under a task's heading is that task's.
  const taskWork = new Map<number, { readonly title: string; readonly taskId: string | null }>();
  rowChapters(rows).forEach((chapter, index) => {
    if (chapter !== null && rows[index]!.kind === "draftless-work")
      taskWork.set(index, { title: chapter.task.source.title, taskId: chapter.task.taskId });
    if (chapter === null || !isMateProse(rows[index]!)) return;
    underTask.add(index);
    const { taskId, source } = chapter.task;
    if (taskId === null) return;
    chapters.set(index, { taskId, title: source.title, source });
    if (index < lastHeading) older.add(index);
  });
  const { tasks: crewTasks, cards: taskCards } = crewCardTasks(rows, chapters);
  const heldByCrew = (taskId: string | null | undefined) =>
    taskId != null && crewTasks.has(taskId) ? { crewCard: true as const } : {};
  const { told: toldByRunCard, restated } = runReports(
    rows,
    new Set((input.crewRuns ?? []).map((run) => run.runId)),
  );
  for (const [index, runEnd] of restated) {
    const row = rows[index];
    if (row?.kind === "crew-card" && row.task.typed !== undefined)
      rows[index] = { ...row, task: { ...row.task, typed: { ...row.task.typed, runEnd } } };
  }
  if (cache !== undefined) forgetUnused(cache);
  return rows.map((row, index) => {
    const card = cards.get(index);
    // A card's edge is not a row of the conversation: the row after it keeps
    // the room it kept after the card's last row.
    const previous = rows[index - 1]?.kind === "card-end" ? rows[index - 2] : rows[index - 1];
    // Answers said one after another are one speaker's messages in a row, as a chat groups them:
    // under one name, a block apart, the copy line and time under the last only.
    const next = rows[index + 1];
    if (isMateProse(row) && next !== undefined && isMateProse(next) && row.kind === "message") {
      return {
        ...row,
        showAssistantMeta: false,
        gap: worded.has(index) ? "none" : rowGap(previous, row),
        ...(card === undefined ? {} : { card }),
        ...(whole.has(index) ? { cardWhole: true as const } : {}),
        ...(over.has(index) ? { cardOver: over.get(index)! } : {}),
        ...(listed.has(index) ? { cardListed: true as const } : {}),
        ...(worded.has(index) ? { cardWords: true as const } : {}),
        ...(underTask.has(index) ? { underTask: true as const } : {}),
        ...(chapters.has(index) ? { chapterTask: chapters.get(index)! } : {}),
        ...(taskCards.has(index) ? { taskCard: true as const } : {}),
        ...(older.has(index) ? { olderChapter: true as const } : {}),
        ...(index < lastAsk && askedSince !== undefined ? { askedSince } : {}),
      };
    }
    return {
      ...row,
      gap:
        row.kind === "card-end" || (worded.has(index) && isMateProse(row))
          ? "none"
          : rowGap(previous, row),
      ...(card === undefined ? {} : { card }),
      ...(whole.has(index) ? { cardWhole: true as const } : {}),
      ...(over.has(index) ? { cardOver: over.get(index)! } : {}),
      ...(listed.has(index) ? { cardListed: true as const } : {}),
      ...(worded.has(index) ? { cardWords: true as const } : {}),
      ...(underTask.has(index) && row.kind === "message" ? { underTask: true as const } : {}),
      ...(chapters.has(index) && row.kind === "message"
        ? { chapterTask: chapters.get(index)! }
        : {}),
      ...(taskCards.has(index) && row.kind === "message" ? { taskCard: true as const } : {}),
      ...(row.kind === "task-ask" ? heldByCrew(row.taskId) : {}),
      ...(row.kind === "board-request" ? heldByCrew(row.task?.taskId ?? row.putTaskId) : {}),
      ...(row.kind === "board-put" ? heldByCrew(row.taskId) : {}),
      ...(older.has(index) && row.kind === "message" ? { olderChapter: true as const } : {}),
      ...(index < lastAsk && askedSince !== undefined && isMateProse(row) && row.kind === "message"
        ? { askedSince }
        : {}),
      ...(row.kind === "crew-card" && toldByRunCard.has(index)
        ? { toldByRunCard: true as const }
        : {}),
      ...(row.kind === "draftless-work" && taskWork.has(index)
        ? { ofTask: taskWork.get(index)! }
        : {}),
    };
  });
}

/** The rows with each run's card's parts in its place (`cardRows`). */
function withParts(rows: ReadonlyArray<MessagesTimelineRow>): MessagesTimelineRow[] {
  return rows.flatMap((row) => (row.kind === "card" ? row.parts : [row]));
}

/**
 * The rows as the list draws them: each run's card, told as slices (`card`), one row of its own,
 * keyed by its line's row (`kind: "card"`), so it paints only inside the one box the list measures
 * and places, and a change of its height moves nothing the list does not know about.
 */
function cardRows(rows: MessagesTimelineRow[]): MessagesTimelineRow[] {
  const out: MessagesTimelineRow[] = [];
  let parts: MessagesTimelineRow[] = [];
  const close = () => {
    const top = parts[0];
    if (top !== undefined) out.push({ kind: "card", id: top.id, createdAt: top.createdAt, parts });
    parts = [];
  };
  for (const row of rows) {
    if (row.card === "top") close();
    if (row.card === "top" || (parts.length > 0 && row.card !== undefined)) {
      parts.push(row);
      if (row.card === "bottom") close();
      continue;
    }
    close();
    out.push(row);
  }
  close();
  return out;
}

/**
 * The rows as the list draws them (`cardRows`), structurally shared with the last ones: a row whose
 * content has not changed is the previous object, and a card that changed keeps its unchanged parts.
 */
export function computeStableMessagesTimelineRows(
  derived: MessagesTimelineRow[],
  previous: StableMessagesTimelineRowsState,
): StableMessagesTimelineRowsState {
  const rows = cardRows(derived);
  const next = new Map<string, MessagesTimelineRow>();
  let anyChanged = rows.length !== previous.byId.size;

  const result = rows.map((row, index) => {
    const prevRow = previous.byId.get(row.id);
    const nextRow = prevRow && isRowUnchanged(prevRow, row) ? prevRow : stableParts(prevRow, row);
    next.set(row.id, nextRow);
    if (!anyChanged && previous.result[index] !== nextRow) {
      anyChanged = true;
    }
    return nextRow;
  });

  return anyChanged ? { byId: next, result } : previous;
}

/**
 * Whether a freshly derived row draws the same as the one already on screen,
 * so the list keeps the old object and the row does not re-render. Messages
 * compare by identity (a streamed message is a new object); everything the
 * derivation rebuilds compares by value.
 */
function sameFold(a: FoldsFrom | undefined, b: FoldsFrom | undefined): boolean {
  return a?.turnKey === b?.turnKey && a?.cardKey === b?.cardKey && a?.cardClosed === b?.cardClosed;
}

/**
 * Whether a record's item draws the same as the one on screen: messages by
 * identity (a streamed message is a new object), the rest by what it holds.
 */
/** Where a message sent into a working run stands (R3): held by the running step, taken at a time, or sent. */
export type PersonInto =
  | { readonly kind: "waiting" }
  | { readonly kind: "taken"; readonly at: string }
  | { readonly kind: "sent" }
  /** Its steer did not reach the agent (refused), or may not have (unknown): the driver's reason. */
  | { readonly kind: "refused" | "unknown"; readonly why?: string };

/**
 * A message's delivery in its run's card (R3), from the engine's record of when the agent's model
 * took it, never from what the run did after it: none for one still queued (it stands after the
 * card); taken at that time; else held by the running step while the turn lives, and only sent
 * once it ended untold (an agent that reports no pickup says no more than that).
 */
export function sentInto(
  message: {
    readonly queued?: boolean | undefined;
    readonly takenAt?: string | undefined;
    readonly notDelivered?:
      | { readonly state: "refused" | "unknown"; readonly why?: string | undefined }
      | undefined;
  },
  live: boolean,
): PersonInto | null {
  if (message.queued === true) return null;
  // Refused or of unknown arrival: it says so, never that the agent reads it.
  const not = message.notDelivered;
  if (not !== undefined)
    return not.why === undefined ? { kind: not.state } : { kind: not.state, why: not.why };
  if (message.takenAt !== undefined) return { kind: "taken", at: message.takenAt };
  return live ? { kind: "waiting" } : { kind: "sent" };
}

const intoWhy = (into: PersonInto | undefined): string | undefined =>
  into?.kind === "refused" || into?.kind === "unknown" ? into.why : undefined;

/** A card none of whose runs started: ended before it began (R8, a notice withdrawn while queued). */
export const ranNone = (runs: ReadonlyArray<{ readonly startedAt: unknown }>): boolean =>
  runs.length > 0 && runs.every((run) => run.startedAt === null);

export function sameRecordItem(a: RecordItem, b: RecordItem): boolean {
  if (a === b) return true;
  if (a.kind !== b.kind || a.key !== b.key || a.at !== b.at) return false;
  switch (a.kind) {
    case "note":
      return a.message === (b as typeof a).message;
    case "thought": {
      const bt = b as typeof a;
      return (
        a.durationMs === bt.durationMs &&
        a.messages.length === bt.messages.length &&
        a.messages.every((message, index) => message === bt.messages[index])
      );
    }
    case "person": {
      const bp = b as typeof a;
      return (
        a.message === bp.message &&
        a.words === bp.words &&
        a.into?.kind === bp.into?.kind &&
        (a.into?.kind !== "taken" || bp.into?.kind !== "taken" || a.into.at === bp.into.at) &&
        intoWhy(a.into) === intoWhy(bp.into)
      );
    }
    default:
      return sameValue(a, b);
  }
}

/** A card that changed keeps the parts of it that did not, so only those draw again. */
function stableParts(
  previous: MessagesTimelineRow | undefined,
  row: MessagesTimelineRow,
): MessagesTimelineRow {
  if (previous?.kind !== "card" || row.kind !== "card") return row;
  const held = new Map(previous.parts.map((part) => [part.id, part]));
  return {
    ...row,
    parts: row.parts.map((part) => {
      const kept = held.get(part.id);
      return kept !== undefined && isRowUnchanged(kept, part) ? kept : part;
    }),
  };
}

function isRowUnchanged(a: MessagesTimelineRow, b: MessagesTimelineRow): boolean {
  if (a === b) return true;
  if (
    a.kind !== b.kind ||
    a.id !== b.id ||
    a.createdAt !== b.createdAt ||
    a.gap !== b.gap ||
    a.card !== b.card ||
    a.cardWhole !== b.cardWhole ||
    a.cardOver !== b.cardOver ||
    a.cardWords !== b.cardWords ||
    a.cardListed !== b.cardListed
  ) {
    return false;
  }
  switch (a.kind) {
    case "card": {
      const bc = b as typeof a;
      return (
        a.parts.length === bc.parts.length &&
        a.parts.every((part, index) => isRowUnchanged(part, bc.parts[index]!))
      );
    }
    case "message": {
      const bm = b as typeof a;
      return (
        a.message === bm.message &&
        a.receipt === bm.receipt &&
        a.aside === bm.aside &&
        a.imageOnly === bm.imageOnly &&
        a.showAssistantMeta === bm.showAssistantMeta &&
        sameFold(a.foldsFrom, bm.foldsFrom) &&
        a.change?.number === bm.change?.number &&
        a.underTask === bm.underTask &&
        a.olderChapter === bm.olderChapter &&
        a.askedSince === bm.askedSince &&
        a.cutByStop === bm.cutByStop &&
        a.chapterTask?.taskId === bm.chapterTask?.taskId &&
        a.chapterTask?.title === bm.chapterTask?.title &&
        a.taskCard === bm.taskCard &&
        sameValue(a.report, bm.report)
      );
    }
    case "record": {
      const br = b as typeof a;
      return (
        a.live === br.live &&
        a.answering === br.answering &&
        a.hasWork === br.hasWork &&
        sameValue(a.paging, br.paging) &&
        sameValue(a.chatItems, br.chatItems) &&
        sameValue(a.slot, br.slot) &&
        sameValue(a.now, br.now) &&
        // Its now line's clock and its worked line's effort.
        sameValue(a.status, br.status) &&
        sameValue(a.outcome, br.outcome) &&
        a.items.length === br.items.length &&
        a.items.every((item, index) => sameRecordItem(item, br.items[index]!))
      );
    }
    case "proposed-plan":
      return a.proposedPlan === (b as typeof a).proposedPlan;
    case "queued-message": {
      const bq = b as typeof a;
      return a.queuedMessage === bq.queuedMessage && a.isNext === bq.isNext;
    }
    default:
      // The rest are rebuilt on every derive from fresh reads (operations,
      // work entries, landings): compare what they hold, not their identity.
      return sameValue(a, b);
  }
}

/**
 * Who speaks in a conversation: a crewmate's conversation is the crewmate's, a Mate's the Mate's
 * once the directory names it. Before that a neutral speaker — never upstream's "Assistant", which
 * is the speaker only where nobody lives — so nothing guessed shows and the name arrives in place.
 */
export function conversationSpeaker(input: {
  readonly crewmate: {
    readonly handle: string;
    readonly profile?: { readonly displayName?: string; readonly tint?: MateTintId } | null;
  } | null;
  /** The Mate the directory names here; null while it names none. */
  readonly mate: Pick<ZeropsMateIdentity, "name" | "tint" | "shape"> | null;
  /** The directory says nobody lives here: upstream's assistant speaks. */
  readonly nobody: boolean;
}): ConversationSpeaker {
  const { crewmate, mate } = input;
  if (crewmate !== null) {
    return {
      name: crewmate.profile?.displayName ?? `@${crewmate.handle}`,
      tint: crewmate.profile?.tint ?? "slate",
    };
  }
  if (mate !== null) return { name: mate.name, tint: mate.tint, shape: mate.shape };
  return input.nobody ? { name: "Assistant", tint: "slate" } : { name: "This Mate", tint: "slate" };
}

/**
 * What a closed card keeps of its folded work (R5): each message the person sent into its run, in
 * order, and the Mate's words that answered it (its next words before their next message), so a
 * question asked while it worked never folds away with its answer. A message the agent moved to
 * its own task is left out, since it stands where it runs.
 */
export function joinedOf(items: ReadonlyArray<RecordItem>): ReadonlyArray<RecordItem> {
  const kept: RecordItem[] = [];
  let asked = false;
  for (const item of items) {
    if (
      item.kind === "person" &&
      item.into !== undefined &&
      item.message !== undefined &&
      item.message.movedBehind !== true
    ) {
      kept.push(item);
      asked = true;
    } else if (asked && item.kind === "note") {
      kept.push(item);
      asked = false;
    }
  }
  return kept;
}
