import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import type { LegendListProps, LegendListRef } from "@legendapp/list/react";
import { historicalInsertions, endArrivals, carriedRowGrowth } from "./timelineRows/reading.logic";
import type { MessagesTimelineRow } from "./timelineRows/row";
import { STEPS_ATTRIBUTE } from "./useRowHeightSteps";
import { takenOfOpening, type OpenedAtEnd } from "./useOpensInPlace";
import type { useTimelineMotion } from "./useTimelineMotion";

/**
 * Whether what a row grew by now is its arrival's, glided to, rather than growth of what stood
 * there, carried in the frame it grows (`carriedRowGrowth`): a row that came at the end, from its
 * first measurement while the glide to it runs. A row stepping its own height by hand
 * (`useRowHeightSteps`) grows in place, measured since it came or not: its first step was taken as
 * an arrival's and glided, the card's foot under the composer as a fold opened (1 open in 2,
 * 2026-12-24).
 */
export function growsAsArrival(row: {
  /** It steps its own height now. */
  readonly steps: boolean;
  /** The list measured it before. */
  readonly measured: boolean;
  /** It came at the end since the view last stood there. */
  readonly arrived: boolean;
  /** Its last growth was its arrival's. */
  readonly arriving: boolean;
  /** The end is glided to now. */
  readonly gliding: boolean;
}): boolean {
  if (row.steps) return false;
  return (!row.measured && row.arrived) || (row.arriving && row.gliding);
}

/** What moves the end as the rows grow: rows arriving, history joining above, the viewport resizing, a row measured. */
export function useTimelineGrowth({
  listRef,
  motion,
  holdAnswer,
  rows,
  followingEnd,
  listPlaced,
  askRoom,
  askRoomEnd,
  askInComposer,
  contentInsetEndAdjustment,
  timelineViewportElement,
  measuredRowsRef,
  openedRef,
  onHoldReading,
}: {
  listRef: RefObject<LegendListRef | null>;
  motion: ReturnType<typeof useTimelineMotion>;
  holdAnswer: () => void;
  rows: MessagesTimelineRow[];
  followingEnd: boolean;
  listPlaced: boolean;
  askRoom: number;
  /** What stands over the conversation's end wants of its room (`roomOverEnd`). */
  askRoomEnd: number;
  /** The composer's top holds the turn's ask, growing out of it (`ComposerAskArrival`). */
  askInComposer: boolean;
  contentInsetEndAdjustment: number;
  timelineViewportElement: HTMLDivElement | null;
  measuredRowsRef: RefObject<Map<string, MessagesTimelineRow>>;
  /** An open at the end and its way (`useOpensInPlace`): the end takes no more of it. */
  openedRef: { current: OpenedAtEnd | null };
  /** The conversation stops following its end: what grows on grows down. */
  onHoldReading: () => void;
}) {
  const {
    endFollowRef,
    outerFoldsRef,
    followEnd,
    followingEndRef,
    previousContentInsetEndAdjustmentRef,
    remeasurePositionRef,
  } = motion;
  const endRepinFrameRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (endRepinFrameRef.current !== null) {
        cancelAnimationFrame(endRepinFrameRef.current);
      }
    };
  }, []);
  // Which rows stand where: what the list's containers are drawn again for.
  const rowOrder = useMemo(() => rows.map((row) => row.id).join("\n"), [rows]);
  const previousRowOrderRef = useRef(rowOrder);
  const insertedHistory = useMemo(
    () => historicalInsertions(previousRowOrderRef.current.split("\n"), rowOrder.split("\n")),
    [rowOrder],
  );
  // Rows that came at the end with this order: their first measurement is their arrival.
  const arrivedRows = useMemo(
    () => endArrivals(previousRowOrderRef.current.split("\n"), rowOrder.split("\n")),
    [rowOrder],
  );
  useLayoutEffect(() => {
    previousRowOrderRef.current = rowOrder;
  }, [rowOrder]);
  // The history whose room the view was last taken along for: once per rows joining.
  const joinedHistoryRef = useRef(insertedHistory);
  // The room the stack over the composer last wanted under the end.
  const askRoomEndRef = useRef(askRoomEnd);
  // Rows arriving, and the viewport resizing, move the end too.
  useLayoutEffect(() => {
    const joining = joinedHistoryRef.current !== insertedHistory && insertedHistory.size > 0;
    joinedHistoryRef.current = insertedHistory;
    const opened = askRoomEnd - askRoomEndRef.current;
    askRoomEndRef.current = askRoomEnd;
    if (!followingEnd || rows.length === 0) return;
    // A commit can clamp the native range before later row measurements grow it again.
    endFollowRef.current?.observe();
    // Composer geometry keeps the followed line in place. Row growth keeps its existing motion.
    if (previousContentInsetEndAdjustmentRef.current !== contentInsetEndAdjustment) {
      if (outerFoldsRef.current.size === 0)
        endFollowRef.current?.place(
          contentInsetEndAdjustment - previousContentInsetEndAdjustmentRef.current,
        );
    }
    if (!listPlaced) return;
    // An ask growing out of the composer's top, frame by frame: the end is carried up by its room
    // as it opens, so it never stands on the conversation's last card (a glide lagged it by
    // 180 px). What else stands over the end comes at once, and the end glides clear of it.
    if (askInComposer && opened > 0) followEnd(opened);
    // History joining before the tail — a landing or a release its application's flow names once
    // the conversation stands — moves the end by its room in the commit that brings it, and the
    // view goes with it before that frame paints. A row not drawn is never measured, so nothing
    // carried it: every row in sight stood its room lower for a frame, and a glide brought them
    // back (90 px a row, the owner 2026-11-11).
    if (joining)
      // After the list has laid the commit out, as a measured row's growth is carried.
      queueMicrotask(() => {
        const state = listRef.current?.getState();
        if (state === undefined) return;
        // The room the list gives each: its estimate until it is drawn, between its place and
        // the next row's (history joins before the tail, so there is one).
        let joined = 0;
        for (const id of insertedHistory) {
          const index = state.indexByKey(id);
          if (index === undefined) continue;
          const room = state.positionAtIndex(index + 1) - state.positionAtIndex(index);
          if (room > 0) joined += room;
        }
        if (joined > 0) followEnd(joined);
      });
    const frame = requestAnimationFrame(() => followEnd());
    return () => cancelAnimationFrame(frame);
  }, [
    askInComposer,
    askRoom,
    askRoomEnd,
    contentInsetEndAdjustment,
    followEnd,
    followingEnd,
    insertedHistory,
    listPlaced,
    listRef,
    rows,
  ]);
  useEffect(() => {
    const viewport = timelineViewportElement;
    if (viewport === null || typeof ResizeObserver === "undefined") return;
    let height = viewport.clientHeight;
    // A shorter viewport moves the end by what it lost: carried, as any growth of what is there.
    const observer = new ResizeObserver(() => {
      const shrank = height - viewport.clientHeight;
      height = viewport.clientHeight;
      remeasurePositionRef.current?.();
      followEnd(Math.max(0, shrank));
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [followEnd, timelineViewportElement]);
  // Every measurement can move the end, including an estimated row becoming
  // shorter. Read its native clamp in the measurement callback before another
  // layout can hide it, then follow after the list applies its layout.
  // An inserted historical row carries its whole measured height before paint; the words
  // below it already stood in view. Every other row's growth is carried too (`carriedRowGrowth`)
  // but an arrival's: a row that came at the end, from its first measurement while its glide runs.
  const arrivingRowsRef = useRef(new Set<string>());
  useLayoutEffect(() => {
    const keys = new Set(rowOrder.split("\n"));
    for (const key of measuredRowsRef.current.keys())
      if (!keys.has(key)) measuredRowsRef.current.delete(key);
    for (const key of arrivingRowsRef.current)
      if (!keys.has(key)) arrivingRowsRef.current.delete(key);
  }, [rowOrder]);
  const onItemSizeChanged = useCallback<
    NonNullable<LegendListProps<MessagesTimelineRow>["onItemSizeChanged"]>
  >(
    (info) => {
      const previous = measuredRowsRef.current.get(info.itemKey);
      if (info.itemData !== undefined) measuredRowsRef.current.set(info.itemKey, info.itemData);
      const stepping = (key: string) =>
        timelineViewportElement?.querySelector(
          `[data-timeline-root="${CSS.escape(key)}"] [${STEPS_ATTRIBUTE}]`,
        ) != null;
      const steps = stepping(info.itemKey);
      // What a press opened is done stepping: the end is followed whole again.
      if (openedRef.current !== null && !stepping(openedRef.current.row)) openedRef.current = null;
      const arriving = growsAsArrival({
        steps,
        measured: previous !== undefined,
        arrived: arrivedRows.has(info.itemKey),
        arriving: arrivingRowsRef.current.has(info.itemKey),
        gliding: endFollowRef.current?.gliding() === true,
      });
      if (arriving) arrivingRowsRef.current.add(info.itemKey);
      else arrivingRowsRef.current.delete(info.itemKey);
      const grew = carriedRowGrowth({
        inserted: insertedHistory.has(info.itemKey),
        arriving,
        previous,
        next: info.itemData,
        size: info.size,
        previousSize: info.previous,
      });
      // A row measured before that shrank, an arrival's aside: the list moves what stands under it
      // up in the frame it measures it, while its own height, the end, follows a frame later. The
      // view goes up with the end at once (`follow`): a picture's room corrected from 199 to
      // 161 px moved the whole reply up for a frame and back the next (Aya, 2026-12-24).
      const shrank =
        previous !== undefined && !arriving && info.size < info.previous
          ? info.size - info.previous
          : 0;
      remeasurePositionRef.current?.();
      if (!followingEndRef.current) {
        // Not followed, what was opened at the end is the reader's alone.
        openedRef.current = null;
        return;
      }
      // What a press opened in the last row: the end takes it only within its way, the rest grows
      // down from there, for every step of it until the end is no longer followed.
      const opened = openedRef.current?.row === info.itemKey && steps ? openedRef.current : null;
      const top = listRef.current?.getScrollableNode()?.scrollTop ?? 0;
      const { carried, down } =
        opened === null ? { carried: grew, down: 0 } : takenOfOpening(opened, grew, top);
      endFollowRef.current?.observe();
      holdAnswer();
      queueMicrotask(() => {
        holdAnswer();
        // While what was opened steps, only its steps move the view: a glide under way would
        // stand at the end past the way.
        if (opened !== null) endFollowRef.current?.stop();
        followEnd(carried + shrank);
        if (down > 0) onHoldReading();
      });
      // Its re-pin, a frame on, would stand at the end however far that is: past the way.
      if (opened !== null) return;
      if (endRepinFrameRef.current !== null) return;
      endRepinFrameRef.current = requestAnimationFrame(() => {
        endRepinFrameRef.current = null;
        followEnd();
      });
    },
    [
      arrivedRows,
      followEnd,
      holdAnswer,
      insertedHistory,
      onHoldReading,
      openedRef,
      timelineViewportElement,
    ],
  );
  return { rowOrder, onItemSizeChanged };
}
