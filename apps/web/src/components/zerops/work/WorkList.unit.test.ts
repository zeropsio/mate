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

// witness: apps/web/src/components/zerops/work/work.logic.ts | const waiting = rows.filter(({ waits }) => waits); → const waiting = rows.filter(({ waits }) => waits).toReversed();
it("WK36: Checked shows the reader's waiting changes first and preserves their Board order", async () => {
  const page = await show("list-checked");
  const groups = Array.from(page.querySelectorAll("ul"), (list) =>
    Array.from(list.querySelectorAll('[data-slot="row-meta"]'), (number) => number.textContent),
  );
  expect(groups).toEqual([["#2", "#6"], ["#10"]]);
});

// witness: apps/web/src/components/zerops/work/WorkList.tsx | {group.label} · {group.rows.length} → {group.label} · {group.rows.length + 1}
it("WK37: The Working on heading counts only the rows that wait for the reader", async () => {
  const page = await show("list-working-on");
  const waiting = page.querySelector("ul");
  const heading = waiting?.previousElementSibling;
  expect(heading?.tagName).toBe("H2");
  expect(heading?.textContent?.match(/\d+$/u)?.[0]).toBe("2");
  expect(waiting?.children).toHaveLength(2);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | label: "Not started", fold: "closed" → label: "Not started", fold: "open"
it("WK38: Not started is folded below active work and opens to its queued rows", async () => {
  const page = await show("list-working-on");
  const queue = page.querySelector("section section");
  const trigger = queue?.querySelector<HTMLButtonElement>("h2 button");
  expect(trigger?.getAttribute("aria-expanded")).toBe("false");
  expect(trigger?.textContent?.match(/\d+$/u)?.[0]).toBe("2");

  await act(() => trigger?.click());
  const rows = queue?.querySelectorAll<HTMLButtonElement>("li button");
  expect(rows).toHaveLength(2);
  await act(() => rows?.[0]?.click());
  expect(page.querySelector("h2")?.textContent).toBe("Restore from a saved list 1");
});
