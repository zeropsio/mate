// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import type { MessagesTimelineRow } from "../chat/timelineRows/row";
import { showAskInConversation } from "./askPress";
import { useAskReveal, useRevealPane } from "./askReveal";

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

type Name = "a" | "x" | "y";

/** A pane of three conversations' lists, X drawing the card, and a press aimed at X. */
function paneRig() {
  const scrolled: number[] = [];
  const scrollTo = (index: number) => {
    scrolled.push(index);
    return undefined;
  };
  const rows = { a: [row("a-1")], x: [row("x-1"), row("card")], y: [row("y-1")] } as const;
  function List({
    name,
    open,
    placed,
  }: {
    readonly name: Name;
    readonly open: Name;
    readonly placed: boolean;
  }) {
    useAskReveal(rows[name], scrollTo, null, {
      shown: open === name,
      placed,
      conversation: name,
      anchorsOf: () => [],
      left: [],
    });
    return null;
  }
  function Pane({ open, placed }: { readonly open: Name; readonly placed: boolean }) {
    useRevealPane(open);
    return (["a", "x", "y"] as const).map((name) =>
      createElement(List, { key: name, name, open, placed }),
    );
  }
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  return {
    scrolled,
    press: () =>
      act(() =>
        showAskInConversation({
          askId: "card",
          holds: ({ id }) => id === "card",
          conversation: "x",
        }),
      ),
    /** The pane open on a conversation, or not drawn at all (the route draws a Mate's opening). */
    draw: (open: Name | null, placed: boolean) =>
      act(() => root.render(open === null ? null : createElement(Pane, { open, placed }))),
    done: async () => {
      await act(() => root.unmount());
      container.remove();
      if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
      else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    },
  };
}

// witness: apps/web/src/components/ask/askReveal.ts | if (opened.current === open) return; → if (opened.current !== open) return;
it("AK-AIMED: A press aimed at a conversation ends as the pane opens another conversation, so a later return to it never acts on the press, while a press whose conversation opens and places reveals its card; breaks: the person comes back to a conversation minutes after a press whose list never placed, and is pulled to the old press's card", async () => {
  const pane = paneRig();
  try {
    // Pressed in A, aimed at X, whose list never places; the person opens Y, then X again.
    await pane.draw("a", true);
    await pane.press();
    await pane.draw("x", false);
    await pane.draw("y", true);
    await pane.draw("x", true);
    expect(pane.scrolled).toEqual([]);
    // Pressed in Y, aimed at X, whose list places.
    await pane.draw("y", true);
    await pane.press();
    await pane.draw("x", true);
    expect(pane.scrolled).toEqual([1]);
  } finally {
    await pane.done();
  }
});

// witness: apps/web/src/components/ask/askReveal.ts | useRef<string | null>(null) → useRef<string | null>(open)
it("AK-PANEMOUNT: A press aimed at a conversation, made while no conversation pane is drawn (a Mate still opening), ends as the pane mounts on another conversation, and reveals its card where the pane mounts on the one it is aimed at; breaks: the person leaves a slow Mate's opening for another conversation, later opens the first, and is pulled to the old press's card", async () => {
  const pane = paneRig();
  try {
    await pane.draw(null, false);
    await pane.press();
    await pane.draw("y", true);
    await pane.draw("x", true);
    expect(pane.scrolled).toEqual([]);
    await pane.draw(null, false);
    await pane.press();
    await pane.draw("x", true);
    expect(pane.scrolled).toEqual([1]);
  } finally {
    await pane.done();
  }
});
