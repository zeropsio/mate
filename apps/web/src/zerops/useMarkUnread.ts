/** Marks a conversation's last answer unread again; none before its first answer. */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { useThreadShell } from "~/state/entities";
import { useUiStateStore } from "~/uiStateStore";

/** When its last turn finished: what "unread" is counted from. */
const answeredAtOf = (shell: EnvironmentThreadShell | null) =>
  shell?.latestTurn?.completedAt ?? null;

export function useMarkUnread(thread: ScopedThreadRef | null): (() => void) | null {
  const answeredAt = useThreadShell(thread, answeredAtOf);
  const markThreadUnread = useUiStateStore((store) => store.markThreadUnread);
  if (thread === null || answeredAt === null) return null;
  return () => markThreadUnread(scopedThreadKey(thread), answeredAt);
}
