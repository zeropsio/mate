/** Words and action targets for the web's Needs you rows. */
import {
  changesCountWords,
  changePressWords,
  ASK_TO_MERGE,
  REVIEW_LABEL,
  REVIEW_RELEASE_LABEL,
  mateStartQuestion,
} from "@t3tools/client-runtime/zerops";
import { crewPossessive } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { BoardWait } from "@t3tools/client-runtime/data";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";
import { WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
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

/** A project whose next release is offered: what is on its stage, not yet in production. */
export interface WaitingRelease {
  readonly changeCount?: number | undefined;
  readonly groupId: string;
  readonly name: string;
  readonly action?: "release" | "put-live" | "failed";
  /** How many changes the release would carry; unknown where HQ did not count. */
  readonly ahead: number | undefined;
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
 * the crew's own *Waiting on you* list (its kind, an open vocabulary: `question`, `plan`,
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

export type WaitingItem =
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
  | { readonly kind: "release"; readonly key: string; readonly release: WaitingRelease };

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

/** The quiet line under what needs the viewer: what runs for them, and what they got today. */
export interface NeedsYouCounts {
  /** Their own Mates' chats at work now, and their crewmates at work. */
  readonly running: number;
  /** Their own Mates' turns finished since the day began. */
  readonly doneToday: number;
}

/** Heading words for a Work ask admitted by Needs you. */
export function workAskLabel(kind: HqWorkAsk["kind"], mateName: string): string {
  switch (kind) {
    case "fix":
      return WORK_PRESS_WORDS.fix(mateName);
    case "retry":
      return WORK_PRESS_WORDS.retry(mateName);
    case "reconnect":
      return "Reconnect";
    case "answer":
      return "Answer";
    case "broken-need":
      return "Review";
    default:
      return changePressWords(kind, { mateName }).label;
  }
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
  if (item.kind === "release") return `${waitLabel(item)} ${item.release.name}`;
  if (item.kind === "task") return `Answer ${item.task.name}`;
  if (item.kind === "asked") return `Answer ${crewPossessive(item.board.appName)} task`;
  if (item.kind === "held") return `Unblock ${crewPossessive(item.board.appName)} task`;
  if (item.kind === "work") return `${waitLabel(item)} ${item.change.title}`;
  if (item.kind === "crew") {
    const { crewmate, need } = item.crew;
    if (need.kind === "ready") return `Review ${crewPossessive(crewmate.name)} work`;
    if (need.kind === "chat" || need.row === "question") return `Answer ${crewmate.name}`;
    return need.row === "plan"
      ? `See ${crewPossessive(crewmate.name)} plan`
      : `Help ${crewmate.name}`;
  }
  const { name, reviewCounts } = item.mate;
  switch (item.kind) {
    case "plan":
      return `Approve ${name}'s plan`;
    case "change":
      return `${waitLabel(item)} ${name}'s ${reviewWork(reviewCounts).words}`;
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

/** What the Needs you row says under a Mate's name. */
export function mateWaitLine(item: WaitingMateItem): string | undefined {
  if (item.kind !== "change") return item.mate.text;
  if (item.mate.change?.line !== undefined) return item.mate.change.line;
  const work = reviewWork(item.mate.reviewCounts);
  return work.single ? item.mate.text : `${work.words} waiting for you`;
}

/** The one verb a wait offers, by its kind, on every surface that offers one. */
export const WAIT_LABELS = {
  change: REVIEW_LABEL,
  plan: "See plan",
  question: "Answer",
  failed: "Ask to fix it",
  release: REVIEW_RELEASE_LABEL,
  "sign-in": "Sign in",
  task: "Answer",
  asked: "Answer",
  held: "Open Board",
  work: REVIEW_LABEL,
  crew: "Open",
} as const satisfies Record<WaitingItem["kind"], string>;

export type WaitLabel =
  | (typeof WAIT_LABELS)[WaitingItem["kind"]]
  | typeof ASK_TO_MERGE
  | typeof REVIEW_LABEL
  | "Put it live";

/**
 * A wait's verb for the person looking: its kind's (`WAIT_LABELS`), and *Ask to merge* for a
 * change of an application they cannot merge in — it waits on their ask, never on their review.
 * A crewmate's question is answered, its finished work reviewed, the rest opened in its crew.
 */
export function waitLabel(item: WaitingItem): WaitLabel {
  if (item.kind === "crew") {
    const { need } = item.crew;
    if (need.kind === "ready") return REVIEW_LABEL;
    if (need.kind === "chat" || need.row === "question") return WAIT_LABELS.question;
    return need.row === "plan" ? WAIT_LABELS.plan : WAIT_LABELS.crew;
  }
  if (item.kind === "release" && item.release.action === "put-live") return "Put it live";
  const change =
    item.kind === "work" ? item.change : item.kind === "change" ? item.mate.change : undefined;
  return change?.ask === true ? ASK_TO_MERGE : WAIT_LABELS[item.kind];
}

/** The row's line: the first two things, and how many more wait. */
export function waitingSummary(items: ReadonlyArray<WaitingItem>): {
  readonly words: string;
  readonly more: number;
} {
  const shown = items.slice(0, 2);
  return { words: shown.map(waitingPhrase).join(" · "), more: items.length - shown.length };
}

/** The list's name, wherever it is named: its title, its count's tooltip. */
export const NEEDS_YOU_TITLE = "Needs you";

/** What the list holds, under its title. */
export const NEEDS_YOU_LINE = "Everything waiting on you, from every conversation and the crew";

/** The quiet line under the list: what runs for the person, and what they got today. */
export function needsYouCountsLine(counts: NeedsYouCounts): string {
  return `Running ${String(counts.running)} · Done today ${String(counts.doneToday)}`;
}

/** The press, and the field it opens, that steers what waits with a message. */
export const tellMateLabel = (name: string): string => `Tell ${name}…`;

/** An automated Mate's task, under its name: what it is on, waiting for an answer. */
export const needsYouTaskLine = (title: string): string => `${title} · waiting for your answer`;

/** A held task of the person's, under its project's name: one of the tasks it needs broke. */
export const needsYouHeldLine = (title: string): string => `${title} · a task it needs broke`;

/** A crewmate's finished work, under its name, and whether a review already passed it. */
export const needsYouReadyLine = (title: string, reviewed: boolean): string =>
  reviewed ? `${title} · ready, reviewed` : `${title} · ready for your review`;

/** Whose crew a crewmate is on, beside its name. */
export const needsYouCrewOf = (mateName: string): string => `${crewPossessive(mateName)} crew`;

/** What a crewmate needs, under its name, before its crew is read: its digest's kind in words. */
export function needsYouCrewLine(need: WaitingCrewNeed): string {
  if (need.kind === "ready") return "Its work is ready";
  if (need.kind === "chat" || need.row === "question") return "It asks you something.";
  return need.row === "plan" ? "The lead has a plan." : "Needs you.";
}

/**
 * What a bare count of the waiting things says it counts — its accessible name, and the line its
 * tooltip carries under its name (`NEEDS_YOU_TITLE`) — so a number never stands without its noun.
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
    label: `${NEEDS_YOU_TITLE}, ${String(count)}: ${words}${more > 0 ? `, ${String(more)} more` : ""}`,
    line: `${words}${more > 0 ? ` · ${String(more)} more` : ""}`,
  };
}

/** An item's title in the list: the Mate's name, or the release in a sentence. */
export function waitingTitle(item: WaitingItem): string {
  switch (item.kind) {
    case "release":
      return item.release.action === "failed"
        ? `${item.release.name} release failed`
        : `${item.release.name} is ready to release`;
    case "crew":
      return item.crew.crewmate.name;
    case "task":
      return item.task.name;
    case "work":
      return item.change.title;
    case "asked":
    case "held":
      return item.board.appName;
    default:
      return item.mate.name;
  }
}

export function releaseWaitingLine(release: WaitingRelease): string {
  if (release.action === "failed") return "The release did not reach production.";
  const { ahead } = release;
  if (ahead === undefined || ahead <= 0) return "What is on stage is not in production yet.";
  if (release.changeCount !== undefined)
    return `${changesCountWords(ahead, false, release.changeCount)} waiting for production.`;
  return `${String(ahead)} change${ahead === 1 ? " is" : "s are"} on stage, not yet in production.`;
}
