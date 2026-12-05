import { EnvironmentId, ZeropsUserId } from "@t3tools/contracts";
import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it } from "vite-plus/test";

import { legacyStateElement } from "~/design/mount";
import { createMemoryStorage } from "~/lib/storage";
import { closeAccountLifetime, openAccountLifetime } from "~/zerops/accountLifetime";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { useSidebarMateMenus } from "./useSidebarMateMenus";

const candidate: ZeropsCandidatePresentation = {
  key: "mate-a",
  project: { id: "project-a", name: "Mate A", status: "ACTIVE" },
  group: "connected",
  presence: "known",
  environmentId: EnvironmentId.make("mate-a"),
};

// witness: apps/web/src/zerops/mutedMates.ts | mutedMatesPreference.useValue() → mutedMatesPreference["useValue" as const]()
it("MMO5: Changing a Mate's notification mute updates its sidebar menu", async () => {
  const user = { id: ZeropsUserId.make("account-a"), email: "viewer@example.test" };
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalActFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperties(globalThis, {
    window: {
      configurable: true,
      value: Object.assign(new EventTarget(), { localStorage: createMemoryStorage(), CustomEvent }),
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });

  function MutePress() {
    const { getMateActions } = useSidebarMateMenus({ threads: [] });
    const actions = getMateActions(candidate, undefined);
    return createElement("button", {
      type: "button",
      "aria-pressed": actions?.muted,
      onClick: actions?.toggleMute,
    });
  }

  let root: ReactTestRenderer | undefined;
  try {
    openAccountLifetime(user.id);
    await act(() => {
      root = create(
        legacyStateElement(createElement(MutePress), {
          viewer: { user, activeOrganization: null },
        }),
      );
    });
    const press = root!.root.findByType("button");
    expect(press.props["aria-pressed"]).toBe(false);
    let pressError: unknown;
    try {
      await act(() => {
        press.props.onClick();
      });
    } catch (error) {
      pressError = error;
    }
    expect(pressError).toBeUndefined();
    expect(press.props["aria-pressed"]).toBe(true);
  } finally {
    await act(() => root?.unmount());
    await closeAccountLifetime();
    if (originalActFlag)
      Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", originalActFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
