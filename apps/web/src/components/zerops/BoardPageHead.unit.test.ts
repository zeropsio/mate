// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import projectBoard from "~/design/project-board.flow";

import { SOURCES_WORDS } from "./projectAutomation/projectAutomation.logic.ts";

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

// witness: apps/web/src/components/zerops/projectAutomation/BoardPage.tsx |         <BoardPageHead actions={newTask} pool={pool} /> →         <BoardPageHead actions={null} pool={pool} />
it("MN524: The Board's head under its pill draws no trail and no title, and offers Task sources and New task: the pill already names the project and the Board, and its project part is the way up; breaks: the Board says its way up and its name again under the pill, or its head loses the way to its task sources or to a new task", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(projectBoard, "O-empty")));
    const board = container.querySelector<HTMLElement>('[data-zerops-surface="board-page"]');
    expect({
      title: board?.querySelectorAll("h1").length,
      trail: document.body.querySelectorAll('[aria-label="Breadcrumb"]').length,
      presses: [...(board?.querySelectorAll("button") ?? [])]
        .map((press) => press.textContent.trim())
        .filter((words) => words === SOURCES_WORDS.name || words === "New task"),
    }).toEqual({ title: 0, trail: 0, presses: [SOURCES_WORDS.name, "New task"] });
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
});
