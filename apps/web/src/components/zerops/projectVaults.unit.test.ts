// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import projectPage from "~/design/project-page.flow";

// witness: apps/web/src/components/zerops/vault/vaultOverview.logic.ts | `${unset.length} not set` → `${values} not set`
it("MN412: A named vault row shows the number of vault values and the ones still to set from its own project's vault read", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const actEnvironment = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  try {
    await act(() => root.render(stateElement(projectPage, "default")));
    const vaults = Array.from(host.querySelectorAll('[data-settings-section="vault"] button'));
    const production = vaults.find(
      (row) => row.querySelector('[data-slot="row-title"]')?.textContent === "Production",
    );
    const line = production?.querySelector('[data-slot="row-line"]')?.textContent;
    expect(line?.match(/\d+/g)?.map(Number)).toEqual([3, 1]);
  } finally {
    await act(() => root.unmount());
    if (actEnvironment === undefined)
      Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    else Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  }
});
