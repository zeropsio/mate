// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import listStates from "~/design/work/list.states";
import { useRightPanelStore } from "~/rightPanelStore";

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
  useRightPanelStore.setState(useRightPanelStore.getInitialState(), true);
  if (actEnvironment === undefined) Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  else Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
});

async function show(state: keyof typeof listStates) {
  await act(() => root.render(listStates[state]));
  // The flow delivers the account evidence on the frame after its first paint.
  await act(
    () =>
      new Promise<void>((arrived) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => arrived());
        });
      }),
  );
  return host.querySelector('section[aria-label="Work"]')!;
}

// witness: apps/web/src/components/zerops/work/work.logic.ts | newest(b).localeCompare(newest(a)) → newest(a).localeCompare(newest(b))
it("WK36: Checked shows the reader's waiting changes first and sorts them newest first", async () => {
  const page = await show("list-checked");
  const groups = Array.from(page.querySelectorAll("ul"), (list) =>
    Array.from(list.querySelectorAll('[data-slot="row-meta"]'), (number) => number.textContent),
  );
  expect(groups).toEqual([["#2", "#6"], ["#10"]]);
});

// witness: apps/web/src/components/zerops/work/WorkGroupHead.tsx | count={group.rows.length || undefined} → count={group.rows.length + 1}
it("WK37: The waiting heading counts only the rows that wait for the reader", async () => {
  const page = await show("list-checked");
  const waiting = page.querySelector("ul");
  const heading = waiting?.previousElementSibling?.querySelector("h2");
  expect(heading?.tagName).toBe("H2");
  expect(heading?.textContent?.match(/\d+$/u)?.[0]).toBe("2");
  expect(waiting?.children).toHaveLength(2);
});

// witness: apps/web/src/components/zerops/work/WorkList.tsx | action={group === head ? batch?.action : undefined} → action={batch?.action}
it("WK64: Working on groups every row and offers the batch press only on the waiting head", async () => {
  const page = await show("list-working-on");
  const heads = Array.from(page.querySelectorAll<HTMLElement>("[data-work-group]"));
  expect(heads.map((head) => head.dataset.workGroup)).toEqual([
    "waits",
    "checking",
    "making",
    "queued",
  ]);
  expect(
    heads.map((head) => head.querySelector("h2")?.textContent?.match(/ · (\d+)$/u)?.[1]),
  ).toEqual(["4", "1", "1", "2"]);
  expect(heads.map((head) => head.querySelector("button")?.textContent)).toEqual([
    "Accept all (2)",
    undefined,
    undefined,
    undefined,
  ]);
  expect(Array.from(page.querySelectorAll("ul"), (list) => list.children.length)).toEqual([
    4, 1, 1, 2,
  ]);
});
