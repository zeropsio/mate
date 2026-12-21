import { useBoardWaits } from "~/zerops/useTaskSourceSettings";
/**
 * A board ask as the conversation draws it (`BoardAskCardView`): the work the Mate proposed for its
 * application's Board, its title and brief editable while it waits, with **Put on board** — the
 * person's own write to HQ (`useBoardTaskWrites`), after which the engine hears the task's id — and
 * Not now. Once put, the card follows the task the engine recorded it became (its answer's
 * `taskId`, or this tab's put before the engine said so) on the Board as HQ answers it, re-read on
 * the application's Board revision: its life (`taskLife`), the face of the Mate that has it, a
 * Mate's question with the answer field for its putter (`answerTaskPermission`), and the reader's
 * one press — Take into this conversation's Mate, Review its change. Taken into this
 * conversation's Mate, the card heads the task here: its press and ··· are the head's
 * (`TaskAskHead`).
 */
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useMemo, useState } from "react";
import { ArrowUpRightIcon } from "lucide-react";

import { useOpenReview, type OpenReview } from "~/zerops/review";
import { hqPlacementsAtom } from "~/state/zerops";
import { useThreadDetail } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { useMateFaces } from "~/zerops/useBoardTasks";
import { useNowMs } from "~/zerops/useNowMs";
import {
  useAppTaskPut,
  useAppTaskSource,
  useBoardTaskWrites,
} from "~/zerops/useTaskSourceSettings";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { useHqPersonNames, usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useAnsweredAt } from "../../ask/answeredAt";
import { useHqTellsBoardPut } from "~/zerops/useHqTellsBoardPut";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useMateBoardPut, useMateRow } from "~/zerops/useMateRow";
import { useReleaseStanding } from "~/zerops/useAppWork";
import { boardOf, type BoardRow } from "../projectAutomation/taskBoard.logic";
import { TakePress } from "../projectAutomation/TakePress";
import { takeOffered } from "../projectAutomation/takeMenu.logic";
import { useTaskTake, type TaskTake } from "../projectAutomation/useTaskTake";
import { TaskAskHead } from "../MateTaskCard";
import type { TaskHeadOf } from "../TaskHeadWays";
import { Button } from "../../ui/button";
import { BoardAskCardView } from "./BoardAskCard";
import { TaskLeadMark, useTaskLife } from "./TaskLine";
import type { TaskProposal } from "./taskLife.logic";
import { briefOverBy } from "~/zerops/boardBrief";
import { BoardPlanCardView } from "./BoardPlanCard";
import { SightedCard } from "../../ask/SightedCard";
import { taskCardId } from "../../chat/conversationCards.logic";
import {
  boardAskSelector,
  boardAskState,
  boardPlanState,
  type OpenedTask,
  planNeedsWords,
  taskBeside,
} from "./boardAsk.logic";
import { failureWords } from "@t3tools/shared/failureWords";

type BoardAskPayload = NonNullable<ReturnType<ReturnType<typeof boardAskSelector>>>;

/** Opens a Board task's sheet over the conversation, as a Draft's opens (the review's `task`). */
const openSheet = (openReview: OpenReview, task: OpenedTask) => () => {
  openReview({ kind: "task", ...task });
};

export function BoardAskCardContainer({
  requestId,
  environmentId,
  threadRef,
  head,
  crewCard,
}: {
  /** A crew's card stands for the task it put here (`crewCard` of its row): it draws nothing. */
  readonly crewCard: boolean;
  readonly requestId: string;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
  /** The task it put was taken into this conversation's Mate: its head here (`TaskAskHead`). */
  readonly head?: TaskHeadOf | undefined;
}) {
  // The same payload while its revision is: a change elsewhere in the thread draws nothing here.
  const ask = useThreadDetail(
    threadRef,
    useMemo(() => {
      const select = boardAskSelector(requestId);
      return (detail: { readonly activities?: unknown } | null) =>
        select(detail?.activities as Parameters<typeof select>[0]);
    }, [requestId]),
  );
  if (ask === null || environmentId === null || threadRef === null) return null;
  // A plan proposed in one go is one card; older records carry no plan (`plan` absent).
  if (ask.plan != null && ask.plan.length > 0)
    return (
      <BoardPlan
        ask={{ ...ask, plan: ask.plan }}
        environmentId={environmentId}
        threadRef={threadRef}
      />
    );
  return (
    <BoardAsk
      ask={ask}
      crewCard={crewCard}
      environmentId={environmentId}
      head={head}
      threadRef={threadRef}
    />
  );
}

/** Who answered the ask and when, as its told line says them. */
function useBoardAnswered(
  ask: BoardAskPayload,
  orgId: string | undefined,
): { readonly by: string | null; readonly at: string | null } {
  const nameOf = usePersonNames(orgId, "you");
  const answeredAt = useAnsweredAt();
  const { answer } = ask;
  return {
    by: answer?.by.kind === "person" ? (nameOf(answer.by.subject) ?? null) : null,
    at: answer === null ? null : answeredAt(answer.at),
  };
}

function BoardAsk({
  ask,
  environmentId,
  threadRef,
  head,
  crewCard,
}: {
  readonly crewCard: boolean;
  readonly ask: BoardAskPayload;
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly head: TaskHeadOf | undefined;
}) {
  const { requestId } = ask;
  const [title, setTitle] = useState(ask.title);
  const [brief, setBrief] = useState(ask.brief);
  const [refusal, setRefusal] = useState<string | null>(null);
  // The task this card put, until the engine took it: a Try again tells the engine, never puts again.
  const [putTaskId, setPutTaskId] = useState<string | null>(null);
  const taskId = ask.taskId ?? putTaskId;
  // Proposed for another Mate (the Chief's): it goes on that Mate's application's Board, for it.
  const forMate = ask.for ?? null;
  const place = useTaskCardPlace(environmentId, taskId, forMate?.projectId);
  const { mate, location, mateProjectId, appId, writes, task, opens, faces } = place;
  const mateName = mate?.name ?? "Your Mate";
  const answered = useBoardAnswered(ask, location?.orgId ?? undefined);
  const boardPut = useMateBoardPut(forMate?.projectId);
  const forPut = forMate === null ? undefined : { mateName: forMate.mateName, put: boardPut };
  // A direct put (no `from`) is keyed by its card alone: this conversation's ask names it.
  const card = forMate === null ? requestId : `${threadRef.threadId}/${requestId}`;
  const put = useAppTaskPut(appId, card);
  const answerBoardAsk = useAtomCommand(threadEnvironment.answerBoardAsk, {
    reportFailure: false,
  });
  const hqTells = useHqTellsBoardPut(environmentId);

  const tell = async (said: { outcome: "put"; taskId: string } | { outcome: "declined" }) => {
    setRefusal(null);
    const result = await answerBoardAsk({
      environmentId,
      input: { threadId: threadRef.threadId, requestId, ...said },
    });
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    const error = squashAtomCommandFailure(result);
    setRefusal(failureWords(error, "The Mate did not take the answer."));
  };
  const putOnBoard = async () => {
    if (putTaskId !== null) return tell({ outcome: "put", taskId: putTaskId });
    if (writes === null) return;
    const words = { title: title.trim(), brief: brief.trim() };
    // For another Mate: the person's own put on its Board, named for it; HQ refuses one from a
    // conversation of a Mate placed in no or another application (`mate_not_in_app`).
    const made =
      forMate !== null
        ? boardPut.kind === "ready"
          ? await writes.put(card, { ...words, forMate: forMate.projectId })
          : null
        : mateProjectId === undefined
          ? null
          : await writes.put(card, {
              ...words,
              from: { mateProjectId, conversationId: threadRef.threadId, ask: requestId },
            });
    if (made === null) return;
    setPutTaskId(made.id);
    // Cut: once every Mate reads board-put (capability boardPutTold), this tell and the
    // capability go. HQ tells a Mate that reads its board-put this put in the put's own write; the tab tells
    // only an older Mate, and the other Mate's put, which names no ask of this conversation.
    if (forMate === null && hqTells) return;
    await tell({ outcome: "put", taskId: made.id });
  };

  const state = boardAskState({
    state: ask.state,
    put,
    refusal,
    forPut,
    ...answered,
  });
  // The Mate that proposed it, while it is a proposal: who put it on its line.
  const proposer = mateProjectId === undefined ? undefined : faces.get(mateProjectId);
  const proposal = proposalOf(ask.state, state);
  const { row, life, mark, holder } = useTaskCardFace(place, proposal, forMate?.mateName);
  const openReview = useOpenReview();
  // The editor holds no length cap of its own: a brief past what HQ keeps waits to be cut.
  const ready =
    writes !== null &&
    (forMate === null ? mateProjectId !== undefined : boardPut.kind === "ready") &&
    title.trim() !== "" &&
    brief.trim() !== "" &&
    briefOverBy(brief) === 0;
  // Taken here, the card heads the task (`headed`).
  const headed = head !== undefined && proposal === null;
  const view = (presses: { readonly press: ReactNode; readonly menu: ReactNode } | null) => (
    <BoardAskCardView
      brief={brief}
      editable={
        putTaskId === null &&
        (state.kind === "waiting" || state.kind === "failed" || state.kind === "working")
      }
      headed={headed}
      life={life}
      mark={mark}
      menu={presses?.menu}
      onBoard={opens}
      onBrief={setBrief}
      onNotNow={() => void tell({ outcome: "declined" })}
      onOpenTask={opens === null ? undefined : openSheet(openReview, opens)}
      onPut={() => void putOnBoard()}
      onTitle={setTitle}
      press={
        presses !== null ? (
          presses.press
        ) : (
          <TaskCardPress onOpenChange={task?.onOpenChange} row={row} take={place.take} />
        )
      }
      putBy={
        row !== null
          ? { kind: "origin", origin: row.origin, here: true }
          : { kind: "mate", face: proposer ?? { name: mateName, tint: "slate", shape: undefined } }
      }
      question={
        row === null || task === null || task.question === null
          ? null
          : { asker: holder ?? "Its Mate", question: task.question, answer: task.answer }
      }
      ready={ready}
      requestId={requestId}
      state={state}
      title={title.trim() === "" ? ask.title : title}
    />
  );
  // A crew's card stands for the task here: that card is the task's.
  if (crewCard) return null;
  // Taken here, the card heads the task: its press and ··· are the head's.
  if (!headed) return view(null);
  const heading = <TaskAskHead {...head}>{(presses) => view(presses)}</TaskAskHead>;
  return head.taskId === null ? (
    heading
  ) : (
    <SightedCard cardId={taskCardId(head.taskId)}>{heading}</SightedCard>
  );
}

/**
 * A task the person put from this conversation as written (the composer's manual task), as the
 * conversation keeps its trace: the card a board ask becomes once put — its title opening the task
 * beside the conversation, where it stands, who has it, who put it, its Mate's question, and the
 * reader's one press — followed on the Board as HQ answers it. Nothing while the Board does not
 * hold it.
 */
export function BoardPutCard({
  taskId,
  threadRef,
  crewCard,
}: {
  /** A crew's card stands for the task here (`crewCard` of its row): it draws nothing. */
  readonly crewCard: boolean;
  readonly taskId: string;
  readonly threadRef: ScopedThreadRef;
}) {
  const place = useTaskCardPlace(threadRef.environmentId, taskId);
  const { task, opens } = place;
  const { row, life, mark, holder } = useTaskCardFace(place, null);
  const openReview = useOpenReview();
  // A crew's card stands for the task here: that card is the task's.
  if (task === null || row === null || crewCard) return null;
  return (
    <BoardAskCardView
      brief=""
      editable={false}
      life={life}
      mark={mark}
      onBoard={opens}
      onBrief={() => {}}
      onNotNow={() => {}}
      onOpenTask={opens === null ? undefined : openSheet(openReview, opens)}
      onPut={() => {}}
      onTitle={() => {}}
      press={<TaskCardPress onOpenChange={task.onOpenChange} row={row} take={place.take} />}
      putBy={{ kind: "origin", origin: row.origin, here: true }}
      question={
        task.question === null
          ? null
          : { asker: holder ?? "Its Mate", question: task.question, answer: task.answer }
      }
      ready={false}
      requestId={`put:${taskId}`}
      state={{ kind: "done", words: "", told: null }}
      title={row.title}
    />
  );
}

/**
 * A Board task's card in a conversation of the Mate in `environmentId`: the Mate, its application,
 * the task as the Board follows it and opens beside, and the Board's own Take (`useTaskTake`).
 */
function useTaskCardPlace(
  environmentId: ScopedThreadRef["environmentId"],
  taskId: string | null,
  /** The Mate it is for, whose application's Board holds it; absent: this conversation's Mate. */
  forProjectId?: string,
) {
  const mate = useKnownMate(environmentId);
  const location = useMateOfEnvironment(environmentId);
  const mateProjectId = location?.projectId ?? mate?.projectId;
  const appId = useMateRow(forProjectId ?? mateProjectId).application?.id ?? null;
  const writes = useBoardTaskWrites(appId);
  const task = useFollowedTask(appId, taskId);
  const opens = taskBeside(appId, taskId);
  const faces = useMateFaces();
  const take = useTaskTake(appId, { taskIds: taskId === null ? [] : [taskId] });
  return { mate, location, mateProjectId, appId, writes, task, opens, faces, take };
}

/**
 * The task's face on its card once the Board holds it (`proposal` `null`): its row, its life, the
 * lead mark of the Mate that has it and that Mate's name.
 */
function useTaskCardFace(
  place: ReturnType<typeof useTaskCardPlace>,
  proposal: TaskProposal | null,
  /** The Mate another Mate proposed it for, by name (`taskLife`'s `forMate`). */
  forMate?: string,
) {
  const row = proposal === null ? (place.task?.row ?? null) : null;
  const holderFace = row?.holder == null ? undefined : place.faces.get(row.holder.projectId);
  const { life, state, holder, holderWords } = useTaskLife(
    row,
    holderFace,
    proposal,
    undefined,
    undefined,
    forMate,
  );
  const mark = (
    <TaskLeadMark
      board="mark"
      face={holderFace}
      holderWords={holderWords}
      row={row}
      size={20}
      state={state}
    />
  );
  return { row, life, mark, holder };
}

/**
 * The card's one press on the Board: Take where offered, the Board's own (`TakePress`) with its
 * menu of every Mate and crew it may go into, held while a write to the task runs; else Review
 * where its change waits.
 */
function TaskCardPress({
  take,
  row,
  onOpenChange,
}: {
  readonly take: TaskTake;
  readonly row: Parameters<typeof ReviewOpenPress>[0]["row"] | null;
  readonly onOpenChange: ((href: string) => void) | undefined;
}) {
  if (row === null) return null;
  if (takeOffered(take.takeMenuOf(row.id)))
    return (
      <TakePress
        disabled={take.writeOf(row.id)?.kind === "working"}
        size="md"
        take={take}
        taskId={row.id}
        title={row.title}
        variant="secondary"
      />
    );
  return <ReviewOpenPress onOpenChange={onOpenChange} row={row} />;
}

/**
 * Where a board ask stands before the Board holds its task (`TaskProposal`); `null` once it was
 * put. The engine's record first, then this card's put as it stands.
 */
function proposalOf(
  recorded: BoardAskPayload["state"],
  state: ReturnType<typeof boardAskState>,
): TaskProposal | null {
  switch (recorded) {
    case "put":
      return null;
    case "declined":
      return "declined";
    case "closed":
      return "closed";
    case "open":
      return state.kind === "failed" ? "refused" : state.kind === "working" ? "putting" : "asking";
  }
}

/** Review, where the task's change waits to be looked at: in Mate, or its pull request on GitHub. */
function ReviewOpenPress({
  row,
  onOpenChange,
}: {
  readonly row: BoardRow;
  readonly onOpenChange: ((href: string) => void) | undefined;
}) {
  const { change } = row;
  if (row.status !== "review" || change === null) return null;
  if (change.external)
    return (
      <Button
        render={<a href={change.href} rel="noreferrer" target="_blank" />}
        size="md"
        variant="secondary"
      >
        Review
        <ArrowUpRightIcon aria-hidden="true" />
      </Button>
    );
  if (onOpenChange === undefined) return null;
  return (
    <Button onClick={() => onOpenChange(change.href)} size="md" variant="secondary">
      Review
    </Button>
  );
}

/**
 * A plan proposed for the Board, as one card: its tasks' titles and briefs editable while it waits,
 * with **Put on board** — the person's own write to HQ of the whole plan, all or nothing
 * (`useBoardTaskWrites`'s `plan`), after which the engine hears its tasks' ids — and Not now. Once
 * put, the card follows each task the engine recorded (or this tab's put before it said so).
 */
function BoardPlan({
  ask,
  environmentId,
  threadRef,
}: {
  readonly ask: BoardAskPayload & { readonly plan: NonNullable<BoardAskPayload["plan"]> };
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
}) {
  const { requestId, plan } = ask;
  const mate = useKnownMate(environmentId);
  const location = useMateOfEnvironment(environmentId);
  const mateProjectId = location?.projectId ?? mate?.projectId;
  const answered = useBoardAnswered(ask, location?.orgId ?? undefined);
  const app = useMateRow(mateProjectId).application;
  const appId = app?.id ?? null;
  const writes = useBoardTaskWrites(appId);
  const put = useAppTaskPut(appId, requestId);
  const answerBoardAsk = useAtomCommand(threadEnvironment.answerBoardAsk, {
    reportFailure: false,
  });
  const hqTells = useHqTellsBoardPut(environmentId);
  const [titles, setTitles] = useState(() => plan.map((task) => task.title));
  const [briefs, setBriefs] = useState(() => plan.map((task) => task.brief));
  const [refusal, setRefusal] = useState<string | null>(null);
  // The tasks this card put, until the engine took them: a Try again tells the engine, never puts again.
  const [putTaskIds, setPutTaskIds] = useState<ReadonlyArray<string> | null>(null);
  const taskIds = ask.taskIds ?? putTaskIds;
  const followed = useFollowedTasks(appId, taskIds);

  const tell = async (
    said: { outcome: "put"; taskIds: ReadonlyArray<string> } | { outcome: "declined" },
  ) => {
    setRefusal(null);
    const result = await answerBoardAsk({
      environmentId,
      input: { threadId: threadRef.threadId, requestId, ...said },
    });
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    const error = squashAtomCommandFailure(result);
    setRefusal(failureWords(error, "The Mate did not take the answer."));
  };
  const putOnBoard = async () => {
    if (putTaskIds !== null) return tell({ outcome: "put", taskIds: putTaskIds });
    if (writes === null || mateProjectId === undefined) return;
    const made = await writes.plan(requestId, {
      from: { mateProjectId, conversationId: threadRef.threadId, ask: requestId },
      tasks: plan.map((task, at) => ({
        key: task.key,
        title: (titles[at] ?? task.title).trim(),
        brief: (briefs[at] ?? task.brief).trim(),
        ...(task.needs.length === 0 ? {} : { needs: task.needs }),
      })),
    });
    if (made === null) return;
    const ids = made.map((task) => task.id);
    setPutTaskIds(ids);
    // HQ tells a Mate that reads its board-put this plan in the plan's own write.
    if (hqTells) return;
    await tell({ outcome: "put", taskIds: ids });
  };

  const rows = (taskIds ?? []).map((id) => followed.get(id) ?? null);
  const state = boardPlanState({
    state: ask.state,
    put,
    refusal,
    ...answered,
    tasks: taskIds === null ? [] : rows.map((row) => row?.row ?? null),
  });
  const written = (values: ReadonlyArray<string>) => values.every((value) => value.trim() !== "");
  const keys = plan.map((task) => task.key);
  return (
    <BoardPlanCardView
      appName={app?.name ?? null}
      editable={
        putTaskIds === null &&
        ask.taskIds === null &&
        (state.kind === "waiting" || state.kind === "failed" || state.kind === "working")
      }
      mateName={mate?.name ?? "Your Mate"}
      onBrief={(at, brief) => {
        setBriefs((now) => now.map((each, index) => (index === at ? brief : each)));
      }}
      onNotNow={() => void tell({ outcome: "declined" })}
      onPut={() => void putOnBoard()}
      put={taskIds !== null}
      onTitle={(at, title) => {
        setTitles((now) => now.map((each, index) => (index === at ? title : each)));
      }}
      ready={writes !== null && mateProjectId !== undefined && written(titles) && written(briefs)}
      requestId={requestId}
      state={state}
      tasks={plan.map((task, at) => ({
        key: task.key,
        title: titles[at] ?? task.title,
        brief: briefs[at] ?? task.brief,
        after: planNeedsWords(task.needs, keys),
        task: rows[at] ?? null,
      }))}
    />
  );
}

/**
 * The tasks a plan's card put, as the Board reads them, each its row (`BoardTaskRowView`'s props),
 * by id; a task the Board has not answered is not in it.
 */

function useFollowedTasks(appId: string | null, taskIds: ReadonlyArray<string> | null) {
  const board = useAppTaskSource("hqAppTasks", taskIds === null ? null : appId);
  const released = useReleaseStanding(taskIds === null ? null : appId);
  const setting = board.read.setting;
  const session = useZeropsSessionOptional();
  const personName = useHqPersonNames(session?.activeOrganization?.id);
  const faces = useMateFaces();
  const nowMs = useNowMs(setting.state === "known");
  const { answers } = useBoardWaits(appId ?? undefined);
  const placements = useAtomValue(hqPlacementsAtom);
  const openReview = useOpenReview();
  return useMemo(() => {
    const followed = new Map<
      string,
      Parameters<typeof BoardPlanCardView>[0]["tasks"][number]["task"] & {}
    >();
    if (taskIds === null || setting.state !== "known") return followed;
    const wanted = new Set(taskIds);
    // What navigation says of each now, while a pool Mate is on it: its question, its stop.
    const live = new Map<string, HqNavigationMateTask>();
    if (placements !== null)
      for (const placement of placements.values()) {
        const task = placement.mate?.task;
        if (task != null && wanted.has(task.id)) live.set(task.id, task);
      }
    // The whole read, so each task's needs are named by the tasks they wait for.
    const { lanes } = boardOf(setting.held, nowMs, {
      ...(appId === null ? {} : { appId }),
      live,
      released,
      viewerId: session?.user?.id,
      personName,
      mateName: (projectId) => faces.get(projectId)?.name,
    });
    for (const row of Object.values(lanes).flat()) {
      if (!wanted.has(row.id)) continue;
      // A Mate's question on it, with the field its putter answers it in (the one rule).
      const opens = taskBeside(appId, row.id);
      followed.set(row.id, {
        row,
        onOpen: opens === null ? undefined : openSheet(openReview, opens),
        face: row.holder === null ? undefined : faces.get(row.holder.projectId),
        question: row.question,
        answer: answers.find((wait) => wait.taskId === row.id),
      });
    }
    return followed;
  }, [
    answers,
    appId,
    faces,
    nowMs,
    openReview,
    personName,
    placements,
    released,
    session?.user?.id,
    setting,
    taskIds,
  ]);
}

/**
 * The task a card put, as the Board reads it (its row), the question its Mate asks its putter with
 * the field to answer it, offered by the one rule, and the way to its change. `null` while none is
 * named, or the Board has not answered it.
 */
function useFollowedTask(appId: string | null, taskId: string | null) {
  const board = useAppTaskSource("hqAppTasks", taskId === null ? null : appId);
  const released = useReleaseStanding(taskId === null ? null : appId);
  const setting = board.read.setting;
  const record =
    taskId === null || setting.state !== "known"
      ? undefined
      : setting.held.find((each) => each.id === taskId);
  const session = useZeropsSessionOptional();
  const personName = useHqPersonNames(session?.activeOrganization?.id);
  const faces = useMateFaces();
  const placements = useAtomValue(hqPlacementsAtom);
  const nowMs = useNowMs(record !== undefined);
  const { answers } = useBoardWaits(appId ?? undefined);
  const navigate = useNavigate();
  // What navigation says of it now, while a pool Mate is on it: its question, its stop.
  let live: HqNavigationMateTask | undefined;
  if (placements !== null)
    for (const placement of placements.values())
      if (placement.mate?.task?.id === taskId) live = placement.mate.task ?? undefined;
  if (record === undefined || taskId === null) return null;
  const row = boardOf([record], nowMs, {
    ...(appId === null ? {} : { appId }),
    live: live === undefined ? new Map() : new Map([[taskId, live]]),
    released,
    viewerId: session?.user?.id,
    personName,
    mateName: (projectId) => faces.get(projectId)?.name,
  }).lanes;
  // Its one record stands in one lane, whichever it is.
  const shown = Object.values(row).flat()[0];
  if (shown === undefined) return null;
  return {
    row: shown,
    question: shown.question,
    answer: answers.find((wait) => wait.taskId === taskId),
    onOpenChange: (href: string) => {
      void navigate({ href });
    },
  };
}
