/** Words and action targets for the web's Needs you rows. */
import { ASK_TO_MERGE, REVIEW_LABEL, mateStartQuestion } from "@t3tools/client-runtime/zerops";
import { crewPossessive } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { BoardWait, NeedsYouStand } from "@t3tools/client-runtime/data";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";
import {
  NEED_WORDS,
  NEEDS_YOU_WORD,
  workNeedWord,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { workLine } from "@t3tools/client-runtime/zerops/work/workLadder";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";

export type WaitingKind = "plan" | "question" | "failed" | "change" | "sign-in";

/** A Mate's change that waits for the viewer's review: the review's own target. */
export interface WaitingChange {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  /** The current Work title and standing as the Mate's row says them. */
  readonly line?: string | undefined;
  /**
   * HQ offers the person Ask to merge:
   * what waits on them is their ask to merge, never a review.
   */
  readonly ask?: true | undefined;
  /** What HQ's Work ask needs of the person on it (`workNeedWord`). */
  readonly need?: HqWorkAsk["kind"] | undefined;
  /**
   * Two or more of its Mate's changes the person reviews themselves, in the order reviewing them
   * together goes through (`reviewQueueOrder`): its Review steps through every one.
   */
  readonly queue?:
    | ReadonlyArray<{ readonly repository: string; readonly number: number }>
    | undefined;
}

interface WaitingReviewCounts {
  readonly drafts: number;
  readonly changes: number;
}

export interface WaitingMate {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  /** The shape its person picked, else its tint's own (`mateShapeOf`). */
  readonly shape: MateShapeId;
  readonly face: MateMarkState;
  readonly kind: WaitingKind;
  /** Its words for it: the question, the plan, the error, the change's title, the sign-in. */
  readonly text?: string | undefined;
  readonly startQuestion?: true;
  /** The Drafts and accepted changes waiting for the viewer's review. */
  readonly reviewCounts?: WaitingReviewCounts | undefined;
  /** Where its conversation is, for the list to answer it in place. */
  readonly environmentId?: string | undefined;
  readonly threadId?: string | undefined;
  /** Its change waiting for review, where that is what waits. */
  readonly change?: WaitingChange | undefined;
  /** When its conversation last moved (`ZeropsAgentActivity.at`): a new ask is a new revision. */
  readonly at?: string | undefined;
}

/** A release the viewer pressed that did not reach production: it asks them to release again. */
export interface WaitingRelease {
  readonly groupId: string;
  readonly name: string;
  /** The version that failed. */
  readonly tag: string;
}

/** Who on a Mate's crew needs the viewer, as its face shows it. */
export interface WaitingCrewmate {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  /** Its chat, where what it asks stands; `null` before its first turn. */
  readonly threadId: string | null;
}

/**
 * What a crewmate of the viewer's own Mate needs from them, as the crew's digest says it: a row of
 * the crew's own *Needs you* list (its kind, an open vocabulary: `question`, `plan`,
 * `conflict`…), its chat asking with no such row, or a finished task for the viewer to review and
 * add to the Mate's code.
 */
export type WaitingCrewNeed =
  | { readonly kind: "row"; readonly rowId: string; readonly row: string }
  | { readonly kind: "chat"; readonly turnId?: string }
  | { readonly kind: "ready"; readonly taskId: string };

export interface WaitingCrew {
  /** The Mate whose crew it is. */
  readonly projectId: string;
  readonly mateName: string;
  readonly environmentId?: string | undefined;
  readonly crewmate: WaitingCrewmate;
  readonly need: WaitingCrewNeed;
}

/** An automated Mate's task that waits for a person's answer (HQ's `task.waiting`). */
export interface WaitingTask {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly environmentId?: string | undefined;
  readonly taskId: string;
  readonly title: string;
  /** Where it came from, where its question was asked; none for a schedule's. */
  readonly url: string | null;
  /** When it last asked (`HqNavigationMateTask.askedAt`): a new question is a new revision. */
  readonly askedAt?: string | undefined;
  /**
   * The viewer put it on the Board from a chat: they answer it on their own card there (or on the
   * Board), not in the pool Mate's conversation.
   */
  readonly put?: true | undefined;
}

/** Where the waiting work stands, as Needs you carries it (`NeedsYouStand`); none for a chat. */
export type WaitingItem = { readonly stand?: NeedsYouStand | undefined } & (
  | { readonly kind: WaitingKind; readonly key: string; readonly mate: WaitingMate }
  | { readonly kind: "crew"; readonly key: string; readonly crew: WaitingCrew }
  | { readonly kind: "task"; readonly key: string; readonly task: WaitingTask }
  | { readonly kind: "work"; readonly key: string; readonly change: WaitingChange }
  /**
   * A task the viewer put on a Board whose automated Mate asks them, as HQ says it (`asksYou`),
   * where no Mate row of theirs carries it: answered on the Board.
   */
  | { readonly kind: "asked"; readonly key: string; readonly board: BoardWait }
  /**
   * A held task the viewer put whose need broke (`heldBroken`): it waits on them to drop that need
   * or stop it, on the Board.
   */
  | { readonly kind: "held"; readonly key: string; readonly board: BoardWait }
  | { readonly kind: "release"; readonly key: string; readonly release: WaitingRelease }
);

/** What waits in a Mate's own conversation: its plan, question, error, changes or sign-in. */
export type WaitingMateItem = Extract<WaitingItem, { readonly mate: WaitingMate }>;

export function isMateWait(item: WaitingItem): item is WaitingMateItem {
  return "mate" in item;
}

/** The Mate an item is about; none for a release or a Board's task. */
export function waitingProjectId(item: WaitingItem): string | undefined {
  switch (item.kind) {
    case "release":
    case "work":
    case "asked":
    case "held":
      return undefined;
    case "crew":
      return item.crew.projectId;
    case "task":
      return item.task.projectId;
    default:
      return item.mate.projectId;
  }
}

/** The project an item names itself, with no Mate between: a release's, a Board task's. */
export function waitingGroupId(item: WaitingItem): string | undefined {
  switch (item.kind) {
    case "release":
      return item.release.groupId;
    case "asked":
    case "held":
      return item.board.appId;
    case "work":
      return item.change.groupId;
    default:
      return undefined;
  }
}

/** The Needs you row drawn for an owner's conversation question. */
export function waitingKindOf(kind: ThreadStatusKind | undefined): "failed" | "plan" | "question" {
  if (kind === "failed") return "failed";
  return kind === "planReady" ? "plan" : "question";
}

/** The words for Drafts and accepted changes in an existing review wait. */
export function reviewWork(counts: WaitingReviewCounts | undefined): {
  readonly words: string;
  readonly single: boolean;
} {
  const { drafts, changes } = counts ?? { drafts: 0, changes: 1 };
  if (drafts + changes === 1) {
    return { words: drafts === 1 ? "draft" : "change", single: true };
  }
  const parts = [];
  if (drafts > 0) parts.push(`${String(drafts)} ${drafts === 1 ? "draft" : "drafts"}`);
  if (changes > 0) parts.push(`${String(changes)} ${changes === 1 ? "change" : "changes"}`);
  return { words: parts.join(" and "), single: false };
}

/** What waits, in its leading words: the menu's line, a card's and a page's say these first. */
export function waitingPhrase(item: WaitingItem): string {
  if (item.kind === "release") return `Release ${item.release.name} again`;
  if (item.kind === "task") return `Answer ${item.task.name}`;
  if (item.kind === "asked") return `Answer ${crewPossessive(item.board.appName)} task`;
  if (item.kind === "held") return `Unblock ${crewPossessive(item.board.appName)} task`;
  if (item.kind === "work") return `${changeNeedWord(item)} ${item.change.title}`;
  if (item.kind === "crew") {
    const { crewmate, need } = item.crew;
    if (need.kind === "ready") return `Accept ${crewPossessive(crewmate.name)} work`;
    if (need.kind === "chat" || need.row === "question") return `Answer ${crewmate.name}`;
    return need.row === "plan"
      ? `Accept ${crewPossessive(crewmate.name)} plan`
      : `Help ${crewmate.name}`;
  }
  const { name, reviewCounts } = item.mate;
  switch (item.kind) {
    case "plan":
      return `Accept ${name}'s plan`;
    case "change": {
      const work = reviewWork(reviewCounts);
      // Several Drafts and changes each need their own act: the line counts them, each row says it.
      return work.single
        ? `${changeNeedWord(item)} ${name}'s ${work.words}`
        : `${work.words} from ${name}`;
    }
    case "failed":
      return `Help ${name}`;
    case "question":
      return (
        mateStartQuestion(item.mate.startQuestion === true ? "start" : undefined, false, name)
          ?.title ?? `Answer ${name}`
      );
    case "sign-in":
      return `Sign ${name} in`;
  }
}

/** The press a Mate's wait offers on the overview's card, by its kind: it opens where it is met. */
export const WAIT_LABELS = {
  change: REVIEW_LABEL,
  plan: "See plan",
  question: "Answer",
  failed: "Ask to fix it",
  "sign-in": "Sign in",
} as const satisfies Record<WaitingMateItem["kind"], string>;

export type WaitLabel = (typeof WAIT_LABELS)[WaitingMateItem["kind"]] | typeof ASK_TO_MERGE;

/**
 * A Mate's wait's press for the person looking: its kind's (`WAIT_LABELS`), and *Ask to merge* for
 * a change of an application they cannot merge in — it waits on their ask, never on their review.
 */
export function waitLabel(item: WaitingMateItem): WaitLabel {
  return item.kind === "change" && item.mate.change?.ask === true
    ? ASK_TO_MERGE
    : WAIT_LABELS[item.kind];
}

/** The act a change waits for (`NEED_WORDS`), or *Ask to merge* from one who cannot merge it. */
function changeNeedWord(item: WaitingItem): string {
  const change =
    item.kind === "work" ? item.change : isMateWait(item) ? item.mate.change : undefined;
  return change?.ask === true ? ASK_TO_MERGE : needsYouRow(item).word;
}

/** The row's line: the first two things, and how many more wait. */
export function waitingSummary(items: ReadonlyArray<WaitingItem>): {
  readonly words: string;
  readonly more: number;
} {
  const shown = items.slice(0, 2);
  return { words: shown.map(waitingPhrase).join(" · "), more: items.length - shown.length };
}

/**
 * What a bare count of the waiting things says it counts — its accessible name, and the line its
 * tooltip carries under its name (`NEEDS_YOU_WORD`) — so a number never stands without its noun.
 */
export function waitingCountWords(
  items: ReadonlyArray<WaitingItem>,
  count: number,
): {
  readonly label: string;
  readonly line: string;
} {
  const { words, more } = waitingSummary(items);
  return {
    label: `${NEEDS_YOU_WORD}, ${String(count)}: ${words}${more > 0 ? `, ${String(more)} more` : ""}`,
    line: `${words}${more > 0 ? ` · ${String(more)} more` : ""}`,
  };
}

/** Where a Needs-you row goes: the conversation it waits in, the Board, the crew, its sheet. */
export type NeedsYouOpens = "conversation" | "board" | "crew" | "change" | "release";

/** What a Needs-you row's press does, in one sentence (its tooltip). */
export const NEEDS_YOU_OPENS_WORDS = {
  conversation: "Show it in the conversation",
  board: "Show it on the Board",
  crew: "Show it in the crew",
  change: "Open the change",
  release: "Open the release",
} as const satisfies Record<NeedsYouOpens, string>;

/** A Needs-you row's five-stop line: lit where its work stands, in the attention or failed ink. */
export interface NeedsYouLine {
  readonly stops: ReadonlyArray<string>;
  readonly at: number;
  readonly tone: "warning" | "danger";
}

/**
 * One row of Needs you, as the list draws it after its lead: the work's title, its line where
 * there is work, the one act it needs (`NEED_WORDS`), and where its press goes.
 */
export interface NeedsYouRow {
  readonly title: string;
  readonly line: NeedsYouLine | null;
  readonly word: string;
  readonly opens: NeedsYouOpens;
}

const lineOf = (stand: NeedsYouStand | undefined): NeedsYouLine | null => {
  if (stand === undefined) return null;
  const { stops, at } = workLine(stand.state, stand.goesLive);
  return { stops: stops.map((stop) => stop.name), at, tone: "warning" };
};

/** What a crewmate's need asks of the person: an answer, an accept, else a fix. */
function crewNeedWord(need: WaitingCrewNeed): string {
  if (need.kind === "ready") return NEED_WORDS.accept;
  if (need.kind === "chat" || need.row === "question") return NEED_WORDS.answer;
  return ["plan", "ready-to-land", "landing-wait", "review-wait"].includes(need.row)
    ? NEED_WORDS.accept
    : NEED_WORDS.fix;
}

/** A Needs-you item as its row says it (`NeedsYouRow`). */
export function needsYouRow(item: WaitingItem): NeedsYouRow {
  const line = lineOf(item.stand);
  switch (item.kind) {
    case "release": {
      // The merged work did not go live: its line stops at Merged, in the failed ink.
      const { stops, at } = workLine("merged", true);
      return {
        title: `${item.release.name} ${item.release.tag}`,
        line: { stops: stops.map((stop) => stop.name), at, tone: "danger" },
        word: NEED_WORDS.releaseAgain,
        opens: "release",
      };
    }
    case "work":
      return {
        title: item.change.title,
        line,
        word: workNeedWord(item.change.need ?? "accept"),
        opens: "change",
      };
    case "task":
      return { title: item.task.title, line, word: NEED_WORDS.answer, opens: "conversation" };
    case "asked":
      return { title: item.board.title, line, word: NEED_WORDS.answer, opens: "board" };
    case "held":
      return { title: item.board.title, line, word: NEED_WORDS.fix, opens: "board" };
    case "crew":
      return {
        title: item.crew.crewmate.name,
        line,
        word: crewNeedWord(item.crew.need),
        opens: "crew",
      };
    case "change":
      return {
        title: item.mate.change?.title ?? item.mate.text ?? item.mate.name,
        line,
        word: workNeedWord(item.mate.change?.need ?? "accept"),
        opens: "conversation",
      };
    case "plan":
      return {
        title: item.mate.text ?? item.mate.name,
        line,
        word: NEED_WORDS.accept,
        opens: "conversation",
      };
    case "question":
      return {
        title: item.mate.text ?? item.mate.name,
        line,
        word: NEED_WORDS.answer,
        opens: "conversation",
      };
    case "failed":
      return {
        title: item.mate.text ?? item.mate.name,
        line,
        word: NEED_WORDS.fix,
        opens: "conversation",
      };
    case "sign-in":
      return {
        title: item.mate.text ?? item.mate.name,
        line: null,
        word: NEED_WORDS.signIn,
        opens: "conversation",
      };
  }
}
