// @vitest-environment happy-dom

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { archiveReading } from "../../design/archive.fixtures";
import { findJumpPages } from "../zerops/jumpPages";
import { ArchiveView } from "./ArchiveSettings";

// witness: apps/web/src/components/settings/ArchiveSettings.tsx | searchableSetting("archive").id → searchableSetting("archive").title
it("TI-ARCHIVE-JUMP: Jump focuses Archived chats and clears the hash whether Archive opens or is already open.", async () => {
  const [page] = findJumpPages("Archived chats", { withOrganization: true, administers: false });
  const { to, hash } = page ?? {};
  if (!to || !hash) throw new Error("Jump has no destination for Archived chats");
  const root = createRootRoute();
  const archive = createRoute({
    getParentRoute: () => root,
    path: "/settings/archived",
    component: () => createElement(ArchiveView, archiveReading),
  });
  const router = createRouter({
    routeTree: root.addChildren([archive]),
    history: createMemoryHistory({ initialEntries: [`${to}#${hash}`] }),
  });
  const host = document.body.appendChild(document.createElement("div"));
  const view = createRoot(host);
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  try {
    await act(() => view.render(createElement(RouterProvider, { router })));
    expect(document.activeElement?.id).toBe(hash);
    expect(router.state.location.hash).toBe("");

    document.getElementById(hash)?.blur();
    await act(() => router.navigate({ to, hash, hashScrollIntoView: false }));
    expect(document.activeElement?.id).toBe(hash);
    expect(router.state.location.hash).toBe("");
  } finally {
    await act(() => view.unmount());
    host.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
