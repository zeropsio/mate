// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import type { MessagesTimelineRow } from "../chat/MessagesTimeline.logic";
import { showAskInConversation, useAskReveal } from "./askReveal";

const row = (id: string) => ({ id }) as MessagesTimelineRow;

// witness: apps/web/src/components/ask/askReveal.ts | if (useReveal.getState().target !== target) return; → if (target === undefined) return;
it("AK-WENTON: A press still waiting in the conversation it was made in ends when the person opens another, and the other conversation never acts on it, even where it holds the pressed card; breaks: the person opens another conversation while a press waits there for its earlier turns, and is pulled to the old press's card", async () => {
  const scrolled: number[] = [];
  const scrollTo = (index: number) => {
    scrolled.push(index);
    return undefined;
  };
  // Conversation B waits for a page of its earlier turns; C holds the card in its drawn turns.
  const lists = {
    b: { rows: [row("b-1")], earlier: { loading: true, from: "run 9", onLoadEarlier: () => {} } },
    c: { rows: [row("c-1"), row("card")], earlier: null },
  } as const;
  function List({ name, shown }: { readonly name: "b" | "c"; readonly shown: boolean }) {
    const { rows, earlier } = lists[name];
    useAskReveal(rows, scrollTo, earlier, {
      shown,
      placed: true,
      conversation: name,
      anchorsOf: () => [],
      left: [],
    });
    return null;
  }
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const draw = (shown: "b" | "c") =>
    act(() =>
      root.render([
        createElement(List, { key: "b", name: "b", shown: shown === "b" }),
        createElement(List, { key: "c", name: "c", shown: shown === "c" }),
      ]),
    );
  try {
    await draw("b");
    await act(() => showAskInConversation({ askId: "card", holds: ({ id }) => id === "card" }));
    expect(scrolled).toEqual([]);
    await draw("c");
    expect(scrolled).toEqual([]);
    // A press made in C is C's own.
    await act(() => showAskInConversation({ askId: "card", holds: ({ id }) => id === "card" }));
    expect(scrolled).toEqual([1]);
  } finally {
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
