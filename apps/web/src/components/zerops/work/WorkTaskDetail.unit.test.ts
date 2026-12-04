// @vitest-environment happy-dom
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { legacyStateElement } from "~/design/mount";
import { taskRecords, workTaskFixture } from "~/design/work/task.states";

import { BoardLanes } from "../projectAutomation/BoardList";
import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardRows } from "../projectAutomation/boardView";
import { WorkTaskDetail } from "./WorkTaskDetail";
import { WorkPage } from "./WorkPage";

let host: HTMLDivElement;
let root: Root;
let actEnvironment: PropertyDescriptor | undefined;

beforeEach(() => {
  actEnvironment = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  if (actEnvironment === undefined) Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  else Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
});

function BoardTask({
  groupId,
  taskId,
  picked,
}: {
  groupId: string;
  taskId: string;
  picked: boolean;
}) {
  const { board } = useAppBoard(groupId);
  const rows = boardRows(board);
  const row = rows.get(taskId);
  return createElement(
    "section",
    { "data-board-task-fixture": picked ? "detail" : "list" },
    picked && row !== undefined
      ? createElement(WorkTaskDetail, { row, rows, board, onBack: () => undefined })
      : createElement(BoardLanes, { board }),
  );
}

async function show(state: keyof typeof taskRecords, withBoard = false) {
  const { props, evidence } = workTaskFixture(state);
  const element = legacyStateElement(
    createElement(
      Fragment,
      null,
      createElement(WorkPage, props),
      ...(withBoard
        ? [false, true].map((picked) =>
            createElement(BoardTask, {
              key: String(picked),
              groupId: props.target.groupId,
              taskId: props.target.work.taskId,
              picked,
            }),
          )
        : []),
    ),
    evidence,
  );
  await act(() => root.render(createElement(Fragment, { key: state }, element)));
  return host.querySelector('[data-zerops-surface="work-task-detail"]')!;
}

function button(container: ParentNode, name: string) {
  return Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
    (button) => button.textContent?.trim() === name || button.getAttribute("aria-label") === name,
  );
}

// witness: apps/web/src/components/zerops/projectAutomation/BoardList.tsx | const into = verbs.offerOf(row.id)?.takeInto ?? []; → const into = verbs.offerOf(row.id)?.takeInto.slice(0, 1) ?? [];
it("WK54: A queued task offers every compatible Mate the reader can take it into", async () => {
  const detail = await show("task-not-started", true);
  expect(detail.querySelector("h2")?.textContent).toBe(taskRecords["task-not-started"].title);
  const laneRow = host.querySelector(
    `[data-board-task-fixture="list"] [data-zerops-task="${taskRecords["task-not-started"].id}"]`,
  );
  expect(laneRow?.querySelector('[role="option"]')).toBeTruthy();
  expect(laneRow?.querySelector("button")).toBeNull();
  const take = button(detail, "Take it");
  expect(take?.getAttribute("aria-haspopup")).toBe("menu");
  await act(() => take?.click());
  expect(
    Array.from(document.querySelectorAll('[role="menuitem"]'), (item) => item.textContent),
  ).toEqual(["Anya", "Lark"]);
});

// witness: apps/web/src/components/zerops/work/WorkTaskDetail.tsx | if (remove !== undefined && has("remove")) → if (remove !== undefined && row.lane !== "notStarted")
it("WK93: A not-started task from the reader's conversation gets a Remove choice in Work and Board", async () => {
  const detail = await show("task-removable", true);
  const panel = host.querySelector('[data-board-task-fixture="detail"]')!;
  for (const [container, label] of [
    [detail, "More actions"],
    [panel, "More actions"],
  ] as const) {
    const trigger = button(container, label);
    expect(trigger).toBeDefined();
    await act(() => trigger?.click());
    expect(
      Array.from(document.querySelectorAll('[role="menuitem"]'), (item) => item.textContent),
    ).toEqual(["Remove"]);
    await act(() => trigger?.click());
  }
});

// witness: apps/web/src/components/zerops/work/WorkTaskDetail.tsx | ) : can.primary !== null && verbs !== undefined ? ( → ) : can.primary !== null && can.primary !== "done" && verbs !== undefined ? (
it("WK55: A task the reader took offers Put back and a Stop confirmation among its choices, and Mark done as its main press once its Mate answered it, in Work and in the Board's panel alike; breaks: an answered task's detail hides its one next move behind More actions while its Board row offers it", async () => {
  // Its brief reached Anya, which answered it.
  const detail = await show("task-reader-has-it", true);
  const panel = host.querySelector('[data-board-task-fixture="detail"]')!;
  for (const pane of [detail, panel]) {
    expect(button(pane, "Mark done")).toBeDefined();
    await act(() => button(pane, "More actions")?.click());
    expect(
      Array.from(document.querySelectorAll('[role="menuitem"]'), (item) => item.textContent),
    ).toEqual(["Put back", "Stop this task"]);
    await act(() => button(pane, "More actions")?.click());
  }
  await act(() => button(detail, "More actions")?.click());
  const stop = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
    (item) => item.textContent === "Stop this task",
  );
  await act(() => stop?.click());
  expect(button(detail, "Stop")).toBeDefined();
  await act(() => button(detail, "Keep")?.click());
  expect(button(detail, "More actions")).toBeDefined();
});

function taskSurfaces(detail: Element) {
  return [
    detail,
    host.querySelector('[data-board-task-fixture="list"]')!,
    host.querySelector('[data-board-task-fixture="detail"]')!,
  ];
}

// witness: apps/web/src/components/zerops/work/WorkTaskDetail.tsx | act={row.act} → act={row.act?.kind === "conversation" ? undefined : row.act}
it("WK56: The reader's own Mate's question has one press to the question in each task surface", async () => {
  const detail = await show("task-own-mate-asks", true);
  for (const pane of taskSurfaces(detail)) {
    expect(pane.textContent).toContain(taskRecords["task-own-mate-asks"].detail);
    expect(pane.querySelectorAll("textarea")).toHaveLength(0);
    expect(pane.querySelectorAll('button[aria-label="Open the question"]')).toHaveLength(1);
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/BoardList.tsx | act={item.row.act} → act={item.row.act?.kind === "answer" ? undefined : item.row.act}
it("WK57: Board and Work draw an answer only while HQ names the reader to answer a task", async () => {
  for (const [state, expected] of [
    ["task-not-started", 0],
    ["task-reader-has-it", 0],
    ["task-colleague-asks", 0],
    ["task-asks", 1],
    ["task-board-asks", 1],
  ] as const) {
    const detail = await show(state, true);
    for (const pane of taskSurfaces(detail)) {
      expect(pane.textContent, state).toContain(taskRecords[state].title);
      expect(pane.querySelectorAll("textarea"), state).toHaveLength(expected);
      expect(pane.querySelectorAll('textarea[aria-label="Your answer"]'), state).toHaveLength(
        expected,
      );
      expect(button(pane, "Open the question"), state).toBeUndefined();
    }
  }
});
