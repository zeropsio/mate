// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { stateElement } from "../../design/mount";
import projectBoard from "../../design/project-board.flow";

async function lookAtBoard(state: string, inspect: (host: HTMLElement) => void) {
  const actEnvironment = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(() => root.render(stateElement(projectBoard, state)));
    inspect(host);
  } finally {
    await act(() => root.unmount());
    host.remove();
    if (actEnvironment === undefined)
      Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    else Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  }
}

// witness: apps/web/src/components/zerops/projectAutomation/BoardList.tsx | {line === null ? null : <span className={LINE_SLOT}>{line}</span>} → <span className={LINE_SLOT}>{line}<span data-slot="stops" aria-hidden="true">● ─ ● ─ ● ─ ● ─ ●</span></span>
it("MN399: Board rows show their work in the six phase groups without a phase stepper.", async () => {
  await lookAtBoard("all-phases", (host) => {
    const lanes = Array.from(host.querySelectorAll("section[data-zerops-board]")).filter((lane) =>
      lane.querySelector("[data-zerops-row]"),
    );
    expect(lanes).toHaveLength(6);
    expect(new Set(lanes.map((lane) => lane.getAttribute("data-zerops-board")))).toEqual(
      new Set(["Not started", "Working on", "Checked", "Merged", "Live", "Done"]),
    );
    expect(host.querySelector('[data-zerops-row] [data-slot="stops"]')).toBeNull();
    const header = host.querySelector('header[data-slot="page-header"]');
    expect(header?.querySelectorAll('a[href$="/flow"]')).toHaveLength(1);
    expect(
      Array.from(header?.querySelectorAll("button") ?? [], (button) => button.textContent),
    ).not.toContain("New task");
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/BoardList.tsx | const waits = head.count; → const waits = head.count + Number(next?.view.kind === "ready");
it("MN406: A release offer alone opens from Merged and leaves the Board waiting box empty", async () => {
  await lookAtBoard("release-offered", (host) => {
    expect(host.querySelector('[data-zerops-surface="board-box"]')).toBeNull();
    const press = host.querySelector<HTMLButtonElement>(
      '[data-zerops-board="Merged"] [data-zerops-row="release"] button[data-zerops-primary-action]',
    );
    expect(press?.disabled).toBe(false);
  });
});
