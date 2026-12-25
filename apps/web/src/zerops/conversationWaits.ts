/**
 * How long the conversation on the page has been waited for: the wait goes on across the surfaces
 * that draw it (the route's stage, then the conversation's own view), so its line and what else
 * waits with it count from its beginning.
 */
import { createContext, use, useEffect, useState } from "react";

/** A conversation waited for this long is no quick opening: its wait says who is waited for. */
export const LONG_WAIT_MS = 4_000;

/** The conversation last waited for, and since when. */
interface Waited {
  readonly projectId: string | undefined;
  readonly since: number;
  /** When the surface drawing it left, until another draws it on. */
  leftAt: number | null;
}
const WAIT_CARRIES_MS = 250;

export type ConversationWaits = { current: Waited | null };

/** The page's waits, given by its opening (`ConversationOpeningProvider`). */
export const ConversationWaitsContext = createContext<ConversationWaits | null>(null);

export function waitGoesOn(
  last: Waited | null,
  projectId: string | undefined,
  now: number,
): boolean {
  return (
    last !== null &&
    (last.leftAt === null || now - last.leftAt < WAIT_CARRIES_MS) &&
    (last.projectId === undefined || projectId === undefined || last.projectId === projectId)
  );
}

export function waitedFor(waits: ConversationWaits, projectId: string | undefined): number {
  const now = performance.now();
  const last = waits.current;
  const goesOn = waitGoesOn(last, projectId, now);
  waits.current = {
    projectId: projectId ?? (goesOn ? last?.projectId : undefined),
    since: goesOn && last !== null ? last.since : now,
    leftAt: null,
  };
  return now - waits.current.since;
}

/** Whether this Mate's conversation came to be waited for past `LONG_WAIT_MS`. */
export function useLongWait(projectId: string | undefined): boolean {
  const waits = use(ConversationWaitsContext);
  const [longFor, setLongFor] = useState<string>();
  useEffect(() => {
    const since = waits?.current?.since;
    if (projectId === undefined || since === undefined) return;
    if (!waitGoesOn(waits?.current ?? null, projectId, performance.now())) return;
    const timer = setTimeout(
      () => {
        if (waitGoesOn(waits?.current ?? null, projectId, performance.now())) setLongFor(projectId);
      },
      Math.max(0, since + LONG_WAIT_MS - performance.now()),
    );
    return () => clearTimeout(timer);
  }, [projectId, waits]);
  return projectId !== undefined && longFor === projectId;
}
