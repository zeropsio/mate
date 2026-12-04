/** Attention on individual Mates and the actions available on ask rows. */
import {
  changePressWords,
  displayChangeTitle,
  mateLineWords,
  currentWorkLine,
  REVIEW_LABEL,
  standingBroke,
} from "@t3tools/client-runtime/zerops";
import {
  readerMove,
  standingRow,
  type ReaderMove,
} from "@t3tools/client-runtime/zerops/standingTable";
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
import { changeWorkKey } from "@t3tools/client-runtime/data";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import { reviewQueueOrder } from "~/zerops/reviewQueue.logic";
import { answeredByItsMate, MARK_DONE_WORDS, taskInHand } from "~/zerops/taskStatus";

export type WaitingKind = "plan" | "question" | "failed" | "change" | "sign-in";

/** A Mate's change that waits for the viewer's review: the review's own target. */
export interface WaitingChange {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  /** Its offered press. */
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
 * (`answeredByItsMate`): its Mark done gives the Mate's tile and project card an attention state.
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

type MateAttentionEntry =
  | {
      [Kind in WaitingKind]: {
        readonly kind: Kind;
        readonly key: string;
        readonly mate: WaitingMate;
      };
    }[WaitingKind]
  | { readonly kind: "crew"; readonly key: string; readonly crew: WaitingCrew }
  | { readonly kind: "task"; readonly key: string; readonly task: WaitingTask }
  | { readonly kind: "answered"; readonly key: string; readonly task: WaitingAnswered };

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

export type WaitingItem = MateAttentionEntry & { readonly act: AskAction };

type AskEvidence =
  | { readonly kind: "question" | "plan" | "failed"; readonly mate: AskConversation }
  | {
      readonly kind: "change";
      readonly change?: Pick<WaitingChange, "press" | "pressWords"> | undefined;
    }
  | { readonly kind: "sign-in" }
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

export function waitingItem<Entry extends MateAttentionEntry>(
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

/**
 * What a Mate waiting on the viewer waits for, by the one resolver's kind (R5): asking comes
 * before its change, since the change waits on the answer. The project's card reads this order
 * through `cardMateReading`.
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
}

/** Render the Mate's asks from the application's Navigation Work answer. */
export function mateReviewWait(input: {
  /** The Mate's changes as its menu line reads them (`applicationChangeStandings`). */
  readonly changes: ReadonlyArray<HqNavigationChange>;
  readonly asks?: Readonly<Record<string, HqWorkAsk>> | undefined;
  readonly mate: Parameters<typeof currentWorkLine>[0];
  readonly groupId: string;
  readonly viewer: string | undefined;
  /** The Mate's name, which a press that asks it says. */
  readonly mateName: string;
}): WaitingReview | undefined {
  const { changes, groupId } = input;
  const waiting = changes.filter(
    (change) =>
      input.asks !== undefined &&
      Object.hasOwn(input.asks, changeWorkKey(change.repo, change.number)),
  );
  if (waiting.length === 0) return undefined;
  const selected = currentWorkLine(input.mate, changes, input.asks);
  const standing = selected?.asks === true ? selected : undefined;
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
  const words = changePressWords(move, { mateName }).label;
  return move === "ask-mate" ? { press: "Ask Mate", pressWords: words } : { press: words };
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
        // Navigation carries no task's crew word; its crew's faces above stand in for it.
        crew: undefined,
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
 * A Mate's attention as the viewer sets it aside (`PUT /api/me/snoozes`): the item's key and
 * the revision of its ask. A new question or a push gives it a new revision. An unknown
 * revision cannot be set aside.
 */
function snoozeOf(item: WaitingItem): NeedsYouSnooze | null {
  switch (item.kind) {
    case "task":
      return item.task.askedAt === undefined
        ? null
        : { item: `task:${item.task.taskId}`, revision: item.task.askedAt };
    case "answered":
      return null;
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

/** Attention attached to the supplied Mates, in menu order. */
export function mateAttention(input: {
  readonly mates: ReadonlyArray<NeedsYouMate>;
  readonly order: ReadonlyArray<string>;
  /** HQ's `asksYou`: the viewer's puts whose automated Mate asks them (`boardWaits`). */
  readonly asked?: ReadonlyArray<BoardWait> | undefined;
  readonly snoozes?: ReadonlyArray<NeedsYouSnooze> | undefined;
}): ReadonlyArray<WaitingItem> {
  const place = (projectId: string) => {
    const at = input.order.indexOf(projectId);
    return at === -1 ? Number.MAX_SAFE_INTEGER : at;
  };
  const mates = input.mates.toSorted(
    (left, right) => place(left.projectId) - place(right.projectId),
  );
  const items: Array<WaitingItem> = [];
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
  }
  const aside = new Map((input.snoozes ?? []).map((snooze) => [snooze.item, snooze.revision]));
  return items.filter((item) => {
    const snooze = snoozeOf(item);
    return snooze === null || aside.get(snooze.item) !== snooze.revision;
  });
}

/** The list's name, wherever it is named: its title, its count's tooltip. */
export const NEEDS_YOU_TITLE = "Needs you";
