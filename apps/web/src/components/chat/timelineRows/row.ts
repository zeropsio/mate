import type { EngineCardPaging } from "@t3tools/client-runtime/data";
import type { NoticeKey } from "@t3tools/client-runtime/data/projections/work";
import type { ReleaseEndedEvent } from "@t3tools/client-runtime/zerops";
import type { CrewRunHere, CrewOnTask } from "@t3tools/client-runtime/zerops/crew/crews";
import type {
  ZeropsOperation,
  ZeropsOperationPullRequest,
} from "@t3tools/client-runtime/zerops/model";
import type { TurnDraft } from "@t3tools/client-runtime/zerops/work/turnSubject";
import type {
  OrchestrationLatestTurn,
  MateTaskSource,
  TurnId,
  MateTaskMessage,
  MateMessageItem,
  CrewSeam,
  CrewTakeRefused,
  CallResultPage,
} from "@t3tools/contracts";
import type { Says } from "@t3tools/shared/says";
import type { AskedQuestionStanding } from "~/lib/conversationGrammar";
import type { BackgroundJob, WorkStep } from "~/zerops/runSteps/steps";
import type { QueuedComposerMessage } from "../../../queuedMessageStore";
import type { WorkLogEntry, TurnPlanEntry } from "../../../session-logic";
import type { ChatMessage, ChatImageAttachment } from "../../../types";
import type { FixProblem } from "../../../zerops/fixRequest";
import type { StartAskPlace } from "../../ask/startAsk.logic";
import type { AttachedThumbnails } from "../../zerops/TaskBriefPictures";
import type { ChapterTask } from "../chapterTask";
import type {
  DrawnChangeNotice,
  SlashCommand,
  WorkLineFace,
  BrokeOff,
  OutcomeModel,
  DesignDrawn,
  IncidentModel,
  CrewCard,
  BrowserStripModel,
} from "../conversation.logic";
import type { TurnHeaderActivity } from "../liveCalls.logic";
import { selectChatItems, slotModelOf } from "../runCard.logic";
import { joinedOf } from "./record.logic";

export type TimelineLatestTurn = Pick<
  OrchestrationLatestTurn,
  "turnId" | "state" | "startedAt" | "completedAt"
>;

export type ConversationEvent =
  | { readonly type: "change-notice"; readonly event: DrawnChangeNotice }
  /** A production release of the Mate's application ended: live, or not, why, and what runs. */
  | { readonly type: "release"; readonly event: ReleaseEndedEvent }
  | { readonly type: "compaction"; readonly label: string }
  | { readonly type: "command"; readonly command: SlashCommand; readonly done: boolean }
  /** The Mate went on by itself: after a usage limit reset, or once its person signed in again. */
  | { readonly type: "resumed"; readonly after?: "sign-in" }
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
      /** The conversation's latest turn is this failure: the run its Try again goes on with. */
      readonly again?: { readonly run: string | undefined };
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
  /** Whose Stop ended it (`ConversationTurn.stoppedBy`, a person's subject): its line names them. */
  readonly stoppedBy?: string;
  /** Its agent let the Stop's time pass, and its engine closed the session (`stop-unanswered`). */
  readonly stopUnanswered?: true;
  /** The conversation's latest turn: what to do next is offered on it alone. */
  readonly latest?: true;
  /** The agent that wrote it, where the agent changed before it ("Antigravity"). */
  readonly agent?: string;
  /** Live while its Mate is out of reach: what the Mate's notice says (`MateAway`). */
  readonly away?: string;
  /**
   * Live while its engine marks its run as no longer answering (`RunRecord.unresponsiveSince`):
   * since when its agent said nothing, and the agent by its product name. Gone at its next word.
   */
  readonly silent?: { readonly since: string; readonly agent: string | null };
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
 * Whether a record's item draws the same as the one on screen: messages by
 * identity (a streamed message is a new object), the rest by what it holds.
 */
/** Where a message sent into a working run stands (R3): held by the running step, taken at a time, or sent. */
export type PersonInto =
  | { readonly kind: "waiting" }
  | { readonly kind: "taken"; readonly at: string }
  | { readonly kind: "sent" }
  /** Its steer did not reach the agent (refused), or may not have (unknown): the driver's reason. */
  | { readonly kind: "refused" | "unknown"; readonly why?: string }
  /** Unread, and its crew sends it again. */
  | { readonly kind: "crew" }
  /** Unread, and nothing sends it: the piece it opened was taken off. */
  | { readonly kind: "dropped" };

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
  | {
      /**
       * A change the Mate asked the person to send to GitHub once (`zerops_mirror action=send`):
       * theirs to answer, so it stands after the run and its answer; its card reads the ask as it
       * stands.
       */
      kind: "github-send-request";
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
      task?: {
        readonly taskId: string;
        readonly source: MateTaskSource;
        readonly crewRefused?: CrewTakeRefused;
      };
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

export type MessagesTimelineRowBody =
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
      /** `undelivered`: its agent refused it, or may not have it (`notDelivered` says which). */
      receipt:
        | "sent"
        | "seen"
        | "held"
        | "queued"
        | "unconfirmed"
        | "sending"
        | "stopped"
        | "undelivered"
        | null;
      /** User messages: the card right under it says what its start waits on, so its line does not. */
      saidBelow?: true;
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
      /** What its runs drew in the Mate's designs so far (`EngineRunCard.drew`); absent: none. */
      drew?: ReadonlyArray<DesignDrawn>;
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
      /** It is the first here about its piece since another's: the piece's title heads it. */
      heads?: true;
      /** It is about the crew's run and no piece: it opens a part of the conversation of its own. */
      apart?: true;
      /** One line of what happened, no words to read (`crewToldHoldsWords`). */
      line?: true;
      /**
       * A run's end report whose run's card says how it ended, or a run's later report (`runReports`): the
       * crew's one line, which the Mate's next turn answers; absent, the report is a card.
       */
      toldByRunCard?: true;
      /** The Mate's turn its message opened: for a run's end report, the turn the report woke. */
      turnId?: string;
    }
  /**
   * An errand the crew gave its Mate and the Mate's run for it, as one line (`crewErrands`): who
   * asked, for what, how long; it opens to the crew's words and the run with its answer.
   */
  | {
      kind: "crew-errand";
      id: string;
      createdAt: string;
      ask: CrewCard;
      /** The run's line, for how long it took; `null` while none stands. */
      status: RunStatus | null;
      parts: ReadonlyArray<MessagesTimelineRow>;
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
      /** Who pressed its send, as the engine recorded them (`ChatMessage.by`); null where none is known. */
      by: string | null;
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
      /** Why the crew its Take named did not take it, so this Mate does it. */
      crewRefused?: CrewTakeRefused;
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
      /** Since when the Mate is out of reach: a job still running stands there (`MateAway`). */
      awaySince?: string;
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
      /** One it was handed: its foot says that it went in, so no line of the crew's says it again. */
      handed?: true;
    }
  /** A task taken into the Mate that waits its turn (`UpNextTask`), after the work under way. */
  | { kind: "up-next"; id: string; createdAt: string; task: UpNextTask }
  /**
   * A crew's run that reports here as a card of its own (`crewRunsIn`): at its task's chapter's
   * foot, else where it started; once a piece it worked lands, under what was said before that.
   */
  | {
      kind: "crew-run";
      id: string;
      createdAt: string;
      run: CrewRunHere;
      /** Its task was taken again since (`crewCardTasks`): its card offers none of the task's presses. */
      takenAgain?: true;
    }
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
  /** HQ's answer to why its Mate has not begun it; absent: it is up next. */
  readonly stands?: Says;
}

/** What became of a crew task, as its answer's card says it at its foot (`crew.seam`). */
export interface CrewTaskOutcome {
  readonly id: string;
  readonly seam: CrewSeam;
  readonly words: string;
  readonly untitled: boolean;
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
  /** A crewmate's ask under an answer: a line with no surface of its own, so a phone keeps it too. */
  | "errand-after-words"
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
  /** What the crew told its crewmate in the middle of its turn: the crew's line, never the person's. */
  | {
      readonly kind: "crew";
      readonly key: string;
      readonly at: string;
      readonly card: CrewCard;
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
