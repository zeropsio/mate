/**
 * What the thread's record holds of a row's calls, asked of its server once the row wants it:
 * what they wrote (`threads.fileWrites`), what they printed (`threads.callOutput`). A record never
 * changes once its call ended, so an answer is kept and the same row opened again draws at once.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { use, useEffect, useEffectEvent, useState } from "react";

import type { AccountMemory } from "~/zerops/accountMemory";
import { TimelineRowCtx } from "./timelineContext";

/** What the record holds, by call; null for a call it holds nothing of. */
export type CallRecordMemory<T> = AccountMemory<string, T | null>;

export type AskedRecords<T> =
  | { readonly state: "reading" }
  | { readonly state: "read"; readonly byCall: ReadonlyMap<string, T> }
  | { readonly state: "failed"; readonly again: () => void };

function keyOf(threadRef: ScopedThreadRef, callId: string): string {
  return `${scopedThreadKey(threadRef)}|${callId}`;
}

function remembered<T>(
  memory: CallRecordMemory<T>,
  threadRef: ScopedThreadRef | null,
  callIds: ReadonlyArray<string>,
): ReadonlyMap<string, T> | null {
  if (threadRef === null) return null;
  const byCall = new Map<string, T>();
  for (const callId of callIds) {
    const held = memory.get(keyOf(threadRef, callId));
    if (held === undefined) return null;
    if (held !== null) byCall.set(callId, held);
  }
  return byCall;
}

export function useCallRecords<T>({
  memory,
  callIds,
  wanted,
  ask,
}: {
  readonly memory: CallRecordMemory<T>;
  readonly callIds: ReadonlyArray<string>;
  /** Nothing is asked before the row wants it. */
  readonly wanted: boolean;
  /** The server's answer by call, or null where it gave none. */
  readonly ask: (
    threadRef: ScopedThreadRef,
    callIds: ReadonlyArray<string>,
  ) => Promise<ReadonlyMap<string, T> | null>;
}): AskedRecords<T> {
  const { threadRef } = use(TimelineRowCtx);
  // The calls by their ids, the thread by its key: the same ones asked again ask nothing.
  const asks = `${threadRef === null ? "" : scopedThreadKey(threadRef)}|${callIds.join("|")}`;
  const [told, setTold] = useState<{
    readonly asks: string;
    readonly answered: ReadonlyMap<string, T> | "failed" | null;
  } | null>(null);
  const known = remembered(memory, threadRef, callIds);
  const answered = known ?? (told?.asks === asks ? told.answered : null);
  const read = useEffectEvent((done: () => boolean) => {
    if (threadRef === null || answered !== null) return;
    void ask(threadRef, callIds).then((byCall) => {
      if (byCall !== null)
        for (const callId of callIds)
          memory.set(keyOf(threadRef, callId), byCall.get(callId) ?? null);
      if (!done()) setTold({ asks, answered: byCall ?? "failed" });
    });
  });
  const waits = wanted && answered === null;
  useEffect(() => {
    if (!waits) return;
    let cancelled = false;
    read(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [asks, waits]);
  if (answered === null) return { state: "reading" };
  if (answered === "failed") return { state: "failed", again: () => setTold(null) };
  return { state: "read", byCall: answered };
}
