// @vitest-environment happy-dom
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { legacyStateElement } from "~/design/mount";
import { taskRecords, workTaskFixture } from "~/design/work/task.states";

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

async function show(state: keyof typeof taskRecords) {
  const { props, evidence } = workTaskFixture(state);
  const element = legacyStateElement(createElement(WorkPage, props), evidence);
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
  const detail = await show("task-not-started");
  expect(detail.querySelector("h2")?.textContent).toBe(taskRecords["task-not-started"].title);
  const take = button(detail, "Take it");
  expect(take?.getAttribute("aria-haspopup")).toBe("menu");
  await act(() => take?.click());
  expect(
    Array.from(document.querySelectorAll('[role="menuitem"]'), (item) => item.textContent),
  ).toEqual(["Anya", "Lark"]);
});

// witness: apps/web/src/components/zerops/work/WorkTaskDetail.tsx | if (can.done || can.primary === "done") → if (can.done)
it("WK55: A task the reader took offers Mark done, Put back and a Stop confirmation", async () => {
  const detail = await show("task-reader-has-it");
  await act(() => button(detail, "More actions")?.click());
  const items = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  expect(items.map((item) => item.textContent)).toEqual([
    "Mark done",
    "Put back",
    "Stop this task",
  ]);
  await act(() => items.find((item) => item.textContent === "Stop this task")?.click());
  expect(button(detail, "Stop")).toBeDefined();
  await act(() => button(detail, "Keep")?.click());
  expect(button(detail, "More actions")).toBeDefined();
});

// witness: apps/web/src/components/zerops/work/WorkTaskDetail.tsx | askingYou && !can.answerHere && row.route !== null → askingYou && can.conversation && !can.answerHere && row.route !== null
it("WK56: Questions answered in a conversation link to the asking Mate's task card", async () => {
  for (const state of ["task-asks", "task-own-mate-asks"] as const) {
    const task = taskRecords[state];
    const detail = await show(state);
    expect(detail.textContent).toContain(task.detail);
    expect(detail.querySelector("textarea")).toBeNull();
    expect(detail.querySelector('[data-slot="work-bar"] a')?.getAttribute("href")).toBe(
      `${new URL(task.link).pathname}?task=${task.id}`,
    );
  }
});

// witness: apps/web/src/components/zerops/work/WorkTaskDetail.tsx | answerHere={can.answerHere} → answerHere={can.answerHere && row.route !== null}
it("WK57: The reader can answer a Board task's pool Mate without a conversation link", async () => {
  const detail = await show("task-board-asks");
  expect(detail.textContent).toContain(taskRecords["task-board-asks"].detail);
  expect(detail.querySelector('textarea[aria-label="Your answer"]')).not.toBeNull();
  expect(detail.querySelector('[data-slot="work-bar"] a')).toBeNull();
});
