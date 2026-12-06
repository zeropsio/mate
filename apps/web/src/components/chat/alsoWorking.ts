/**
 * What Send's hover says while you type in one of a Mate's chats and it works in another: both
 * change the same files. Nothing is refused — two chats are two terminals on one tree — it only
 * says so (S6, the owner's pick on the "Composer Strips" board, 2026-10-12).
 */
import { useAtomValue } from "@effect/atom-react";
import { resolvePrimaryConversation } from "@t3tools/client-runtime/zerops";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useMemo } from "react";

import { useThreadShells } from "~/state/entities";
import { environmentActivitiesAtom } from "~/zerops/mateActivityAtoms";
import { useZeropsMate } from "~/zerops/useZeropsMates";

function createdAtOf(thread: Pick<EnvironmentThreadShell, "createdAt">): number {
  const parsed = Date.parse(thread.createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * One Mate's live chats: the main chat first, then the others in the order they were started.
 */
function mateChats(
  threads: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyArray<EnvironmentThreadShell> {
  const { primary, hidden } = resolvePrimaryConversation(threads);
  if (primary === undefined) return [];
  const others = [...hidden].toSorted(
    (left, right) => createdAtOf(left) - createdAtOf(right) || left.id.localeCompare(right.id),
  );
  return [primary, ...others];
}

/** The main chat is named first; otherwise the first other chat that works. */
function alsoWorkingLine(input: {
  readonly mateName: string;
  /** The Mate's chats, main first (`mateChats`). */
  readonly chats: ReadonlyArray<EnvironmentThreadShell>;
  readonly currentThreadId: ThreadId | null;
  readonly typing: boolean;
  readonly activityByThread: ReadonlyMap<ThreadId, ZeropsAgentActivity>;
}): string | null {
  if (!input.typing) return null;
  const index = input.chats.findIndex(
    (chat) =>
      chat.id !== input.currentThreadId && input.activityByThread.get(chat.id)?.kind === "working",
  );
  if (index < 0) return null;
  const where = index === 0 ? "your main chat" : `‘${input.chats[index]!.title}’`;
  return `${input.mateName} is also working in ${where}, on the same files`;
}

export function useAlsoWorkingHint({
  environmentId,
  currentThreadId,
  typing,
}: {
  readonly environmentId: EnvironmentId;
  readonly currentThreadId: ThreadId | null;
  readonly typing: boolean;
}): string | null {
  const whoLivesHere = useZeropsMate(environmentId);
  const shells = useThreadShells();
  const activityByThread = useAtomValue(environmentActivitiesAtom(environmentId));
  const mateName = whoLivesHere.kind === "mate" ? whoLivesHere.mate.name : null;
  return useMemo(() => {
    if (mateName === null) return null;
    return alsoWorkingLine({
      mateName,
      chats: mateChats(shells.filter((thread) => thread.environmentId === environmentId)),
      currentThreadId,
      typing,
      activityByThread,
    });
  }, [currentThreadId, environmentId, mateName, shells, typing, activityByThread]);
}
