// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import listStates from "~/design/work/list.states";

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
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  if (actEnvironment === undefined) Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  else Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
});

async function show(state: keyof typeof listStates) {
  await act(() => root.render(listStates[state]));
  return host.querySelector('section[aria-label="Work"]')!;
}

// witness: apps/web/src/components/zerops/work/WorkList.tsx | rows.slice(0, waits) → rows.slice(0, waits).toReversed()
it("WK36: Checked shows the reader's waiting changes first and preserves their Board order", async () => {
  const page = await show("list-checked");
  const groups = Array.from(page.querySelectorAll("ul"), (list) =>
    Array.from(list.querySelectorAll('[data-slot="row-meta"]'), (number) => number.textContent),
  );
  expect(groups).toEqual([["#2", "#6"], ["#10"]]);
});

// witness: apps/web/src/components/zerops/work/WorkList.tsx | <span>Waits for you · {waits}</span> → <span>Waits for you · {rows.length}</span>
it("WK37: The Working on heading counts only the rows that wait for the reader", async () => {
  const page = await show("list-working-on");
  const waiting = page.querySelector("ul");
  const heading = waiting?.previousElementSibling;
  expect(heading?.tagName).toBe("H2");
  expect(heading?.textContent?.match(/\d+$/u)?.[0]).toBe("2");
  expect(waiting?.children).toHaveLength(2);
});

// witness: apps/web/src/components/zerops/work/WorkList.tsx | {waits > 0 ? ( → {waits >= 0 ? (
it("WK38: The Not started rows have no waiting heading when none waits for the reader", async () => {
  const page = await show("list-working-on");
  const queue = page.querySelector("section section");
  expect(queue?.querySelectorAll("li")).toHaveLength(2);
  expect(queue?.querySelectorAll("h2")).toHaveLength(1);
});
