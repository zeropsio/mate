// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import sidebarWaits from "~/design/sidebar-waits.flow";

async function withSidebar(state: string, verify: (host: HTMLElement) => void | Promise<void>) {
  const host = document.createElement("div");
  const root = createRoot(host);
  const actEnvironment = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  try {
    await act(() => root.render(stateElement(sidebarWaits, state)));
    await verify(host);
  } finally {
    await act(() => root.unmount());
    if (actEnvironment === undefined)
      Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    else Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  }
}

// witness: apps/web/src/components/zerops/SidebarZeropsTree.tsx | group !== undefined && kind === "solo" ? refs.openPage : undefined → group !== undefined ? refs.openPage : undefined
it("MN411: A project group and a solo Mate each show one Board press", async () => {
  await withSidebar("mate-lines", async (host) => {
    const group = host.querySelector('[data-zerops-group="glade"]');
    const heading = group?.querySelector('[data-zerops-surface="sidebar-project"]');
    await act(() => {
      heading?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });

    const boardPress = '[data-zerops-surface="sidebar-project-page"]';
    expect(group?.querySelectorAll("[data-zerops-mate-row]")).toHaveLength(2);
    expect(group?.querySelectorAll(boardPress)).toHaveLength(1);
    expect(group?.querySelectorAll(`[data-zerops-mate-row] ${boardPress}`)).toHaveLength(0);
    expect(host.querySelectorAll(`[data-zerops-mate-row="tea-wren"] ${boardPress}`)).toHaveLength(
      1,
    );
  });
});

// witness: apps/web/src/components/zerops/SidebarZeropsTree.tsx | <span data-zerops-surface="sidebar-mate-name">{name}</span> → <span data-zerops-surface="sidebar-mate-name">{distinctProject ? `${project} · ${name}` : name}</span>
it("MN403: A project's only Mate exposes the same exact-name button selector as a nested Mate", async () => {
  await withSidebar("answered", (host) => {
    const names = host.querySelectorAll(
      '[data-zerops-surface="sidebar-mate-row"] button[data-row-control] [data-zerops-surface="sidebar-mate-name"]',
    );
    expect(Array.from(names, (name) => name.textContent)).toEqual(["Wren"]);
  });
});
