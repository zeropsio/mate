// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import projectBoard from "~/design/project-board.flow";

import { AUTOMATION_WORDS } from "./automation/automationWords.ts";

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

// witness: apps/web/src/components/zerops/projectAutomation/BoardWay.tsx |         actions={automation} →         actions={undefined}
it("MN572: The Board's head under its pill draws no trail and its own title, and offers the way to the project's Automation and New task: the pill already names the project and the Board, and its project part is the way up; breaks: the Board says its way up and its name again under the pill, or its head loses the way to what feeds it or to a new task", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(projectBoard, "O-empty")));
    const board = container.querySelector<HTMLElement>('[data-zerops-surface="board-page"]');
    const head = board?.querySelector<HTMLElement>("[data-board-way]");
    expect({
      title: board?.querySelector("h1")?.textContent,
      trail: document.body.querySelectorAll('[aria-label="Breadcrumb"]').length,
      automation: [...(head?.querySelectorAll("a") ?? [])].map((link) => link.textContent.trim()),
      // An empty Board's New task stands in its empty Backlog, in the Backlog's words.
      newTask: [...(board?.querySelectorAll("button") ?? [])].some(
        (press) => press.textContent.trim() === "Add task to backlog",
      ),
    }).toEqual({
      title: "Task Board",
      trail: 0,
      automation: [AUTOMATION_WORDS.title],
      newTask: true,
    });
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
});
