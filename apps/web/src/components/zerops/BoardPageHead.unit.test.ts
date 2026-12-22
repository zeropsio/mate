// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";

import { stateElement } from "~/design/mount";
import projectBoard from "~/design/project-board.flow";

import { sourcesToggle } from "./projectAutomation/boardSearch.ts";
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

// witness: apps/web/src/components/zerops/projectAutomation/boardSearch.ts |   return at === null ? { pressed: false, next: { kind: null } } : { pressed: true, next: null }; →   return at === null ? { pressed: false, next: { kind: null } } : { pressed: true, next: { kind: null } };
it("MN572: The Board's head under its pill draws no trail and its own title, and offers Task sources and New task, Task sources in its place turning into the way back to the Board over the sources page, whether its list or one source's form shows, whose press gives the Board's lanes back: the pill already names the project and the Board, and its project part is the way up; breaks: the Board says its way up and its name again under the pill, its head loses the way to its task sources or to a new task, or Task sources once pressed leaves only the browser's Back to the lanes", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(projectBoard, "O-empty")));
    const board = container.querySelector<HTMLElement>('[data-zerops-surface="board-page"]');
    expect({
      title: board?.querySelector("h1")?.textContent,
      trail: document.body.querySelectorAll('[aria-label="Breadcrumb"]').length,
      presses: [...(board?.querySelectorAll("button") ?? [])]
        .map((press) => press.textContent.trim())
        // An empty Board's New task stands in its empty Backlog, in the Backlog's words.
        .filter((words) => words === SOURCES_WORDS.name || words === "Add task to backlog"),
      sources: sourcesPress(board),
    }).toEqual({
      title: "Tasks Board",
      trail: 0,
      presses: [SOURCES_WORDS.name, "Add task to backlog"],
      sources: SOURCES_WORDS.name,
    });
    await act(() => root.render(stateElement(projectBoard, "sources-admin")));
    expect(
      sourcesPress(container.querySelector<HTMLElement>('[data-zerops-surface="board-page"]')),
    ).toBe(MATE_BAR_WORDS.board);
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
  // From the lanes the press opens the list; from the list or a form it gives the lanes back.
  expect([
    sourcesToggle(null),
    sourcesToggle({ kind: null }),
    sourcesToggle({ kind: "schedule" }),
  ]).toEqual([
    { pressed: false, next: { kind: null } },
    { pressed: true, next: null },
    { pressed: true, next: null },
  ]);
});

/** The head's Task sources press, by what it says: Task sources, or the way back to the Board. */
function sourcesPress(board: HTMLElement | null): string | null | undefined {
  const names: ReadonlyArray<string | null> = [SOURCES_WORDS.name, MATE_BAR_WORDS.board];
  return [...(board?.querySelectorAll("button") ?? [])]
    .find((press) => names.includes(press.getAttribute("aria-label")))
    ?.getAttribute("aria-label");
}
