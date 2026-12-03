// @vitest-environment happy-dom
import { WORK_PLACE_WORDS } from "@t3tools/client-runtime/zerops";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { workFixture } from "~/design/work/fixtures";
import mergedStates from "~/design/work/merged.states";

import { workRowWindow, workView } from "./work.logic";

// witness: apps/web/src/components/zerops/work/work.logic.ts | rows.slice(0, 5) → rows
it("WK34: Merged folds to the first five merged works when it hides at least three rows", () => {
  const { work } = workFixture({ stage: 100 });
  const rows = workView(work).phases.stage.items;
  for (const [count, initial] of [
    [2, 2],
    [7, 7],
    [8, 5],
    [30, 5],
    [100, 5],
  ] as const) {
    const items = rows.slice(0, count);
    expect(workRowWindow(items, false)).toEqual({
      rows: items.slice(0, initial),
      more: count - initial,
    });
    expect(workRowWindow(items, true).rows).toEqual(items);
  }
});

// witness: apps/web/src/components/zerops/work/MergedTab.tsx | words: groupRead === "unavailable" ? WORK_PLACE_WORDS.unavailable : null, → words: groupRead === "unavailable" ? WORK_PLACE_WORDS.unavailable : undefined,
it("WK86: An empty Merged offer describes a known Stage difference and shows just the address when its standing is unknown", async () => {
  const actEnvironment = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const place = () => host.querySelector('[data-slot="merged-tab"] [data-slot="work-place"]');
  try {
    await act(() => root.render(mergedStates["merged-stage-different"]));
    expect(place()?.textContent).toContain(WORK_PLACE_WORDS.different);

    await act(() => root.render(mergedStates["merged-stage-unknown"]));
    expect(place()?.querySelectorAll('a[target="_blank"][href]')).toHaveLength(1);
    expect(place()?.textContent?.split("·")).toHaveLength(2);
  } finally {
    await act(() => root.unmount());
    host.remove();
    if (actEnvironment === undefined)
      Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    else Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  }
});
