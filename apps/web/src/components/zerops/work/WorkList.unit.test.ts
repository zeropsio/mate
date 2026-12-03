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

// witness: apps/web/src/components/zerops/work/work.logic.ts | const waiting = rows.filter(({ waits }) => waits); → const waiting = rows.filter(({ waits }) => waits).toReversed();
it("WK36: Checked shows the reader's waiting changes first and preserves their Board order", async () => {
  const page = await show("list-checked");
  const groups = Array.from(page.querySelectorAll("ul"), (list) =>
    Array.from(list.querySelectorAll('[data-slot="row-meta"]'), (number) => number.textContent),
  );
  expect(groups).toEqual([["#2", "#6"], ["#10"]]);
});

// witness: apps/web/src/components/zerops/work/WorkList.tsx | count={group.hideCount ? undefined : group.rows.length} → count={group.hideCount ? undefined : group.rows.length + 1}
it("WK37: The waiting heading counts only the rows that wait for the reader", async () => {
  const page = await show("list-checked");
  const waiting = page.querySelector("ul");
  const heading = waiting?.previousElementSibling?.querySelector("h2");
  expect(heading?.tagName).toBe("H2");
  expect(heading?.textContent?.match(/\d+$/u)?.[0]).toBe("2");
  expect(waiting?.children).toHaveLength(2);
});

// witness: apps/web/src/components/zerops/work/useWorkPhases.ts | board.faceOf, formatWorkTime → board.faceOf, (at) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
it("WK63: A Checked row and its opened bar show the same 24-hour acceptance time", async () => {
  const page = await show("list-checked");
  const row = page.querySelector<HTMLButtonElement>('button[data-slot="row"]')!;
  const clock = /\d{1,2}:\d{2}(?: [AP]M)?$/u;
  const rowTime = row.querySelector('[data-slot="row-line"]')?.textContent?.match(clock)?.[0];

  await act(() => row.click());

  const barTime = page
    .querySelector('[data-slot="work-bar"] [role="status"]')
    ?.textContent?.match(clock)?.[0];
  expect(barTime).toMatch(/^\d{2}:\d{2}$/u);
  expect(rowTime).toBe(barTime);
});

// witness: apps/web/src/components/zerops/work/WorkList.tsx | level={nested ? 3 : 2} → level={nested || group.key === "remaining" ? 3 : 2}
it("WK64: Working on heads its waiting and in-progress rows with separate counts and offers Accept all for the one ready Draft", async () => {
  const page = await show("list-working-on");
  const counts = Array.from(
    page.querySelectorAll("h2"),
    (heading) => heading.textContent?.match(/ · (\d+)$/u)?.[1],
  );
  expect(counts).toEqual(["1", "2", undefined]);
  expect(Array.from(page.querySelectorAll("ul"), (list) => list.children.length)).toEqual([
    1, 2, 2,
  ]);
  const accept = page.querySelector('[data-slot="work-bar"] button:not(:disabled)');
  expect(accept?.textContent?.match(/\((\d+)\)$/u)?.[1]).toBe("1");
});
