// @vitest-environment happy-dom

import type { LegendListRef } from "@legendapp/list/react";
import { act, createElement, type RefObject } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import type { MessagesTimelineRow } from "./timelineRows/row";
import { useRememberPosition } from "./useRememberPosition";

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
