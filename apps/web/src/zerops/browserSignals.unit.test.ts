import { makePlatformSignals, type PageEvent } from "@t3tools/client-runtime/zerops/knowledge";
import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it } from "vite-plus/test";
import { makeTabVisibility } from "./tabVisibility";

function fakeTab() {
  let hidden = false;
  let time = 0;
  let hear: ((event: PageEvent) => void) | undefined;
  const signals = makePlatformSignals({
    hidden: () => hidden,
    online: () => true,
    now: () => ({ wall: time, mono: time }),
    listen: (onEvent) => {
      hear = onEvent;
      return () => {
        hear = undefined;
      };
    },
  });
  return {
    visibility: makeTabVisibility(signals),
    show(shown: boolean) {
      time += 1_000;
      hidden = !shown;
      hear?.({ type: "visibility", hidden });
    },
  };
}

// witness: apps/web/src/zerops/tabVisibility.ts | stop(); → void stop;
it("CDS3: A setup read due in a hidden tab starts on the first return, once even if the tab hides and returns again", ({
  onTestFinished,
}) => {
  const { visibility, show } = fakeTab();
  const reads: string[] = [];

  show(false);
  const stop = visibility.runWhenShown(() => reads.push("setup"));
  onTestFinished(stop);
  expect(reads).toEqual([]);

  show(true);
  expect(reads).toEqual(["setup"]);
  show(false);
  show(true);
  expect(reads).toEqual(["setup"]);
});

// witness: apps/web/src/zerops/tabVisibility.ts | useSyncExternalStore(subscribe, isShown, () => true) → useSyncExternalStore(subscribe, () => true, isShown)
it("CDS4: The tab-shown hook reports hidden and then shown during a short tab switch", ({
  onTestFinished,
}) => {
  const { visibility, show } = fakeTab();
  const actEnvironment = "IS_REACT_ACT_ENVIRONMENT";
  const original = Object.getOwnPropertyDescriptor(globalThis, actEnvironment);
  Object.defineProperty(globalThis, actEnvironment, { configurable: true, value: true });
  function TabShown() {
    return visibility.useShown() ? "shown" : "hidden";
  }
  let tree: ReactTestRenderer | undefined;
  onTestFinished(() => {
    try {
      act(() => tree?.unmount());
    } finally {
      if (original) Object.defineProperty(globalThis, actEnvironment, original);
      else Reflect.deleteProperty(globalThis, actEnvironment);
    }
  });
  act(() => {
    tree = create(createElement(TabShown));
  });

  expect(tree?.toJSON()).toBe("shown");
  act(() => show(false));
  expect(tree?.toJSON()).toBe("hidden");
  act(() => show(true));
  expect(tree?.toJSON()).toBe("shown");
});
