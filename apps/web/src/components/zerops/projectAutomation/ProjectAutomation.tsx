/**
 * An application's Board on its page: its box and every lane, read from HQ and read again by the
 * data layer as HQ's navigation says their tasks moved (`hqTaskBoardRefresh`). Where its tasks come
 * from, and who takes them by themselves, is the project's Automation page. */
import { couldntRead } from "@t3tools/client-runtime/zerops/hq";
import { changeStandingLine } from "@t3tools/client-runtime/zerops";
import { shownMateVisibilitiesAtom } from "@t3tools/client-runtime/data";
import { useNavigate } from "@tanstack/react-router";
import { useContext, useMemo, useState, type ReactNode } from "react";

import { openCodeChanges } from "~/components/chat/draftlessPanel";

import { usePool, type PoolMate } from "../automation/useProjectAutomation";
import {
  useAppTaskSource,
  useAppTaskStops,
  useBoardTaskWrites,
} from "~/zerops/useTaskSourceSettings";
import { useReleaseStanding, useStageStanding } from "~/zerops/useAppWork";
import {
  useBoardOffers,
  useOpenTaskConversation,
  takenConversationsAtom,
  type BoardFace,
} from "~/zerops/useBoardTasks";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useAppNeedsYou, type AppNeedsYou } from "~/zerops/useNeedsYou";
import { useOpenMate } from "~/zerops/useOpenMate";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrewOnTask } from "~/zerops/crew/useBoardCrewGive";
import { useNowMs } from "~/zerops/useNowMs";
import { usePutBackInLine } from "~/zerops/useComposerTask";
import { useAccountOrgId } from "~/zerops/accountData";
import { RegistryContext, useAtomValue } from "@effect/atom-react";

import { lineChangeKey } from "../system/ChangeRow.logic";
import { BoardLanes, type BoardWayFacts } from "./BoardList";
import type { NewTaskAt } from "./NewBoardTask";
import type { BoardChangesView, BoardView } from "./boardView";
import { useTaskFacts } from "./useTaskFacts";
import { useTaskTake } from "./useTaskTake";
import { boardOf, taskRowPress, taskWordsPress, type BoardRow } from "./taskBoard.logic";
import { saveKeptWords, wordsDraftOf } from "./wordsDraft";

/**
 * An application's Board, as both its pages read them: HQ's tasks of it, each Mate's face on it, a
 * pool Mate's too, and what waits on the reader.
 */
export function useAppBoard(groupId: string): {
  readonly board: BoardView;
  readonly waits: AppNeedsYou;
} {
  const { pool } = usePool(groupId);
  const waits = useAppNeedsYou(groupId);
  const board = useTaskBoard(groupId, pool);
  return { board, waits };
}

/**
 * An application's Board at a glance, for its card on the Overview: what is under way (Drafts)
 * and what nobody has started (Backlog), each task the row the Board makes of it (`boardOf`), from
 * HQ's tasks of the application as the card read them, and nothing the other lanes need: where a
 * merged change went, the reader's offers.
 */
export interface BoardGlance {
  readonly progress: ReadonlyArray<BoardRow>;
  readonly queued: ReadonlyArray<BoardRow>;
  /** A Mate's face by its project: a pool Mate's, or a person's own; `undefined` unknown. */
  readonly faceOf: (projectId: string) => BoardFace | undefined;
}

/** HQ's tasks of an application, as the Board reads them (`boardOf`). */
export type BoardTasks = Parameters<typeof boardOf>[0];

export function useBoardGlance(groupId: string, tasks: BoardTasks): BoardGlance {
  const { pool } = usePool(groupId);
  const { facts, faces } = useTaskFacts(groupId, tasks);
  const nowMs = useNowMs();
  const { lanes } = useMemo(() => boardOf(tasks, nowMs, facts), [tasks, nowMs, facts]);
  return {
    progress: lanes.progress,
    queued: lanes.queued,
    faceOf: (projectId) => {
      const mate = pool.find((each) => each.projectId === projectId);
      return mate ?? faces.get(projectId);
    },
  };
}

/**
 * How many automated Mates the project has, for what is offered to run on them; `null` while the
 * listing, read only in part, may still hold one.
 */
export function useAutomatedMateCount(groupId: string): number | null {
  const { mates, complete } = useAutomatedMatePool(groupId);
  return mates.length > 0 || complete ? mates.length : null;
}

/** Whether the listing has finished can distinguish a full pool from its first arrivals. */
function useAutomatedMatePool(groupId: string) {
  const { pool, complete } = usePool(groupId);
  return { mates: pool, complete };
}

/**
 * The application's Board: HQ's tasks of it, read while the section is drawn (and again by the
 * data layer as its Board revision or its pool's tasks move), live rows moving with navigation;
 * who and which Mate each task names; and what the reader may do with each task (`boardOffers`) — Take into one of their own Mates, Release, Done, Stop (asked in
 * its panel first) — each task's writes its own record (`appTaskWrites`), the one its conversation
 * reads too.
 */
function useTaskBoard(groupId: string, pool: ReadonlyArray<PoolMate>): BoardView {
  const tasks = useAppTaskSource("hqAppTasks", groupId);
  const { changes } = useHqAppDetail(groupId);
  const changeLabels = useMemo(
    () =>
      new Map(
        changes?.map((change) => [
          lineChangeKey({ number: change.number }),
          changeStandingLine(change)?.numberLabel ?? `#${change.number}`,
        ]),
      ),
    [changes],
  );
  const released = useReleaseStanding(groupId);
  const onStage = useStageStanding(groupId);
  const nowMs = useNowMs();
  const navigate = useNavigate();
  const offers = useBoardOffers(groupId);
  const writes = useBoardTaskWrites(groupId);
  const registry = useContext(RegistryContext);
  const orgId = useAccountOrgId();
  const openConversation = useOpenTaskConversation();
  const [asking, setAsking] = useState<string | null>(null);
  // The task whose words stand open in its panel, edited or told, and whether a save went since.
  const [words, setWords] = useState<{
    readonly taskId: string;
    readonly kind: "editing" | "telling";
    readonly sent: boolean;
  } | null>(null);
  const setting = tasks.read.setting;
  const held = setting.state === "known" ? setting.held : null;
  const { facts, faces } = useTaskFacts(groupId, held);
  const shownIds = useMemo(() => (held === null ? [] : held.map((task) => task.id)), [held]);
  // Take, as every place a task stands offers it; also whether each Mate holding a task is at work.
  const take = useTaskTake(groupId, { taskIds: shownIds, held });
  // Put back in line, on a task that ended stopped or dropped: its put stands in the task's press.
  const putBack = usePutBackInLine(groupId, held);
  const { takeable, takeMenuOf } = take;
  // The crew of the reader's Mate that holds each row's task, which the row and its sheet name.
  const crewOnOf = useCrewOnTask(takeable);
  // Where the Board's taken tasks' conversations open, from the Mates its own rows name.
  const takenConversations = useAtomValue(
    takenConversationsAtom(
      [
        ...new Set(
          held?.flatMap((task) =>
            task.taker?.kind === "person" ? [task.taker.mateProjectId] : [],
          ),
        ),
      ]
        .sort()
        .join(","),
    ),
  );
  // Whether each Mate a taken task's crew works in opens for the reader, as HQ says it.
  const crewMates = useMemo(
    () =>
      [
        ...new Set(
          held?.flatMap((task) =>
            task.taker?.kind === "person" && task.progress != null
              ? [task.taker.mateProjectId]
              : [],
          ),
        ),
      ]
        .sort()
        .join(","),
    [held],
  );
  const crewOpens = useAtomValue(shownMateVisibilitiesAtom(crewMates));
  const openMate = useOpenMate();
  // The Board's first paint waits until HQ said where each merged task's change stands, so no row
  // moves lanes as that lands; a task that merges later stands merged until HQ answers for it.
  const [paintedFor, setPaintedFor] = useState<string | null>(null);
  const placed =
    held !== null &&
    (paintedFor === groupId ||
      held.every((task) => task.state !== "merged" || released(task) !== undefined));
  if (placed && paintedFor !== groupId) setPaintedFor(groupId);
  const board = useMemo(() => {
    if (held === null || !placed) return null;
    return boardOf(held, nowMs, {
      ...facts,
      puts: offers?.put,
      changeLabels,
      released,
      onStage,
      takenConversation: (taskId) => takenConversations.get(taskId),
      mateOpens: (projectId) => crewOpens[projectId] === "open",
    });
  }, [
    held,
    placed,
    nowMs,
    facts,
    offers?.put,
    changeLabels,
    released,
    onStage,
    takenConversations,
    crewOpens,
  ]);
  const stops = useAppTaskStops(groupId, shownIds);
  const poolFaces = useMemo(
    () => new Map(pool.map((mate) => [mate.projectId, mate] as const)),
    [pool],
  );
  return {
    appId: groupId,
    read:
      board !== null
        ? {
            state: "known",
            board,
            unread: setting.state === "known" ? setting.unread : undefined,
          }
        : setting.state === "failed"
          ? { state: "failed", words: couldntRead("its tasks", setting.words) }
          : setting.state === "withheld"
            ? { state: "none" }
            : { state: "reading" },
    onReadAgain: tasks.again,
    onOpen: (route) => {
      void navigate({ href: route });
    },
    onOpenConversation: openConversation,
    onOpenCrew: (projectId) => {
      openMate({ projectId }, (conversation) => {
        openCrewTab(conversation);
      });
    },
    onOpenCode: (projectId) => {
      openMate({ projectId }, (conversation) => {
        openCodeChanges(conversation);
      });
    },
    faceOf: (projectId) => poolFaces.get(projectId) ?? faces.get(projectId),
    crewOnOf,
    verbs:
      offers === undefined
        ? undefined
        : {
            offerOf: (taskId) => offers.tasks?.[taskId],
            takeMenuOf,
            pressOf: (taskId) =>
              taskRowPress({
                taskId,
                asking,
                action: putBack.writeOf(taskId) ?? take.writeOf(taskId),
              }),
            onAsk: (taskId) => {
              setAsking(taskId);
            },
            onKeep: () => {
              setAsking(null);
            },
            onStop: (taskId) => {
              setAsking(null);
              stops.stop(taskId);
            },
            onTake: take.onTake,
            onGive: take.onGive,
            onRelease: (taskId) => {
              void writes?.release(taskId, offers.tasks?.[taskId]?.basis);
            },
            onDone: (taskId) => {
              void writes?.done(taskId, offers.tasks?.[taskId]?.basis);
            },
            onApprove: (taskId, wordsMark) => {
              void writes?.approve(taskId, wordsMark);
            },
            onDismiss: (taskId) => {
              void writes?.dismiss(taskId, offers.tasks?.[taskId]?.wordsMark);
            },
            onRetry: (taskId) => {
              void writes?.retry(taskId, offers.tasks?.[taskId]?.basis);
            },

            onDropNeed: (taskId, neededId) => {
              void writes?.dropNeed(taskId, neededId, offers.tasks?.[taskId]?.wordsMark);
            },
            onPutBack: putBack.press,
            wordsOf: (taskId) =>
              taskWordsPress({ taskId, open: words, action: stops.stops[taskId] }),
            onWords: (taskId, kind) => {
              setWords({ taskId, kind, sent: false });
            },
            onWordsClose: () => {
              setWords(null);
            },
            onSaveWords: (taskId, request) => {
              setWords({ taskId, kind: "editing", sent: true });
              void saveKeptWords(
                registry,
                wordsDraftOf(orgId, taskId),
                () => writes?.edit(taskId, request),
                () =>
                  setWords((now) =>
                    now?.taskId === taskId && now.kind === "editing" ? null : now,
                  ),
              );
            },
          },
  };
}

/** The Board's page's list: the box and every lane. */
export function ProjectAutomationView({
  board,
  changes,
  head,
  newTask,
}: {
  readonly board: BoardView;
  readonly changes?: BoardChangesView | undefined;
  /** What stands over the lanes (`BoardLanes`' head). */
  readonly head?: ((way: BoardWayFacts | null) => ReactNode) | undefined;
  /** New task as it stands at a place (`BoardLanes`). */
  readonly newTask?: ((at: NewTaskAt) => ReactNode) | undefined;
}) {
  return (
    <section
      aria-label="Board"
      // The lanes keep the box rows' inset whether the box stands or not: nothing moves as it comes.
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8"
      data-zerops-surface="project-automation"
    >
      <BoardLanes board={board} changes={changes} head={head} newTask={newTask} />
    </section>
  );
}
