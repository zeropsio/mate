/**
 * A conversation opened at a task's head (`headedTask`): `?task=<HQ's id of it>` on the
 * conversation's address, which a Take and the Board's Open its conversation go to, so a reload or
 * a shared link lands there too. Once the list has placed itself and holds the card's row, the row is scrolled into view (the
 * list's own way there, so it stops following its end) and the address drops the task, so nothing
 * scrolls there again. A brief still queued behind another task's turn has no card yet: its pending
 * message stands for it. A card the list does not hold yet (one above what is read) waits for its
 * row; nothing moves meanwhile.
 */
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect, useMemo, useRef } from "react";

import {
  selectThreadRightPanelState,
  useRightPanelStore,
  type WorkReference,
} from "~/rightPanelStore";

import { changeCardId } from "../ask/askReveal";
import { headedTask, type MessagesTimelineRow } from "./MessagesTimeline.logic";

/** HQ's ids are short; anything else names no task. */
const TASK_ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** The conversation route's search: the task whose card it opens at, if any. */
export function taskCardSearch(raw: Record<string, unknown>): { readonly task?: string } {
  return typeof raw.task === "string" && TASK_ID.test(raw.task) ? { task: raw.task } : {};
}

/** Scrolls to the card of the task the address names (`taskCardSearch`), once its row is there. */
export function useTaskCardReveal(
  rows: ReadonlyArray<MessagesTimelineRow>,
  placed: boolean,
  scrollTo: (index: number) => void,
): void {
  const taskId = useSearch({ strict: false, select: (search) => taskCardSearch(search).task });
  const navigate = useNavigate();
  useEffect(() => {
    if (taskId === undefined || !placed) return;
    const index = rows.findIndex(
      (row) =>
        headedTask(row)?.taskId === taskId ||
        (row.kind === "message" && row.message.queued === true && row.message.taskId === taskId),
    );
    if (index < 0) return;
    void navigate({ to: ".", replace: true, search: ({ task: _shown, ...rest }) => rest });
    scrollTo(index);
  }, [navigate, placed, rows, scrollTo, taskId]);
}

/** Reveal the work's box once while its detail is open in this conversation. */
export function useWorkCardReveal(
  rows: ReadonlyArray<MessagesTimelineRow>,
  placed: boolean,
  thread: ScopedThreadRef | null,
  appId: string | null,
  viewport: HTMLElement | null,
  scrollTo: (index: number, animated: boolean) => Promise<void> | undefined,
): void {
  const work = useRightPanelStore((state) => {
    if (thread === null || appId === null) return undefined;
    const panel = selectThreadRightPanelState(state.byThreadKey, thread);
    if (!panel.isOpen) return undefined;
    const surface = panel.surfaces.find(({ id }) => id === panel.activeSurfaceId);
    const target = surface?.kind === "work" ? surface.work : undefined;
    return surface?.kind === "work" &&
      surface.groupId === appId &&
      surface.followed !== true &&
      target !== undefined &&
      !("taskId" in target)
      ? target
      : undefined;
  });
  const revealed = useRef<string | undefined>(undefined);
  const cardId =
    work === undefined || appId === null ? undefined : changeCardId({ groupId: appId, ...work });
  const index = useMemo(() => {
    if (work === undefined) return -1;
    const matches = (entry: WorkReference | undefined) =>
      entry?.repository === work.repository && entry.number === work.number;
    return rows.findLastIndex((row) =>
      row.kind === "message"
        ? row.report?.changes.some(matches) === true
        : row.kind === "outcome" && row.outcome.changes.some(matches),
    );
  }, [rows, work]);
  const rowId = rows[index]?.id;
  useEffect(() => {
    if (cardId !== revealed.current) revealed.current = undefined;
    if (cardId === undefined || rowId === undefined || viewport === null || !placed) return;
    if (revealed.current === cardId) return;

    const rowSelector = `[data-timeline-row-id="${CSS.escape(rowId)}"]`;
    const cardSelector = `[data-change-card="${CSS.escape(cardId)}"]`;
    let active = true;
    let observer: MutationObserver | undefined;
    const place = () => {
      const box = viewport.querySelector(`${rowSelector} ${cardSelector}`);
      if (box === null) return false;
      observer?.disconnect();
      revealed.current = cardId;
      box.scrollIntoView({ block: "nearest" });
      return true;
    };
    // A report may stand below a long answer in the same virtual row.
    void scrollTo(index, false)?.then(() => {
      if (!active || place()) return;
      // The report's app facts can reach the card after its timeline row is mounted.
      observer = new MutationObserver(place);
      observer.observe(viewport.querySelector(rowSelector) ?? viewport, {
        childList: true,
        subtree: true,
      });
    });
    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [cardId, index, placed, rowId, scrollTo, viewport]);
}
