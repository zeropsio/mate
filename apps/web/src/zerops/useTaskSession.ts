/**
 * A task's session (`taskSession`), read for the Mate living in the conversation's environment and
 * the task it is of (`sessionTaskId`: its brief's, else the one an older conversation's id names,
 * else the one its Mate is on): HQ's navigation for its Mate's
 * latest task, its conversation's active chapter, its application's board (`hqAppTasks`,
 * read again as navigation says its tasks moved) for the task's own record, or, for a task that
 * ended before the board's latest, that record asked of HQ by its id (`hqAppNamedTasks`) — and the person's
 * stop of it, offered by the Board's one Stop rule (`boardOffers`), the same write and the same
 * record the Board's Stop has (`appTaskWrites`). Its Put back is HQ's release, on whose word a crew
 * of the Mate that has the task up next lets go of it.
 */
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import { EnvironmentId, ThreadId, type MateTaskSource } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useAtomValue } from "@effect/atom-react";
import { createContext, use, useEffect, useRef } from "react";

import { hqPlacementsAtom } from "../state/zerops";
import { useEnvironmentThread } from "../state/threads";
import { useMateHeld } from "./accountEnvironments";
import { sessionTaskId, taskSession, type TaskSession } from "./taskSession.logic";
import { useBoardOffers } from "./useBoardTasks";
import {
  useAppTaskSource,
  useAppTaskStops,
  useBoardTaskWrites,
  useTaskRecord,
} from "./useTaskSourceSettings";
import { useReleaseStanding } from "./useAppWork";
import { useKnownMate } from "./useZeropsMates";
import { noticeDoor } from "~/lib/notices";

interface TaskSessionView {
  readonly session: TaskSession;
  /** The application the task is of: its change opens there. */
  readonly appId: string | null;
  /** Stops the task, once confirmed; `null` while it cannot be stopped from here. */
  readonly stop: (() => void) | null;
  /** A taken task's Done, for its taker; `null` where it is not offered. */
  readonly done: (() => void) | null;
  /** A taken task given back to the queue, by its taker or an owner or admin; `null`: not offered. */
  readonly release: (() => void) | null;
}

/** The task whose brief opened the conversation's active run. */
export const TaskAtWorkContext = createContext<string | null>(null);

/** By task: the take its newest brief in the conversation came with (`conversationTakes`). */
export const TaskTakesContext = createContext<Readonly<Record<string, number>>>({});

/**
 * What a press on a task names: the take its card shows, else the state the Board shows. HQ
 * refuses a press on an earlier take and says who has the task now.
 */
export const pressBasis = (
  take: number | null | undefined,
  basis: string | undefined,
): string | undefined => (take == null ? basis : String(take));

/** HQ's placements, and the project of the Mate living in the environment. */
function useMatePlacement(environmentId: EnvironmentId) {
  return {
    projectId: useKnownMate(environmentId)?.projectId,
    placements: useAtomValue(hqPlacementsAtom),
  };
}

/** The project of the Mate living in the environment; `undefined` while not known. */
export const useMateProjectId = (environmentId: EnvironmentId): string | undefined =>
  useKnownMate(environmentId)?.projectId;

/** The application the Mate living in the environment is of; `null` while not known, or none. */
export function useMateAppId(environmentId: EnvironmentId): string | null {
  const { projectId, placements } = useMatePlacement(environmentId);
  return (projectId === undefined ? undefined : placements?.get(projectId))?.appId ?? null;
}

export function useTaskSession(
  task: MateTaskSource,
  environmentId: EnvironmentId,
  conversationId: string,
  /** HQ's id of the task its brief carries; `null` where it carries none (an older server's). */
  brief: string | null,
  /**
   * This reader says HQ's refusal of the stop: the one surface that stands for the task whatever
   * scrolled (`MateTaskWatch`), so a refusal is said once however many surfaces read the session.
   */
  announce = false,
  /** The take the card shows, `null` where it names none; left out: its newest brief's here. */
  cardTake?: number | null,
): TaskSessionView {
  const takes = use(TaskTakesContext);
  const { projectId, placements } = useMatePlacement(environmentId);
  const working = use(TaskAtWorkContext) === (brief ?? task.title);
  const placement = projectId === undefined ? undefined : placements?.get(projectId);
  // Not known while the Mate, HQ's placements or its record's task are not read.
  const current =
    projectId === undefined || placements === null ? undefined : placement?.mate?.task;
  const taskId = sessionTaskId({ brief, conversationId, current });
  const appId = placement?.appId ?? null;
  const { record, listed, boardKnown } = useTaskRecord(appId, taskId);
  const released = useReleaseStanding(appId);
  // The one Stop rule (`stopTaskPermission`): whoever may act on any task, its putter, or its taker.
  const offers = useBoardOffers(appId);
  const stops = useAppTaskStops(appId, taskId === null ? [] : [taskId], announce ? "every" : null);
  const stop = taskId === null ? undefined : stops.stops[taskId];
  const session = taskSession({
    source: task,
    taskId,
    current,
    working,
    record,
    // Its record off the Board's read: merged, nothing more said; before that read lands, unknown.
    released: listed !== undefined ? released(listed) : boardKnown ? "merged" : undefined,
    canStop: taskId !== null && offers?.tasks?.[taskId]?.stop === true,
    stop,
  });
  // HQ's refusal of this stop, said once as it lands: one that stood before this view is not news.
  const said = useRef(stop);
  useEffect(() => {
    if (stop === said.current) return;
    said.current = stop;
    if (announce && (stop?.kind === "failed" || stop?.kind === "unresolved"))
      noticeDoor.add({ type: "error", title: stop.words });
  }, [announce, stop]);
  const offer = taskId === null ? undefined : offers?.tasks?.[taskId];
  const writes = useBoardTaskWrites(appId);
  const take = cardTake === undefined && taskId !== null ? takes[taskId] : cardTake;
  const basis = pressBasis(take, offer?.basis);
  // A taken task's chat offers Done and Release; its Stop stays on the Board.
  const taken = offer?.done === true || offer?.release === true;
  return {
    session,
    appId,
    stop: session.stoppable && taskId !== null && !taken ? () => stops.stop(taskId) : null,
    done:
      offer?.done === true && taskId !== null && writes !== null
        ? () => void writes.done(taskId, basis)
        : null,
    // HQ's refusal is the task's own write record, said above.
    release:
      offer?.release === true && taskId !== null && writes !== null
        ? () => void writes.release(taskId, basis)
        : null,
  };
}

/**
 * A task's Mark done where a list offers it beside its Mate's reply (a Needs you row), its Board
 * read while it is drawn: the press its conversation's card makes, offered where the Board offers
 * it (`useBoardOffers`), and where HQ's answer to it stands. `asked`: the take its row's ask is of.
 */
export function useTaskMarkDone(
  appId: string | null,
  taskId: string | undefined,
  asked: string | undefined,
): MarkDoneView {
  useAppTaskSource("hqAppTasks", appId);
  const offers = useBoardOffers(appId);
  const writes = useBoardTaskWrites(appId);
  const { stops } = useAppTaskStops(appId, taskId === undefined ? [] : [taskId], "task-done");
  if (taskId === undefined) return markDoneView(null, undefined);
  const offer = offers?.tasks?.[taskId];
  const offered = writes !== null && offer?.done === true;
  return markDoneView(
    offered ? () => void writes.done(taskId, asked ?? offer.basis) : null,
    stops[taskId],
  );
}

export interface MarkDoneView {
  /** `null` where the Board does not offer it. */
  readonly press: (() => void) | null;
  readonly busy: boolean;
  /** Why the last press did not mark it done. */
  readonly failure: string | null;
}

/** The task's record holds its latest write of any kind; only a Mark done's says anything here. */
export function markDoneView(
  offered: (() => void) | null,
  action: TaskWriteAction | undefined,
): MarkDoneView {
  const own = action?.verb === "task-done" ? action : undefined;
  return {
    press: offered,
    busy: own?.kind === "working",
    failure: own?.kind === "failed" || own?.kind === "unresolved" ? own.words : null,
  };
}

/**
 * A Mate's reply to a task, whole, where a list opens it (a Needs you row): its conversation's last
 * finished words, read while drawn with the Mate held connected; `undefined` until read.
 */
export function useTaskReply(
  environmentId: string | undefined,
  threadId: string | undefined,
): string | undefined {
  const environment = environmentId === undefined ? null : EnvironmentId.make(environmentId);
  useMateHeld(environment);
  const thread = useEnvironmentThread(
    environment,
    threadId === undefined ? null : ThreadId.make(threadId),
  );
  const detail = Option.getOrUndefined(thread.data);
  return detail?.messages.findLast((message) => message.role === "assistant" && !message.streaming)
    ?.text;
}
