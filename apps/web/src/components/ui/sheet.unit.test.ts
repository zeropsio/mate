// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { SheetGrab } from "./sheet";

// witness: apps/web/src/components/ui/sheet.tsx |     opened.observe(popup, { attributeFilter: ["data-open"] }); →
it("UI-SHEETBACK: A sheet or a menu swiped away that stays built stands at its own place the next time it opens; breaks: on a phone the Mate's menu opens off the screen under a scrim that takes every press", async () => {
  const flag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const popup = document.createElement("div");
  popup.toggleAttribute("data-open", true);
  Object.defineProperty(popup, "offsetHeight", { value: 300 });
  document.body.append(popup);
  try {
    const root = createRoot(popup);
    await act(() =>
      root.render(
        createElement(SheetGrab, {
          onClose: () => {
            popup.toggleAttribute("data-open", false);
          },
        }),
      ),
    );
    const bar = popup.querySelector<HTMLElement>("[data-slot=sheet-grab]")!;
    bar.setPointerCapture = () => {};
    const finger = (type: string, clientY: number) =>
      act(() => {
        bar.dispatchEvent(
          new PointerEvent(type, { bubbles: true, button: 0, clientY, pointerId: 1 }),
        );
      });
    await finger("pointerdown", 0);
    await finger("pointermove", 200);
    await finger("pointerup", 200);
    expect(popup.hasAttribute("data-open")).toBe(false);
    expect(popup.style.translate).toBe("0 300px");

    await act(async () => {
      popup.toggleAttribute("data-open", true);
    });
    expect(popup.style.translate).toBe("");
    await act(() => root.unmount());
  } finally {
    popup.remove();
    if (flag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", flag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
