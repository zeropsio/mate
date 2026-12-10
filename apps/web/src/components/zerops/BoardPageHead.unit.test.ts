// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import projectBoard from "~/design/project-board.flow";

import { sourcesToggle } from "./projectAutomation/boardSearch.ts";
import { SOURCES_WORDS } from "./projectAutomation/projectAutomation.logic.ts";

const ADD_SOURCE = "Add a task source";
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
it("MN560: The Board's head under its pill draws no trail, no title and no New task, only its task sources' press: Add a task source where the project has none and the reader may add one, else Task sources, a toggle pressed over the sources page, whether its list or one source's form shows, a second press gives the Board's lanes back: the pill already names the project and the Board, and tasks are put from a Mate's chat; breaks: the Board says its way up and its name again under the pill, offers a second way to put a task, loses the way to its task sources, or Task sources once pressed leaves only the browser's Back to the lanes", async () => {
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
        .filter(
          (words) =>
            words.startsWith(ADD_SOURCE) || words === SOURCES_WORDS.name || words === "New task",
        ),
      pressed: sourcesPressed(board),
    }).toEqual({
      title: 0,
      trail: 0,
      presses: [],
      pressed: undefined,
    });
    // Its owner, with no source yet, is offered one, a plain press rather than a toggle.
    await act(() => root.render(stateElement(projectBoard, "head-none-admin")));
    const owned = container.querySelector<HTMLElement>('[data-zerops-surface="board-page"]');
    expect({
      presses: [...(owned?.querySelectorAll("button") ?? [])]
        .map((press) => press.textContent.trim())
        .filter((words) => words.startsWith(ADD_SOURCE) || words === SOURCES_WORDS.name),
      pressed: sourcesPressed(owned),
    }).toEqual({ presses: [`${ADD_SOURCE}Source`], pressed: null });
    await act(() => root.render(stateElement(projectBoard, "sources-admin")));
    expect(
      sourcesPressed(container.querySelector<HTMLElement>('[data-zerops-surface="board-page"]')),
    ).toBe("true");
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

/** The head's sources press (its words or its chip): whether it stands pressed. */
function sourcesPressed(board: HTMLElement | null): string | null | undefined {
  return board?.querySelector('[data-zerops-press="sources"]')?.getAttribute("aria-pressed");
}
