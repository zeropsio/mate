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

import { automationFixtures } from "../../design/automation.fixtures";
import { EMPTY_JUMP_INDEX, JUMP_FROM_NOWHERE, jumpGroups } from "../zerops/JumpBox.logic";
import { findJumpPages } from "../zerops/jumpPages";
import { AutomationPageView } from "./AutomationSettings";

const targets = Object.entries({
  Slack: "settings-slack",
  Discord: "settings-discord",
  Model: "settings-automated-model",
  Key: "settings-org-ai-key",
  "One task stops after": "settings-task-limits",
  budget: "settings-monthly-budget",
  GitHub: "settings-github",
});

// witness: apps/web/src/components/settings/IntegrationRow.tsx | id={setting.id} → id={action ? setting.id : undefined}
it("TI-AUTOMATION-JUMP: Jump focuses the named Automation row for members and admins when the page opens or is already open.", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  try {
    for (const state of ["member", "member-none", "connected", "reading", "failed"] as const) {
      const fixture = automationFixtures[state];
      const viewer = { withOrganization: true, administers: fixture.admin !== null };
      const root = createRootRoute();
      const page = createRoute({
        getParentRoute: () => root,
        path: "/settings/automation",
        component: () => createElement(AutomationPageView, fixture),
      });
      const router = createRouter({
        routeTree: root.addChildren([page]),
        history: createMemoryHistory(),
      });
      const host = document.body.appendChild(document.createElement("div"));
      const view = createRoot(host);
      try {
        const order = state === "member-none" ? targets.toReversed() : targets;
        for (const [index, [query, surface]] of order.entries()) {
          const groups = jumpGroups(EMPTY_JUMP_INDEX, query, {
            ...JUMP_FROM_NOWHERE,
            findPages: (text) => findJumpPages(text, viewer),
          });
          const item = groups
            .flatMap((group) => group.items)
            .find((row) => row.kind === "page" && row.page.to === "/settings/automation");
          if (item?.kind !== "page" || !item.page.hash)
            throw new Error(`No Automation target for ${query}`);
          const { to, hash } = item.page;
          if (index === 0) {
            router.history.replace(`${to}#${hash}`);
            await act(() => view.render(createElement(RouterProvider, { router })));
          } else {
            await act(() => router.navigate({ to, hash, hashScrollIntoView: false }));
          }
          expect
            .soft(
              [
                document.activeElement?.getAttribute("data-zerops-surface"),
                router.state.location.hash,
              ],
              `${state} ${query}`,
            )
            .toEqual([surface, ""]);
        }
      } finally {
        await act(() => view.unmount());
        host.remove();
      }
    }
  } finally {
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
