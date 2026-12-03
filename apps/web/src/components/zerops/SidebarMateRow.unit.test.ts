// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import sidebarWaits from "~/design/sidebar-waits.flow";

// witness: apps/web/src/components/zerops/SidebarZeropsTree.tsx | <span>{name}</span> → {name}
it("MN403: A project's only Mate exposes the same exact-name button selector as a nested Mate", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const actEnvironment = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  try {
    await act(() => root.render(stateElement(sidebarWaits, "answered")));
    const names = host.querySelectorAll(
      'button[data-zerops-surface="sidebar-mate"] [data-zerops-surface="sidebar-mate-name"] > *',
    );
    expect(Array.from(names, (name) => name.textContent)).toEqual(["Wren"]);
  } finally {
    await act(() => root.unmount());
    if (actEnvironment === undefined)
      Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    else Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  }
});
