/**
 * What needs the viewer, one list, and its one unit: one thing to act on — a Mate's plan to
 * approve, a question to answer, a Mate of theirs stopped on an error, a Mate's changes to review,
 * its agent's sign-in only the viewer can make, a crewmate's question or finished work, an
 * automated Mate's task waiting for an answer from the Mate's owner or the person who put it on the
 * Board, a task of theirs whose need broke, a task they took that their Mate answered — in the menu's order, then every project whose release
 * is offered, less what the viewer set aside until it changes (`snoozeOf`). One decision makes it (`needsYou`); every surface that
 * counts or says what
 * waits reads this list and these words: the menu's badge, its Needs you list and the rail, the
 * overview's tab, a project's card and page.
 */
import {
  askingStanding,
  changePressWords,
  changesCountWords,
  changeWaitsOnViewer,
  displayChangeTitle,
  mateLineWords,
  mostUrgentStanding,
  REVIEW_LABEL,
  REVIEW_RELEASE_LABEL,
  mateStartQuestion,
  standingBroke,
} from "@t3tools/client-runtime/zerops";
import {
  readerMove,
  standingRow,
  type ReaderMove,
} from "@t3tools/client-runtime/zerops/standingTable";
import { crewPossessive } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  MATE_SHAPE_OF_TINT,
  type MateMarkState,
  type MateShapeId,
  type MateTintId,
} from "@t3tools/shared/brand";
import type { BoardWait } from "@t3tools/client-runtime/data";
import { nextOnItsMate } from "@t3tools/shared/hqIntake";
import type { HqNavigationChange, HqNavigationTakenTask } from "@t3tools/shared/hqStream";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";

import { mateFaceOf, menuFaceOf, type ZeropsAgentActivity } from "~/zerops/agentActivity";
import { crewFaces } from "~/zerops/crew/crewDigest";
import { putLiveHoldsRelease } from "~/zerops/putLive.logic";
import { reviewQueueOrder } from "~/zerops/reviewQueue.logic";
import { answeredByItsMate, MARK_DONE_WORDS, taskInHand } from "~/zerops/taskStatus";

export type WaitingKind = "plan" | "question" | "failed" | "change" | "sign-in";

/** A Mate's change that waits for the viewer's review: the review's own target. */
export interface WaitingChange {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  /** Its press's button word (`WAIT_PRESS`). */
  readonly press?: string | undefined;
  /** Its press's full words, where the button word shortens them. */
  readonly pressWords?: string | undefined;
  /** Its head as HQ last said it: a push is a new revision of the change (`snoozeOf`). */
  readonly head?: string | undefined;
  /**
   * Two or more of its Mate's changes the person reviews themselves, in the order reviewing them
   * together goes through (`reviewQueueOrder`): its Review steps through every one.
   */
  readonly queue?:
    | ReadonlyArray<{ readonly repository: string; readonly number: number }>
    | undefined;
}

/** A Draft, or a change accepted from one. */
type WaitingWork = "draft" | "change";

/**
 * A Mate's changes waiting for the viewer, as its menu line says them (`mateReviewWait`): the one
 * change it names, its words and its press.
 */
export interface WaitingReview {
  /** The menu line's words for it (`mateLineWords`): a failure's reason before its title. */
  readonly line: string;
  readonly work: WaitingWork;
  /** It, as its press opens it. */
  readonly change: WaitingChange;
}

export interface WaitingMate {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  /** The shape its person picked, else its tint's own (`mateShapeOf`). */
  readonly shape: MateShapeId;
  readonly face: MateMarkState;
  readonly kind: WaitingKind;
  /** Its words for it: the question, the plan, the error, its menu line's, the sign-in. */
  readonly text?: string | undefined;
  readonly startQuestion?: true;
  /** What its change waiting for the viewer is. */
  readonly work?: WaitingWork | undefined;
  /** The conversation and turn where its ask stands. */
  readonly environmentId?: string | undefined;
  readonly threadId?: string | undefined;
  readonly turnId?: string | undefined;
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
  /** HQ names the viewer as the recipient of this task's question. */
  readonly answer?: BoardWait | undefined;
  readonly threadId?: string | undefined;
  readonly turnId?: string | undefined;
}

/**
 * A task the viewer took into their own Mate that it answered without a change
 * (`answeredByItsMate`): it waits on their Mark done, on the Board's box and in Work as here.
 */
export interface WaitingAnswered {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  /** The application whose Board holds it: its Mark done writes there. */
  readonly appId: string;
  readonly taskId: string;
  readonly title: string;
}

type WaitingEntry =
  | {
      [Kind in WaitingKind]: {
        readonly kind: Kind;
        readonly key: string;
        readonly mate: WaitingMate;
      };
    }[WaitingKind]
  | { readonly kind: "crew"; readonly key: string; readonly crew: WaitingCrew }
  | { readonly kind: "task"; readonly key: string; readonly task: WaitingTask }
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
  | { readonly kind: "answered"; readonly key: string; readonly task: WaitingAnswered }
  | { readonly kind: "release"; readonly key: string; readonly release: WaitingRelease };

export interface AskConversation {
  readonly projectId: string;
  readonly environmentId?: string | undefined;
  readonly threadId?: string | undefined;
  readonly turnId?: string | undefined;
}

export type AskAction =
  | {
      readonly kind: "press";
      /** Its button: one or two words. */
      readonly label: string;
      /** Its full words where the button shortens them: the button's tooltip and name. */
      readonly words?: string | undefined;
      readonly held?: BoardWait | undefined;
    }
  | { readonly kind: "answer"; readonly label: "Send"; readonly wait: BoardWait }
  | { readonly kind: "conversation"; readonly label: string; readonly target: AskConversation }
  | { readonly kind: "door"; readonly label: string };

export type WaitingItem = WaitingEntry & { readonly act: AskAction };

type AskEvidence =
  | { readonly kind: "question" | "plan" | "failed"; readonly mate: AskConversation }
  | {
      readonly kind: "change";
      readonly change?: Pick<WaitingChange, "press" | "pressWords"> | undefined;
    }
  | { readonly kind: "sign-in" }
  | { readonly kind: "release" }
  | {
      readonly kind: "task";
      readonly task: AskConversation & { readonly answer?: BoardWait | undefined };
    }
  | { readonly kind: "asked" | "held"; readonly board: BoardWait }
  | { readonly kind: "answered" }
  | { readonly kind: "crew"; readonly crew: Pick<WaitingCrew, "need"> };

/** The one way out of an ask, from the evidence that names its recipient. */
export function askAct(ask: AskEvidence): AskAction {
  switch (ask.kind) {
    case "question":
      return { kind: "conversation", label: "Open the question", target: ask.mate };
    case "plan":
      return { kind: "conversation", label: "See plan", target: ask.mate };
    case "failed":
      return { kind: "conversation", label: "Open the error", target: ask.mate };
    case "task":
      return ask.task.answer === undefined
        ? { kind: "conversation", label: "Open the question", target: ask.task }
        : { kind: "answer", label: "Send", wait: ask.task.answer };
    case "asked":
      return { kind: "answer", label: "Send", wait: ask.board };
    case "held":
      return { kind: "press", label: "Stop the task", held: ask.board };
    case "answered":
      return { kind: "press", label: MARK_DONE_WORDS };
    case "change":
      return {
        kind: "press",
        label: ask.change?.press ?? REVIEW_LABEL,
        ...(ask.change?.pressWords === undefined ? {} : { words: ask.change.pressWords }),
      };
    case "release":
      return { kind: "press", label: REVIEW_RELEASE_LABEL };
    case "sign-in":
      return { kind: "door", label: "Sign in" };
    case "crew": {
      const { need } = ask.crew;
      return {
        kind: "door",
        label:
          need.kind === "ready"
            ? REVIEW_LABEL
            : need.kind === "row" && need.row === "plan"
              ? "See plan"
              : "Open",
      };
    }
  }
}

export function waitingItem<Entry extends WaitingEntry>(
  entry: Entry,
): Entry & { readonly act: AskAction } {
  switch (entry.kind) {
    case "change":
      return { ...entry, act: askAct({ kind: "change", change: entry.mate.change }) };
    case "question":
    case "plan":
    case "failed":
      return { ...entry, act: askAct({ kind: entry.kind, mate: entry.mate }) };
    default:
      return { ...entry, act: askAct(entry) };
  }
}

/** What waits in a Mate's own conversation: its plan, question, error, changes or sign-in. */
export type WaitingMateItem = Extract<WaitingItem, { readonly mate: WaitingMate }>;

export function isMateWait(item: WaitingItem): item is WaitingMateItem {
  return "mate" in item;
}

/** The Mate an item is about; none for a release or a Board's task. */
export function waitingProjectId(item: WaitingItem): string | undefined {
  switch (item.kind) {
    case "release":
    case "asked":
    case "held":
      return undefined;
    case "crew":
      return item.crew.projectId;
    case "task":
    case "answered":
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
    default:
      return undefined;
  }
}

/**
 * What a Mate waiting on the viewer waits for, by the one resolver's kind (R5): asking comes
 * before its change, since the change waits on the answer. The one order: the waiting list and the
 * project card's lift (`cardMateReading`) both read it.
 */
export function waitingKindOf(input: {
  readonly activityKind: ThreadStatusKind | undefined;
  readonly reviewWaits: boolean;
}): WaitingKind {
  if (input.activityKind === "failed") return "failed";
  if (input.activityKind === "planReady") return "plan";
  if (input.activityKind === "input" || input.activityKind === "approval") return "question";
  return input.reviewWaits ? "change" : "question";
}

/**
 * Whether a project's next release is offered — the one gate every surface asks: the flow's gate
 * allows it, or the review would check a refused branch again for a reader HQ allows to release.
 * Put it live already owns the first release of the production it is making.
 */
export function releaseOffered(input: {
  readonly allowed: boolean | undefined;
  readonly recheck?: boolean | undefined;
  readonly mayRelease: boolean | undefined;
  readonly putLive: Parameters<typeof putLiveHoldsRelease>[0];
}): boolean {
  return (
    input.mayRelease === true &&
    (input.allowed === true || input.recheck === true) &&
    !putLiveHoldsRelease(input.putLive)
  );
}

/** What of a Mate's row activity says whether, and how, it waits on the viewer. */
export type NeedsYouActivity = Pick<
  ZeropsAgentActivity,
  | "threadId"
  | "kind"
  | "face"
  | "snippet"
  | "pausedUntil"
  | "remembered"
  | "usageLimited"
  | "errorLine"
  | "question"
  | "asksFor"
> &
  /** The turn where it asks and when its conversation moved (`snoozeOf`). */
  Partial<Pick<ZeropsAgentActivity, "at" | "turnId">>;

/**
 * One of the viewer's listed Mates, as the data layer answers for it: what its row reads, what HQ
 * says of whom it waits on, its changes for the viewer's review, its crew and its task.
 */
export interface NeedsYouMate {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly environmentId?: string | undefined;
  /** Its socket is up. */
  readonly connected: boolean;
  /** It waits on the viewer, as HQ says it (`waitsOnViewer`): another's Mate waits on its owner. */
  readonly mine: boolean;
  /** What its row reads (`useMateRowActivity`): HQ's word, or its socket's. */
  readonly activity: NeedsYouActivity | undefined;
  /** Its agent's sign-in, where it waits on the viewer (`useSignInWaits`): its composer's words. */
  readonly signIn?: string | undefined;
  /** Its changes waiting for the viewer, when any wait (`mateReviewWait`). */
  readonly review?: WaitingReview | undefined;
  /** Its applied crew as HQ last told of it; `current` while that is HQ's word of now. */
  readonly crew?:
    | {
        readonly digest: CrewDigest;
        readonly current: boolean;
        /** Whether a ready task's review is the viewer's to open (`crewTaskReviewable`). */
        readonly reviewable: (taskId: string) => boolean;
      }
    | undefined;
  /** The application it works in (its group): where the tasks taken into it are on the Board. */
  readonly appId?: string | undefined;
  /** The tasks its person took into it, as HQ's navigation says them (`taken`); none: it holds none. */
  readonly taken?:
    | ReadonlyArray<Pick<HqNavigationTakenTask, "id" | "title" | "startedAt" | "changes">>
    | undefined;
  /** The task an automated Mate is on (HQ's `task`); none for another Mate or a free one. */
  readonly task?:
    | {
        readonly id: string;
        readonly title: string;
        readonly url: string | null;
        readonly waiting?: true | undefined;
        readonly askedAt?: string | undefined;
      }
    | null
    | undefined;
  /** Its attention (`matesAttention`): how many of its chats work, and its finished turns. */
  readonly attention?:
    | {
        readonly live: boolean;
        readonly working: number;
        readonly results: ReadonlyArray<{ readonly completedAt: string }>;
      }
    | undefined;
}

/** The quiet line under what needs the viewer: what runs for them, and what they got today. */
export interface NeedsYouCounts {
  /** Their own Mates' chats at work now, and their crewmates at work. */
  readonly running: number;
  /** Their own Mates' turns finished since the day began. */
  readonly doneToday: number;
}

/**
 * A change's next move as the button on what waits for the viewer: one or two words, whatever
 * HQ's press says in full ("Ask Dove to merge main into it" is Update); the full words are its
 * tooltip. A conflict's reason stays in its line.
 */
const WAIT_PRESS = {
  accept: "Accept",
  "accept-merge": "Accept",
  "try-again": "Try again",
  stop: "Stop",
  rebuild: "Recheck",
  merge: "Merge",
  ask: "Ask",
  "take-back": "Take back",
  "ask-mate": "Update",
} as const satisfies Record<ReaderMove, string>;

/**
 * A Mate's changes waiting for the viewer, said as its menu line says them: the change its line
 * names (`askingStanding`), in its words (`mateLineWords`), opened by its own next move — or, where
 * it broke, by Review, which shows why — never a count of the others. The rest wait in its review
 * queue. With nothing its line can name, the first waiting change by its title.
 */
export function mateReviewWait(input: {
  /** The Mate's changes as its menu line reads them (`applicationChangeStandings`). */
  readonly changes: ReadonlyArray<HqNavigationChange>;
  readonly groupId: string;
  readonly viewer: string | undefined;
  /** The Mate's name, which a press that asks it says. */
  readonly mateName: string;
}): WaitingReview | undefined {
  const { changes, groupId } = input;
  const waiting = changes.filter(changeWaitsOnViewer);
  if (waiting.length === 0) return undefined;
  const standing = askingStanding(mostUrgentStanding(changes));
  const named =
    (standing === undefined
      ? undefined
      : changes.find(({ repo, number }) => repo === standing.repo && number === standing.number)) ??
    waiting[0]!;
  const row = standingRow(named);
  const move =
    standing !== undefined && standingBroke(standing) ? undefined : readerMove(named, input.viewer);
  const queue = reviewQueueOrder(
    waiting
      .filter((change) => (standingRow(change)?.presses.length ?? 0) > 0)
      .map((change) => ({
        target: {
          kind: "change" as const,
          groupId,
          repository: change.repo,
          number: change.number,
        },
        baseNumber: change.base?.number,
      })),
  );
  return {
    line: standing === undefined ? displayChangeTitle(named) : mateLineWords(standing),
    work: row?.workKind ?? "change",
    change: {
      groupId,
      repository: named.repo,
      number: named.number,
      title: displayChangeTitle(named),
      ...(move === undefined ? {} : pressOf(move, input.mateName)),
      ...(queue.length > 1 ? { queue } : {}),
    },
  };
}

function pressOf(move: ReaderMove, mateName: string): Pick<WaitingChange, "press" | "pressWords"> {
  const press = WAIT_PRESS[move];
  const words = changePressWords(move, { mateName }).label;
  return words === press ? { press } : { press, pressWords: words };
}

/** What waits in a Mate's own conversation — asking, stopped, its changes, its sign-in — if any. */
function conversationWait(mate: NeedsYouMate): WaitingMate | undefined {
  const where = {
    projectId: mate.projectId,
    name: mate.name,
    tint: mate.tint,
    shape: mate.shape,
    ...(mate.environmentId === undefined ? {} : { environmentId: mate.environmentId }),
  };
  // Nothing else of it moves before its agent is signed in: that is what waits.
  if (mate.signIn !== undefined)
    return { ...where, face: "needs", kind: "sign-in", text: mate.signIn };
  const { activity, mine, review } = mate;
  const reviewWaits = review !== undefined;
  // The face its row wears (`mateFaceOf`): asking, or its change waiting for your review — read
  // from HQ or its socket, as the row reads it; a word at rest asks nothing now.
  const face = mateFaceOf({
    connected: mate.connected,
    activity,
    reviewWaits,
    mine,
    // Only a face that needs you stands here, and no pose of its life gives that.
    pose: undefined,
  });
  // A Mate stopped on an error waits on its owner. An older shell also says failed at a limit.
  const failed =
    mine &&
    activity?.kind === "failed" &&
    activity.remembered !== true &&
    activity.usageLimited !== true;
  if (face !== "needs" && !failed && !reviewWaits) return undefined;
  const kind =
    face !== "needs" && !failed
      ? "change"
      : waitingKindOf({ activityKind: activity?.kind, reviewWaits });
  const change = kind === "change" ? review?.change : undefined;
  const text =
    kind === "failed"
      ? activity?.errorLine
      : kind === "change"
        ? review?.line
        : kind === "question"
          ? (activity?.question ?? activity?.snippet)
          : activity?.snippet;
  return {
    ...where,
    face,
    kind,
    ...(text === undefined ? {} : { text }),
    ...(kind === "question" && activity?.asksFor === "start"
      ? { startQuestion: true as const }
      : {}),
    ...(activity?.at === undefined ? {} : { at: activity.at }),
    ...(kind === "change" && review !== undefined ? { work: review.work } : {}),
    ...(activity?.threadId === undefined ? {} : { threadId: activity.threadId }),
    ...(activity?.turnId === undefined ? {} : { turnId: activity.turnId }),
    ...(change === undefined ? {} : { change }),
  };
}

/**
 * What a crew of the viewer's own Mate needs from them, while HQ's word of it is of now: each row
 * of its *Waiting on you* list (one naming nobody on the crew goes to its lead, or its first),
 * each crewmate whose chat asks with no row of its own, then each finished task the viewer lands
 * and may review — never a row for a ready task, which is that task's.
 */
function crewWaits(mate: NeedsYouMate): ReadonlyArray<WaitingItem> {
  const crew = mate.crew;
  if (crew === undefined || !crew.current || !mate.mine) return [];
  const faces = crewFaces(crew.digest, true);
  const fallback = faces.find((face) => face.lead) ?? faces[0];
  if (fallback === undefined) return [];
  const crewmateOf = (handle: string | null): WaitingCrewmate => {
    const face = faces.find((each) => each.handle === handle) ?? fallback;
    return {
      handle: face.handle,
      name: face.displayName,
      tint: face.tint,
      shape: MATE_SHAPE_OF_TINT[face.tint],
      threadId: face.threadId,
    };
  };
  const base = {
    projectId: mate.projectId,
    mateName: mate.name,
    ...(mate.environmentId === undefined ? {} : { environmentId: mate.environmentId }),
  };
  const item = (key: string, crewmate: WaitingCrewmate, need: WaitingCrewNeed): WaitingItem =>
    waitingItem({
      kind: "crew",
      key: `c:${mate.projectId}:${key}`,
      crew: { ...base, crewmate, need },
    });
  const rows = crew.digest.attention.filter((row) => row.kind !== "ready-to-land");
  // Finished work the crew does not add itself (`crewPersonLands`), the viewer's to review.
  const ready = crew.digest.personLands ? crew.digest.readyTasks : [];
  const named = new Set(rows.map((row) => crewmateOf(row.handle).handle));
  return [
    ...rows.map((row) =>
      item(`r:${row.id}`, crewmateOf(row.handle), { kind: "row", rowId: row.id, row: row.kind }),
    ),
    ...faces
      .filter((face) => face.state === "needs" && !named.has(face.handle))
      .map((face) =>
        item(`h:${face.handle}`, crewmateOf(face.handle), {
          kind: "chat",
          ...(face.turnId === undefined ? {} : { turnId: face.turnId }),
        }),
      ),
    ...ready
      .filter((task) => crew.reviewable(task.id))
      .map((task) =>
        item(`t:${task.id}`, crewmateOf(task.owner), { kind: "ready", taskId: task.id }),
      ),
  ];
}

/**
 * The tasks the viewer took into their own Mate that it answered, by the one answer
 * (`answeredByItsMate`) over HQ's navigation: its brief reached the Mate (`startedAt`), no change
 * is linked to it, and its Mate is not at work on it — its face working on its task in hand
 * (`taskInHand`), or its crew at it, which could be on any. A start HQ does not say reads as not
 * started: an HQ that does not say starts answers none.
 */
function answeredTakes(mate: NeedsYouMate): ReadonlyArray<WaitingItem> {
  const { appId, taken } = mate;
  if (!mate.mine || appId === undefined || taken === undefined) return [];
  const taker = { kind: "person", mateProjectId: mate.projectId } as const;
  const inHand = taskInHand(
    taken.map((task) => ({ id: task.id, startedAt: task.startedAt, taker })),
    mate.projectId,
  );
  const working = menuFaceOf(mate.activity) === "working";
  const crewAtIt =
    mate.crew?.current === true &&
    crewFaces(mate.crew.digest, true).some(
      (face) => face.state === "working" || face.state === "needs",
    );
  return taken
    .filter((task) =>
      answeredByItsMate({
        status: "taken",
        change: task.changes?.[0] ?? null,
        briefQueued: nextOnItsMate({ state: "taken", startedAt: task.startedAt ?? null }),
        workingOnIt: crewAtIt || (working && inHand === task.id),
      }),
    )
    .map((task) =>
      waitingItem({
        kind: "answered",
        key: `d:${mate.projectId}:${task.id}`,
        task: {
          projectId: mate.projectId,
          name: mate.name,
          tint: mate.tint,
          shape: mate.shape,
          appId,
          taskId: task.id,
          title: task.title,
        },
      }),
    );
}

/**
 * What the viewer set aside until it changes (HQ's `HqSnooze`), as the decision reads it: an item's
 * key (`snoozeOf`) and its revision when it was set aside.
 */
export interface NeedsYouSnooze {
  readonly item: string;
  readonly revision: string;
}

/**
 * An item as the viewer sets it aside (`PUT /api/me/snoozes`): its key — `task:<id>`,
 * `held:<id>`, `change:<project>/<repo>#<n>`, `ask:<mate>:<what>`, `release:<project>` — and its
 * own revision, which moves when it changes (a new question, a need broken again, a push, a
 * release grown); `null` for one whose revision is not known, which cannot be set aside. A task
 * that asks is one key whether its Mate's row or HQ's `asksYou` shows it, so a snooze holds both.
 */
export function snoozeOf(item: WaitingItem): NeedsYouSnooze | null {
  switch (item.kind) {
    case "task":
      return item.task.askedAt === undefined
        ? null
        : { item: `task:${item.task.taskId}`, revision: item.task.askedAt };
    case "asked":
      return { item: `task:${item.board.taskId}`, revision: item.board.at };
    case "held":
      return { item: `held:${item.board.taskId}`, revision: item.board.at };
    case "answered":
      return null;
    case "release":
      return item.release.ahead === undefined
        ? null
        : { item: `release:${item.release.groupId}`, revision: String(item.release.ahead) };
    case "crew": {
      // A crewmate's new ask is a new row of its crew's list, a new ready task its own, and a new
      // question in its chat a new turn: the row's, the task's or the turn's id is the revision. A
      // chat from a Mate whose digest names no turn cannot be set aside.
      const { need, crewmate } = item.crew;
      const who = `ask:${item.crew.projectId}:${crewmate.handle}`;
      return need.kind === "row"
        ? { item: `${who}:row`, revision: need.rowId }
        : need.kind === "ready"
          ? { item: `${who}:ready:${need.taskId}`, revision: need.taskId }
          : need.turnId === undefined
            ? null
            : { item: `${who}:chat`, revision: need.turnId };
    }
    case "change": {
      const change = item.mate.change;
      return change?.head === undefined
        ? null
        : {
            item: `change:${change.groupId}/${change.repository}#${String(change.number)}`,
            revision: change.head,
          };
    }
    default: {
      // What its conversation asks, by when it last moved: a new question is a new ask.
      const at = item.mate.at;
      return at === undefined
        ? null
        : { item: `ask:${item.mate.projectId}:${item.kind}`, revision: at };
    }
  }
}

/**
 * What needs the viewer, the one decision every surface reads: for each of their Mates in the
 * menu's order (one the menu does not hold, last), what waits in its conversation, then what its
 * crew needs, then its task waiting for an answer — said only where its conversation says nothing
 * of its own, since that is where the task asks — then the tasks they took into it that it answered
 * (`answeredTakes`); then every release offered to them. Another's
 * Mate waits on its owner, not here — but a task it holds that the viewer put on the Board waits
 * on them as HQ's `asksYou` says. After every Mate, the tasks HQ says the viewer put
 * whose Mate asks them (`asked`) that no Mate row carries — one a row carries is that row's, said
 * once — then their held tasks whose need broke (`broken`), each oldest first. What the viewer set
 * aside (`snoozes`) is left out while its revision is still the one set aside. Beside it, what runs for the viewer and what they got
 * today, counted from `dayStart` (the start of the viewer's day, in epoch milliseconds).
 */
export function needsYou(input: {
  readonly mates: ReadonlyArray<NeedsYouMate>;
  readonly order: ReadonlyArray<string>;
  readonly releases: ReadonlyArray<WaitingRelease>;
  readonly dayStart: number;
  /** HQ's `asksYou`: the viewer's puts whose automated Mate asks them (`boardWaits`). */
  readonly asked?: ReadonlyArray<BoardWait> | undefined;
  /** HQ's `heldBroken`: the viewer's held tasks whose need broke (`boardWaits`). */
  readonly broken?: ReadonlyArray<BoardWait> | undefined;
  readonly snoozes?: ReadonlyArray<NeedsYouSnooze> | undefined;
}): { readonly items: ReadonlyArray<WaitingItem>; readonly counts: NeedsYouCounts } {
  const place = (projectId: string) => {
    const at = input.order.indexOf(projectId);
    return at === -1 ? Number.MAX_SAFE_INTEGER : at;
  };
  const mates = input.mates.toSorted(
    (left, right) => place(left.projectId) - place(right.projectId),
  );
  const items: Array<WaitingItem> = [];
  const finishedToday = (at: string) => Date.parse(at) >= input.dayStart;
  let running = 0;
  let doneToday = 0;
  // The asking tasks a Mate row says, in its task's item or its own conversation's.
  const carried = new Set<string>();
  const askedByTask = new Map(input.asked?.map((board) => [board.taskId, board]));
  for (const mate of mates) {
    const wait = conversationWait(mate);
    if (wait !== undefined)
      items.push(waitingItem({ kind: wait.kind, key: `m:${mate.projectId}`, mate: wait }));
    items.push(...crewWaits(mate));
    const task = mate.task;
    const answer = task == null ? undefined : askedByTask.get(task.id);
    // Keep one row where the Mate carries this wait. HQ's recipient decides the act.

    const asks =
      task?.waiting === true && wait === undefined && (mate.mine || answer !== undefined);
    if (task?.waiting === true && (asks || wait !== undefined)) carried.add(task.id);
    if (asks)
      items.push(
        waitingItem({
          kind: "task",
          key: `t:${mate.projectId}:${task.id}`,
          task: {
            projectId: mate.projectId,
            name: mate.name,
            tint: mate.tint,
            shape: mate.shape,
            ...(mate.environmentId === undefined ? {} : { environmentId: mate.environmentId }),
            taskId: task.id,
            title: task.title,
            url: task.url,
            ...(task.askedAt === undefined ? {} : { askedAt: task.askedAt }),
            answer,
            threadId: mate.activity?.threadId,
            turnId: mate.activity?.turnId,
          },
        }),
      );
    items.push(...answeredTakes(mate));
    if (!mate.mine) continue;
    const attention = mate.attention;
    if (attention?.live === true) running += attention.working;
    if (mate.crew?.current === true)
      running += crewFaces(mate.crew.digest, true).filter(
        (face) => face.state === "working",
      ).length;
    doneToday +=
      attention?.results.filter((result) => finishedToday(result.completedAt)).length ?? 0;
  }
  const oldestFirst = (tasks: ReadonlyArray<BoardWait> | undefined) =>
    (tasks ?? []).toSorted((left, right) => (left.at < right.at ? -1 : left.at > right.at ? 1 : 0));
  for (const board of oldestFirst(input.asked))
    if (!carried.has(board.taskId))
      items.push(waitingItem({ kind: "asked", key: `a:${board.appId}:${board.taskId}`, board }));
  for (const board of oldestFirst(input.broken))
    items.push(waitingItem({ kind: "held", key: `b:${board.appId}:${board.taskId}`, board }));
  for (const release of input.releases)
    items.push(waitingItem({ kind: "release", key: `r:${release.groupId}`, release }));
  const aside = new Map((input.snoozes ?? []).map((snooze) => [snooze.item, snooze.revision]));
  const shown = items.filter((item) => {
    const snooze = snoozeOf(item);
    return snooze === null || aside.get(snooze.item) !== snooze.revision;
  });
  return { items: shown, counts: { running, doneToday } };
}

/** What waits, in its leading words: the menu's line, a card's and a page's say these first. */
export function waitingPhrase(item: WaitingItem): string {
  if (item.kind === "release") return `Release ${item.release.name}`;
  if (item.kind === "task") return `Answer ${item.task.name}`;
  if (item.kind === "asked") return `Answer ${crewPossessive(item.board.appName)} task`;
  if (item.kind === "held") return `Unblock ${crewPossessive(item.board.appName)} task`;
  if (item.kind === "answered") return `${MARK_DONE_WORDS}: ${item.task.title}`;
  if (item.kind === "crew") {
    const { crewmate, need } = item.crew;
    if (need.kind === "ready") return `Review ${crewPossessive(crewmate.name)} work`;
    if (need.kind === "chat" || need.row === "question") return `Answer ${crewmate.name}`;
    return need.row === "plan"
      ? `See ${crewPossessive(crewmate.name)} plan`
      : `Help ${crewmate.name}`;
  }
  const { name, work } = item.mate;
  switch (item.kind) {
    case "plan":
      return `Approve ${name}'s plan`;
    case "change":
      return `${item.act.label} ${name}'s ${work ?? "change"}`;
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
export function waitingCountWords(items: ReadonlyArray<WaitingItem>): {
  readonly label: string;
  readonly line: string;
} {
  const { words, more } = waitingSummary(items);
  return {
    label: `${NEEDS_YOU_TITLE}, ${String(items.length)}: ${words}${more > 0 ? `, ${String(more)} more` : ""}`,
    line: `${words}${more > 0 ? ` · ${String(more)} more` : ""}`,
  };
}

/** An item's title in the list: the Mate's name, or the release in a sentence. */
export function waitingTitle(item: WaitingItem): string {
  switch (item.kind) {
    case "release":
      return `${item.release.name} is ready to release`;
    case "crew":
      return item.crew.crewmate.name;
    case "task":
      return item.task.name;
    case "answered":
      return item.task.title;
    case "asked":
    case "held":
      return item.board.appName;
    default:
      return item.mate.name;
  }
}

export function releaseWaitingLine(release: WaitingRelease): string {
  const { ahead } = release;
  if (ahead === undefined || ahead <= 0) return "What is on stage is not in production yet.";
  if (release.changeCount !== undefined)
    return `${changesCountWords(ahead, false, release.changeCount)} waiting for production.`;
  return `${String(ahead)} change${ahead === 1 ? " is" : "s are"} on stage, not yet in production.`;
}
