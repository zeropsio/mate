/**
 * A task's head as its conversation reads it: its session and presses (`useTaskActs`), where it
 * came from (`usePutOrigin`), and its ways behind ··· (`taskWaysOf`). Its chapter's heading draws
 * them (`MateTaskCard`), and so does a crew's card that is the task's one card in its chapter
 * (`TaskHeadWays`); it imports no card, so either may read it.
 */
import { taskWorkKey } from "@t3tools/shared/hqWork";
import { mateTaskSourceLink, type EnvironmentId, type MateTaskSource } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, use } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";
import { pullRequestName, type ConversationTask } from "~/zerops/automatedMate.logic";
import type { TaskSession } from "~/zerops/taskSession.logic";
import { useTaskSession } from "~/zerops/useTaskSession";
import { useOpenTaskConversation } from "~/zerops/useBoardTasks";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useHqPersonNames, usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useMateRow } from "~/zerops/useMateRow";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { putOrigin } from "./projectAutomation/taskBoard.logic";
import { type TaskHeadWay, taskChapterPress, taskHeadWays } from "./taskChapter.logic";

/** Where a task stands on its application's Board: its sheet opens there (`?work=t:<id>`). */
export interface TaskOnBoard {
  readonly groupId: string;
  readonly taskId: string;
}

/** What the reader may do with a task from its conversation; each absent where it is not offered. */
export interface TaskActs {
  /** Where its panel opens on the Board; `null` while not known: nothing to press. */
  readonly board: TaskOnBoard | null;
  /** Stops it, asked first: an automated Mate's task, for an Owner or Admin while it can stop. */
  readonly onStop?: (() => void) | undefined;
  /** A task the person took: marks it done (its taker), or puts it back on the Board's queue. */
  readonly onDone?: (() => void) | undefined;
  readonly onRelease?: (() => void) | undefined;
}

export const NO_ACTS: TaskActs = { board: null };

/** A task's session and its presses, as its card and its bar read them (`useTaskSession`). */
export function useTaskActs(
  task: ConversationTask,
  environmentId: EnvironmentId,
  conversationId: string,
  announce = false,
  take?: number | null,
): { readonly session: TaskSession; readonly appId: string | null; readonly acts: TaskActs } {
  const watching = use(ConversationWatchContext);
  const { session, appId, stop, done, release } = useTaskSession(
    task.source,
    environmentId,
    conversationId,
    task.taskId,
    !watching && announce,
    take,
  );
  return {
    session,
    appId,
    acts: {
      board:
        appId === null || session.taskId === null
          ? null
          : { groupId: appId, taskId: session.taskId },
      onStop: watching ? undefined : (stop ?? undefined),
      onDone: watching ? undefined : (done ?? undefined),
      onRelease: watching ? undefined : (release ?? undefined),
    },
  };
}

/** Where a task came from, said by the reader's client where its source names nobody it knows. */
export interface TaskCardOrigin {
  readonly words: string;
  /** Who put it on the Board: their disc stands for the words, which are its tooltip. */
  readonly putBy?: string | undefined;
  /** Their user id: their face is the one every surface draws for them (`BoardPersonMark`). */
  readonly putter?: string | undefined;
  /** The reader put it: its chapter says nothing of where it came from, nor who put it. */
  readonly here?: boolean;
  /** Opens the chat it was put from. */
  readonly onOpen?: () => void;
}

/** A task's ways behind ··· (`taskHeadWays`), from its session, its acts and where it came from. */
export function taskWaysOf(
  task: MateTaskSource,
  session: TaskSession,
  acts: TaskActs,
  origin: TaskCardOrigin | undefined,
  press: ReturnType<typeof taskChapterPress>,
) {
  const link = mateTaskSourceLink(task);
  const { pullRequest } = session;
  return taskHeadWays({
    press,
    done: acts.onDone !== undefined,
    release: acts.onRelease !== undefined,
    stop: acts.onStop !== undefined,
    board: acts.board !== null,
    chat: origin?.onOpen !== undefined,
    links: [
      ...(link === null ? [] : [link]),
      ...(pullRequest === null
        ? []
        : [{ url: pullRequest.url, words: `${pullRequestName(pullRequest)} on GitHub` }]),
    ],
  });
}

/** A taken task's head, as a crew's card in its chapter carries it (`TaskHeadWays`). */
export interface TaskWaysRead {
  /** Mark done is the head's one press: done by hand, its Mate replied without a change. */
  readonly done: boolean;
  /** Its ways behind ···, but Stop, which asks first on the task's own head and sheet. */
  readonly ways: ReadonlyArray<{ readonly label: string; readonly way: TaskHeadWay }>;
  readonly onWay: (way: TaskHeadWay) => void;
}

/**
 * A taken task's press and ways, for a crew's card in its chapter that is the task's one card
 * there (`crewCardTasks`): its chapter's heading draws nothing, so the card carries them.
 */
export function TaskHeadWays({
  children,
  ...props
}: TaskHeadOf & { readonly children: (ways: TaskWaysRead) => ReactNode }) {
  const head = useTaskHead(props);
  const navigate = useNavigate();
  const { acts, origin, session } = head;
  const press = taskChapterPress(session, acts.onDone !== undefined);
  const ways = taskWaysOf(props.task, session, acts, origin, press).filter(
    ({ way }) => way.kind !== "stop",
  );
  const onWay = (way: TaskHeadWay) => {
    switch (way.kind) {
      case "done":
        return acts.onDone?.();
      case "release":
        return acts.onRelease?.();
      case "stop":
        return;
      case "board":
        if (acts.board !== null)
          void navigate({
            to: "/group/$groupId/board",
            params: { groupId: acts.board.groupId },
            search: { work: taskWorkKey(acts.board.taskId) },
          });
        return;
      case "chat":
        return origin?.onOpen?.();
      case "link":
        window.open(way.url, "_blank", "noreferrer");
        return;
    }
  };
  return children({ done: press?.kind === "done", ways, onWay });
}

/** A task's head where it is read: the task, its id, and where its conversation stands. */
export interface TaskHeadOf {
  readonly task: MateTaskSource;
  /** HQ's id of the task, as its brief says; `null`: the one the conversation's id names. */
  readonly taskId: string | null;
  readonly environmentId: EnvironmentId;
  readonly conversationId: string;
  /** The take the card shows; `null`: it names none. Left out: its newest brief's here. */
  readonly take?: number | null;
}

/** What a task's head says and offers: its session, where it stands, its presses, where it came from. */
export function useTaskHead({ task, taskId, environmentId, conversationId, take }: TaskHeadOf) {
  const { session, acts } = useTaskActs(
    { source: task, taskId },
    environmentId,
    conversationId,
    false,
    take,
  );
  const origin = usePutOrigin(task);
  return { session, acts, origin };
}

/**
 * Where a task a person put on the Board came from, in the reader's words: who put it, and for one
 * put from a chat whose chat it was, with the way back to that chat where the reader's list holds
 * its Mate; a New task put on the Board itself has none. `undefined` for every other source, which
 * names itself.
 */
function usePutOrigin(task: MateTaskSource): TaskCardOrigin | undefined {
  const session = useZeropsSessionOptional();
  const personName = useHqPersonNames(session?.activeOrganization?.id);
  const named = usePersonNames(session?.activeOrganization?.id);
  const { listing } = useZeropsCandidates();
  const openConversation = useOpenTaskConversation();
  const mate = useMateRow(task.kind === "conversation" ? task.mateProjectId : undefined);
  if (task.kind !== "conversation" && task.kind !== "board") return undefined;
  const held =
    task.kind === "conversation" &&
    heldCandidates(listing).rows.some((row) => row.project.id === task.mateProjectId);
  const origin = putOrigin(task, {
    viewerId: session?.user?.id,
    personName,
    mateName: () => (held ? mate.name : undefined),
  });
  const { conversation } = origin;
  return {
    words: origin.full,
    putBy: named(task.putBy) ?? origin.putBy ?? undefined,
    putter: task.putBy,
    here: task.putBy === session?.user?.id,
    ...(conversation === null ? {} : { onOpen: () => openConversation(conversation) }),
  };
}
