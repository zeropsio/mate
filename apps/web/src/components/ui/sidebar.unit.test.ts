// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { Sidebar, SidebarProvider } from "./sidebar";

/** Sets a global for the test's length and answers how to put back what stood there. */
function lend(name: string, value: unknown): () => void {
  const before = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value, writable: true });
  return () => {
    if (before) Object.defineProperty(globalThis, name, before);
    else Reflect.deleteProperty(globalThis, name);
  };
}

// witness: apps/web/src/components/ui/sidebar.tsx |             initialFocus={popup} →
it("UI-MENUSWIPE: A phone's menu brought out by a swipe takes the keys itself and lights none of its presses; breaks: every swipe to the menu puts a ring on the Chief, as if the reader had gone there", async () => {
  const giveBack = [
    lend("IS_REACT_ACT_ENVIRONMENT", true),
    lend("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  ];
  // The worker's files share one document, and a selection left in it holds the swipe back.
  window.getSelection()?.removeAllRanges();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(() =>
      root.render(
        createElement(
          SidebarProvider,
          null,
          createElement(Sidebar, null, createElement("button", { type: "button" }, "Chief")),
          createElement("main", null, "Page"),
        ),
      ),
    );
    const page = host.querySelector("main")!;
    const finger = (type: string, clientX: number) =>
      act(() => {
        const touch = { identifier: 1, target: page, clientX, clientY: 300 };
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(event, { touches: [touch], changedTouches: [touch] });
        page.dispatchEvent(event);
      });
    await finger("touchstart", 100);
    await finger("touchmove", 200);
    const menu = document.querySelector("[data-sidebar=sidebar]");
    expect(menu).not.toBeNull();
    // The dialog moves the focus a frame after it opens.
    await expect.poll(() => menu!.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(menu);
  } finally {
    await act(() => root.unmount());
    host.remove();
    for (const back of giveBack) back();
  }
});
