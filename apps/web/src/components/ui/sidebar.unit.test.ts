// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";

import { Sidebar, SidebarProvider } from "./sidebar";

// witness: apps/web/src/components/ui/sidebar.tsx |             initialFocus={popup} →
it("UI-MENUSWIPE: A phone's menu brought out by a swipe takes the keys itself and lights none of its presses; breaks: every swipe to the menu puts a ring on the Chief, as if the reader had gone there", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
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
    const menu = () => document.querySelector<HTMLElement>("[data-sidebar=sidebar]");
    await vi.waitFor(() => expect(menu()?.contains(document.activeElement)).toBe(true));
    expect(document.activeElement).toBe(menu());
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
