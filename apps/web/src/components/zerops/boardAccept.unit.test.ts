// @vitest-environment happy-dom

import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { BoardLanes } from "./projectAutomation/BoardList";
import type { BoardVerbs } from "./projectAutomation/boardView";
import { boardOf } from "./projectAutomation/taskBoard.logic";

const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
beforeAll(() => {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
});
afterAll(() => {
  if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
  else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
});

const nothing = () => {};

// witness: apps/web/src/components/zerops/projectAutomation/BoardList.tsx |       "approve" ? ( →       "take" ? (
it("MN-ACCEPT-READ-FIRST: A row of the Board whose task waits for an Owner's approval opens the task's sheet and accepts nothing itself; breaks: what was added to a request after its sheet closed goes in line without an Owner having seen it", async () => {
  const accepted: Array<string> = [];
  const opened: Array<string> = [];
  const verbs: BoardVerbs = {
    offerOf: () => ({
      takeInto: [],
      release: false,
      done: false,
      stop: false,
      dropNeed: false,
      words: "none",
      putBack: false,
    }),
    takeMenuOf: () => ({ kind: "menu", mates: [] }),
    pressOf: () => ({ kind: "idle" }),
    onAsk: nothing,
    onKeep: nothing,
    onStop: nothing,
    onTake: nothing,
    onGive: nothing,
    onRelease: nothing,
    onDone: nothing,
    onApprove: (taskId) => {
      accepted.push(taskId);
    },
    onDismiss: nothing,
    onRetry: nothing,
    onDropNeed: nothing,
    onPutBack: nothing,
    wordsOf: () => ({ kind: "reading" }),
    onWords: nothing,
    onWordsClose: nothing,
    onSaveWords: nothing,
  };
  const held = {
    id: "9",
    state: "approval" as const,
    title: "Wrong price of Sencha",
    label: "#help on Discord",
    url: null,
    mate: null,
    requestedBy: null,
    createdAt: "2026-11-20T12:00:00Z",
    startedAt: null,
    endedAt: null,
    spentUsd: null,
    workedMs: null,
    detail: null,
    change: null,
    pullRequest: null,
    link: null,
    ...hqFiled("9", "Wrong price of Sencha", "approval"),
    wordsMark: "m-new",
  };
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() =>
      root.render(
        createElement(BoardLanes, {
          board: {
            read: {
              state: "known",
              board: boardOf([held], Date.parse("2026-11-27T12:00:00Z"), {
                appId: "shop",
                asks: new Map([["t:9", { kind: "approve", since: "2026-11-27T12:00:00Z" }]]),
              }),
            },
            spend: null,
            onReadAgain: nothing,
            onOpen: nothing,
            verbs,
            onPick: (taskId) => {
              opened.push(taskId);
            },
          },
        }),
      ),
    );
    const press = [...container.querySelectorAll("button")].find((each) =>
      each.getAttribute("aria-label")?.endsWith("“Wrong price of Sencha”"),
    );
    await act(() => press?.click());
    expect({ says: press?.textContent, accepted, opened }).toEqual({
      says: "Review",
      accepted: [],
      opened: ["9"],
    });
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
});
