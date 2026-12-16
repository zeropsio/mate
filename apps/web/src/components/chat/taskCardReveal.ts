/**
 * A conversation opened at a task's head (`headedTask`): `?task=<HQ's id of it>` on the
 * conversation's address, where the Board's Open its conversation and a task's "Read its reply" go,
 * so a reload or a shared link lands there too. Once the list has placed itself and holds the
 * card's row, the row is scrolled into view (the list's own way there, so it stops following its
 * end) and the address drops the task, so nothing scrolls there again. A card in turns the list has
 * not read is read back to a page at a time, as an ask's card is (`revealStep`); one no turn holds
 * drops the task from the address. A pending message stands for a brief still queued behind
 * another task's turn.
 */
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { revealStep } from "../ask/askReveal.logic";
import { headedTask, type MessagesTimelineRow } from "./MessagesTimeline.logic";

/** HQ's ids are short; anything else names no task. */
const TASK_ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** The conversation route's search: the task whose card it opens at, if any. */
export function taskCardSearch(raw: Record<string, unknown>): { readonly task?: string } {
  return typeof raw.task === "string" && TASK_ID.test(raw.task) ? { task: raw.task } : {};
}

/** The conversation's earlier turns, as its list reads them (`MessagesTimeline`'s `loadEarlier`). */
interface EarlierTurns {
  readonly loading: boolean;
  readonly from?: string | undefined;
  readonly onLoadEarlier: () => void;
}

/** Scrolls to the card of the task the address names (`taskCardSearch`), once its row is there. */
export function useTaskCardReveal(
  rows: ReadonlyArray<MessagesTimelineRow>,
  placed: boolean,
  scrollTo: (index: number) => void,
  earlier: EarlierTurns | null,
): void {
  const taskId = useSearch({ strict: false, select: (search) => taskCardSearch(search).task });
  const navigate = useNavigate();
  // The page of earlier turns this reveal asked for: where the read turns began then, and whether
  // it was seen on its way since.
  const asked = useRef<{ task: string; from: string; seenLoading: boolean } | null>(null);
  const loading = earlier?.loading === true;
  const from = earlier === null ? null : (earlier.from ?? `rows:${String(rows.length)}`);
  const onLoadEarlier = earlier?.onLoadEarlier;
  useEffect(() => {
    if (taskId === undefined || !placed) return;
    const mine = asked.current?.task === taskId ? asked.current : null;
    if (mine !== null && loading) mine.seenLoading = true;
    const step = revealStep({
      index: rows.findIndex(
        (row) =>
          headedTask(row)?.taskId === taskId ||
          (row.kind === "message" && row.message.queued === true && row.message.taskId === taskId),
      ),
      earlier: from === null ? null : { from, loading },
      asked: mine,
      elsewhere: false,
      known: true,
      // A task's head is drawn from its row alone, never from where its changes are drawn.
      reading: false,
    });
    const drop = () => {
      asked.current = null;
      void navigate({ to: ".", replace: true, search: ({ task: _shown, ...rest }) => rest });
    };
    switch (step.kind) {
      case "show":
        drop();
        scrollTo(step.index);
        return;
      case "read-earlier":
        asked.current = { task: taskId, from: from ?? "", seenLoading: false };
        onLoadEarlier?.();
        return;
      case "gone":
      case "unread":
      case "elsewhere":
        drop();
        return;
      case "wait":
        return;
    }
  }, [from, loading, navigate, onLoadEarlier, placed, rows, scrollTo, taskId]);
}
