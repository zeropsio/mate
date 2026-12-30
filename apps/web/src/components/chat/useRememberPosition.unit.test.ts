// @vitest-environment happy-dom

import type { LegendListRef } from "@legendapp/list/react";
import { act, createElement, type RefObject } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import type { MessagesTimelineRow } from "./timelineRows/row";
import { useRememberPosition } from "./useRememberPosition";
import { useTimelinePersonInput } from "./useTimelinePersonInput";
import { useTimelineScrollReading } from "./useTimelineScrollReading";

// witness: apps/web/src/components/chat/useTimelineScrollReading.ts | [readList, rows.length, viewportHeight] → [readList, rows.length]
it("CS-PORTRAIT: Turning a phone upright can reveal the conversation's end without a scroll or new rows; breaks: the arrow covers Open a Draft until the person scrolls.", async () => {
  const rows: MessagesTimelineRow[] = [
    {
      kind: "notice",
      id: "notice:branch-changed",
      createdAt: "2026-03-02T09:02:00.000Z",
      noticeId: "branch-changed",
    },
  ];
  const list = { data: rows, contentLength: 900, scroll: 300, scrollLength: 300 };
  const listRef = {
    current: { getState: () => list, getScrollableNode: () => null },
  } as unknown as RefObject<LegendListRef | null>;
  const kept = { current: { position: undefined, scrollOffset: 300 } };
  type Reading = Parameters<typeof useTimelineScrollReading>[0];
  const motion = {} as Reading["motion"];
  let position: { atEnd: boolean; byPerson: boolean } | undefined;
  const onIsAtEndChange: Reading["onIsAtEndChange"] = (atEnd, { byPerson }) => {
    position = { atEnd, byPerson };
  };
  function Conversation() {
    const person = useTimelinePersonInput({
      listRef,
      timelineViewportElement: null,
      onPersonInput: () => {},
    });
    const reading = {
      listRef,
      motion,
      person,
      rows,
      viewportHeight: list.scrollLength,
      restoringReadingPosition: false,
      rememberPosition: useRememberPosition(listRef, rows, "chat", kept, false, true, true),
      onIsAtEndChange,
    };
    useTimelineScrollReading(reading);
    return null;
  }
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const root = createRoot(document.createElement("div"));
  try {
    for (const [height, atEnd] of [
      [300, false],
      [600, true],
      [300, false],
    ] as const) {
      list.scrollLength = height;
      await act(() => root.render(createElement(Conversation)));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(position).toEqual({ atEnd, byPerson: false });
    }
  } finally {
    await act(() => root.unmount());
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

// witness: apps/web/src/components/chat/useRememberPosition.ts | if (noticeResizeRef.current !== null) return isAtEnd; → if (noticeResizeRef.current !== null) return undefined;
it("CS-HELD-END: A conversation whose place is kept while the room under it changes still says whether it stands at its end; breaks: a phone turned back upright shows the arrow to the end over the end's own buttons until the person scrolls.", async () => {
  const rows: MessagesTimelineRow[] = [];
  const list = { scroll: 0 };
  const listRef = {
    current: {
      getState: () => ({ data: rows, contentLength: 900, scrollLength: 300, ...list }),
      getScrollableNode: () => null,
    },
  } as unknown as RefObject<LegendListRef | null>;
  const kept = { current: { position: undefined, scrollOffset: 0 } };
  let atEnd: () => boolean | undefined = () => undefined;
  function Conversation() {
    atEnd = useRememberPosition(listRef, rows, "chat", kept, false, true, true);
    return null;
  }
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  try {
    const root = createRoot(document.createElement("div"));
    await act(() => root.render(createElement(Conversation)));
    expect(atEnd()).toBe(false);
    list.scroll = 600;
    expect(atEnd()).toBe(true);
    await act(() => root.unmount());
  } finally {
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
