// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import access from "~/design/project-access.flow";
import { MERGING_CHOICES } from "~/design/project-access.fixtures";

// witness: apps/web/src/components/settingsNext/access/AccessView.tsx | panel={access.merging.canChange ? merging : undefined} → panel={undefined}
it("SNX12: Who merges and releases unfolds its choices in place under its row for those who may change them, opening no dialog.", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(access, "mateweb-access")));
    const change = [...container.querySelectorAll<HTMLElement>("[aria-expanded]")].find(
      (element) => element.textContent === "Change…",
    );
    expect(change?.getAttribute("aria-expanded")).toBe("false");
    await act(() => change?.click());
    expect(change?.getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain(MERGING_CHOICES);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
