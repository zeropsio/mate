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

import { useRightPanelStore } from "~/rightPanelStore";
import { hqPlacementsAtom } from "~/state/zerops";
import { useThreadDetail } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { useBoardOffers, useMateFaces, useTakeTask } from "~/zerops/useBoardTasks";
import { useNowMs } from "~/zerops/useNowMs";
import {
  useAppTaskPut,
  useAppTaskSource,
  useAppTaskStops,
  useBoardTaskWrites,
} from "~/zerops/useTaskSourceSettings";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { useHqPersonNames, usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useAnsweredAt } from "../../ask/answeredAt";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useApplicationOfProject } from "~/components/zerops/useGitEnvironmentFormInputs";
import { useReleaseStanding } from "~/zerops/useReleaseStanding";
import { useOpenTaskChanges } from "~/zerops/useTaskChangeStanding";
import { boardOf, type BoardRow } from "../projectAutomation/taskBoard.logic";
import { TaskAskHead, type TaskHeadOf } from "../MateTaskCard";
import { Button } from "../../ui/button";
import { BoardAskCardView } from "./BoardAskCard";
import { TaskLeadMark, useTaskLife } from "./TaskLine";
import type { TaskProposal } from "./taskLife.logic";
import type { AskDensity } from "../../ask/AskCard";
import { showAskInConversation } from "../../ask/askReveal";
import { ComposerAskFace } from "../../chat/ComposerAsk";
import { briefOverBy } from "~/zerops/boardBrief";
import { BoardPlanCardView } from "./BoardPlanCard";
import {
  boardAnswerState,
  boardAskRowId,
  boardAskSelector,
  boardAskState,
  boardPlanState,
  type OpenedTask,
  planNeedsWords,
  taskBeside,
} from "./boardAsk.logic";

type BoardAskPayload = NonNullable<ReturnType<ReturnType<typeof boardAskSelector>>>;

/** Opens a Board task beside the conversation, in its side panel's `task` tab. */
const openBeside = (threadRef: ScopedThreadRef, task: OpenedTask) => () => {
  useRightPanelStore.getState().openTask(threadRef, task);
};

export function BoardAskCardContainer({
  requestId,
  environmentId,
  threadRef,
  head,
  density = "full",
}: {
  readonly requestId: string;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
  /** The task it put was taken into this conversation's Mate: its head here (`TaskAskHead`). */
  readonly head?: TaskHeadOf | undefined;
  /** `compact`: above the composer while it waits (`BoardAskWatch`), nothing once answered. */
  readonly density?: AskDensity;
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
  if (density === "compact" && ask.state !== "open") return null;
  // Above the composer: the asking Mate's face, and the way to its card in the conversation.
  const dock: DockProps | null =
    density === "compact"
      ? {
          face: <ComposerAskFace environmentId={environmentId} />,
          onShowInConversation: () =>
            showAskInConversation({
              askId: requestId,
              holds: (row) => row.id === boardAskRowId(requestId),
            }),
        }
      : null;
  // A plan proposed in one go is one card; older records carry no plan (`plan` absent).
  if (ask.plan != null && ask.plan.length > 0)
    return (
      <BoardPlan
        ask={{ ...ask, plan: ask.plan }}
        dock={dock}
        environmentId={environmentId}
        threadRef={threadRef}
      />
    );
  return (
    <BoardAsk
      ask={ask}
      dock={dock}
      environmentId={environmentId}
      head={head}
      threadRef={threadRef}
    />
  );
}

/** The compact card's own parts (`AskCard`'s `face` and `onShowInConversation`). */
interface DockProps {
  readonly face: ReactNode;
  readonly onShowInConversation: () => void;
}

/** Who answered the ask and when, as its told line says them. */
function useBoardAnswered(
  ask: BoardAskPayload,
  orgId: string | undefined,
): { readonly by: string | null; readonly at: string | null } {
  const nameOf = usePersonNames(orgId);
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
  dock,
}: {
  readonly ask: BoardAskPayload;
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly head: TaskHeadOf | undefined;
  readonly dock: DockProps | null;
}) {
  const { requestId } = ask;
  const mate = useKnownMate(environmentId);
  const mateName = mate?.name ?? "Your Mate";
  const location = useMateOfEnvironment(environmentId);
  const mateProjectId = location?.projectId ?? mate?.projectId;
  const answered = useBoardAnswered(ask, location?.orgId ?? undefined);
  const app = useApplicationOfProject(mateProjectId);
  const appId = app?.id ?? null;
  const writes = useBoardTaskWrites(appId);
  const put = useAppTaskPut(appId, requestId);
  const answerBoardAsk = useAtomCommand(threadEnvironment.answerBoardAsk, {
    reportFailure: false,
  });
  const [title, setTitle] = useState(ask.title);
  const [brief, setBrief] = useState(ask.brief);
  const [refusal, setRefusal] = useState<string | null>(null);
  // The task this card put, until the engine took it: a Try again tells the engine, never puts again.
  const [putTaskId, setPutTaskId] = useState<string | null>(null);
  const taskId = ask.taskId ?? putTaskId;
  const task = useFollowedTask(appId, taskId);
  const opens = taskBeside(appId, taskId);
  // Once on the Board, the card's one press takes it into this conversation's Mate, where the
  // Board offers that (its `takeInto`, the one rule its rows read too).
  const offers = useBoardOffers(appId);
  const { take } = useTakeTask(appId);
  const [taking, setTaking] = useState(false);
  const takeable =
    taskId !== null &&
    mateProjectId !== undefined &&
    (offers?.tasks?.[taskId]?.takeInto ?? []).includes(mateProjectId);

  const tell = async (said: { outcome: "put"; taskId: string } | { outcome: "declined" }) => {
    setRefusal(null);
    const result = await answerBoardAsk({
      environmentId,
      input: { threadId: threadRef.threadId, requestId, ...said },
    });
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    const error = squashAtomCommandFailure(result);
    setRefusal(error instanceof Error ? error.message : "The Mate did not take the answer.");
  };
  const putOnBoard = async () => {
    if (putTaskId !== null) return tell({ outcome: "put", taskId: putTaskId });
    if (writes === null || mateProjectId === undefined) return;
    const made = await writes.put(requestId, {
      title: title.trim(),
      brief: brief.trim(),
      from: { mateProjectId, conversationId: threadRef.threadId },
    });
    if (made === null) return;
    setPutTaskId(made.id);
    await tell({ outcome: "put", taskId: made.id });
  };

  const state = boardAskState({
    state: ask.state,
    put,
    refusal,
    ...answered,
  });
  // The Mate that proposed it, while it is a proposal: who put it on its line.
  const faces = useMateFaces();
  const proposer = mateProjectId === undefined ? undefined : faces.get(mateProjectId);
  const proposal = proposalOf(ask.state, state);
  const row = proposal === null ? (task?.row ?? null) : null;
  const holderFace = row?.holder == null ? undefined : faces.get(row.holder.projectId);
  const { life, state: faceState, holder, holderWords } = useTaskLife(row, holderFace, proposal);
  // The editor holds no length cap of its own: a brief past what HQ keeps waits to be cut.
  const ready =
    writes !== null &&
    mateProjectId !== undefined &&
    title.trim() !== "" &&
    brief.trim() !== "" &&
    briefOverBy(brief) === 0;
  const view = (presses: { readonly press: ReactNode; readonly menu: ReactNode } | null) => (
    <BoardAskCardView
      appName={app?.name ?? null}
      brief={brief}
      dock={dock}
      editable={
        putTaskId === null &&
        (state.kind === "waiting" || state.kind === "failed" || state.kind === "working")
      }
      life={life}
      mark={
        <TaskLeadMark
          board="mark"
          face={holderFace}
          holderWords={holderWords}
          row={row}
          size={20}
          state={faceState}
        />
      }
      menu={presses?.menu}
      onBoard={opens}
      onBrief={setBrief}
      onNotNow={() => void tell({ outcome: "declined" })}
      onOpenTask={opens === null ? undefined : openBeside(threadRef, opens)}
      onPut={() => void putOnBoard()}
      onTitle={setTitle}
      press={
        presses !== null ? (
          presses.press
        ) : takeable ? (
          <Button
            disabled={taking}
            onClick={() => {
              setTaking(true);
              void take(taskId, mateProjectId).finally(() => setTaking(false));
            }}
            size="sm"
            variant="secondary"
          >
            Take
          </Button>
        ) : row === null ? null : (
          <ReviewPress onOpenChange={task?.onOpenChange} row={row} />
        )
      }
      putBy={
        row !== null
          ? { kind: "origin", origin: row.origin }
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
  // Taken here, the card heads the task: its press and ··· are the head's.
  if (head !== undefined && proposal === null)
    return <TaskAskHead {...head}>{(presses) => view(presses)}</TaskAskHead>;
  return view(null);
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
function ReviewPress({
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
        size="sm"
        variant="secondary"
      >
        Review
        <ArrowUpRightIcon aria-hidden="true" />
      </Button>
    );
  if (onOpenChange === undefined) return null;
  return (
    <Button onClick={() => onOpenChange(change.href)} size="sm" variant="secondary">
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
  dock,
}: {
  readonly ask: BoardAskPayload & { readonly plan: NonNullable<BoardAskPayload["plan"]> };
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly dock: DockProps | null;
}) {
  const { requestId, plan } = ask;
  const mate = useKnownMate(environmentId);
  const location = useMateOfEnvironment(environmentId);
  const mateProjectId = location?.projectId ?? mate?.projectId;
  const answered = useBoardAnswered(ask, location?.orgId ?? undefined);
  const app = useApplicationOfProject(mateProjectId);
  const appId = app?.id ?? null;
  const writes = useBoardTaskWrites(appId);
  const put = useAppTaskPut(appId, requestId);
  const answerBoardAsk = useAtomCommand(threadEnvironment.answerBoardAsk, {
    reportFailure: false,
  });
  const [titles, setTitles] = useState(() => plan.map((task) => task.title));
  const [briefs, setBriefs] = useState(() => plan.map((task) => task.brief));
  const [refusal, setRefusal] = useState<string | null>(null);
  // The tasks this card put, until the engine took them: a Try again tells the engine, never puts again.
  const [putTaskIds, setPutTaskIds] = useState<ReadonlyArray<string> | null>(null);
  const taskIds = ask.taskIds ?? putTaskIds;
  const followed = useFollowedTasks(appId, taskIds, threadRef);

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
    setRefusal(error instanceof Error ? error.message : "The Mate did not take the answer.");
  };
  const putOnBoard = async () => {
    if (putTaskIds !== null) return tell({ outcome: "put", taskIds: putTaskIds });
    if (writes === null || mateProjectId === undefined) return;
    const made = await writes.plan(requestId, {
      from: { mateProjectId, conversationId: threadRef.threadId },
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
      dock={dock}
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
const NO_IDS: ReadonlyArray<string> = [];

function useFollowedTasks(
  appId: string | null,
  taskIds: ReadonlyArray<string> | null,
  /** The conversation the plan's card stands in: each task's title opens it beside it. */
  threadRef: ScopedThreadRef,
) {
  const board = useAppTaskSource("hqAppTasks", taskIds === null ? null : appId);
  const released = useReleaseStanding(taskIds === null ? null : appId);
  const openChanges = useOpenTaskChanges(taskIds === null ? null : appId);
  const setting = board.read.setting;
  const session = useZeropsSessionOptional();
  const personName = useHqPersonNames(session?.activeOrganization?.id);
  const faces = useMateFaces();
  const nowMs = useNowMs(setting.state === "known");
  const offers = useBoardOffers(appId);
  const writes = useBoardTaskWrites(appId);
  const asked = useAppTaskStops(appId, taskIds ?? NO_IDS);
  const placements = useAtomValue(hqPlacementsAtom);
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
      openChanges,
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
        onOpen: opens === null ? undefined : openBeside(threadRef, opens),
        face: row.holder === null ? undefined : faces.get(row.holder.projectId),
        question: row.question,
        answer:
          offers?.tasks?.[row.id]?.answer === true && writes !== null
            ? {
                state: boardAnswerState(asked.stops[row.id]),
                onSend: (text: string) => writes.answer(row.id, text),
              }
            : undefined,
      });
    }
    return followed;
  }, [
    appId,
    asked.stops,
    faces,
    nowMs,
    offers,
    personName,
    placements,
    openChanges,
    released,
    session?.user?.id,
    setting,
    taskIds,
    writes,
    threadRef,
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
  const openChanges = useOpenTaskChanges(taskId === null ? null : appId);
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
  const offers = useBoardOffers(appId);
  const writes = useBoardTaskWrites(appId);
  const asked = useAppTaskStops(appId, taskId === null ? [] : [taskId]);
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
    openChanges,
    released,
    viewerId: session?.user?.id,
    personName,
    mateName: (projectId) => faces.get(projectId)?.name,
  }).lanes;
  // Its one record stands in one lane, whichever it is.
  const shown = Object.values(row).flat()[0];
  if (shown === undefined) return null;
  const answerState = boardAnswerState(asked.stops[taskId]);
  return {
    row: shown,
    question: shown.question,
    answer:
      offers?.tasks?.[taskId]?.answer === true && writes !== null
        ? { state: answerState, onSend: (text: string) => writes.answer(taskId, text) }
        : undefined,
    onOpenChange: (href: string) => {
      void navigate({ href });
    },
  };
}
