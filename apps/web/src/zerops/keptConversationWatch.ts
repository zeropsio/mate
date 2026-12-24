/**
 * Whether a conversation kept out of sight (`KeptTimelines`) has changed since it was left. Its list
 * reads nothing until then: it stands as it was shown, which is its conversation as it is.
 */
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { useMemo, useState } from "react";

import { useQueuedMessages } from "../queuedMessageStore";
import { useThread, useThreadDetail, useThreadShell, useThreadStatus } from "../state/entities";
import { useConversationAppChanges } from "./useZeropsChangeLandedEvents";
import { useZeropsLifecycle } from "./useZeropsFeeds";

/**
 * Whether anything its reader (`useWarmTimeline`) derives the conversation from has changed since
 * this was first asked, by identity alone: its thread, detail, shell and status, its project's
 * lifecycle, its application's changes at HQ and its queued messages. What it watches it holds, as
 * its reader would: let go, the last release of the Mate's detail at HQ forgot it in the press that
 * left it, and its return read it again.
 */
export function useKeptConversationChanged(threadKey: string): boolean {
  const ref = useMemo(() => parseScopedThreadKey(threadKey), [threadKey]);
  const now = [
    useThread(ref),
    useThreadDetail(ref),
    useThreadShell(ref),
    useThreadStatus(ref),
    useZeropsLifecycle(ref?.environmentId ?? null, ref?.threadId ?? null),
    useConversationAppChanges(ref?.environmentId).changes,
    useQueuedMessages(threadKey),
  ];
  const [first] = useState(now);
  return now.some((value, index) => !Object.is(value, first[index]));
}
