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

/** A tab whose raw events the case sends, counting the looks its signals say. */
function lookingTab(onTestFinished: (stop: () => void) => void) {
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
  const counted = { looks: 0 };
  onTestFinished(
    signals.listen((signal) => {
      if (signal.type === "looked") counted.looks += 1;
    }),
  );
  const page = (event: PageEvent) => {
    time += 1_000;
    if (event.type === "visibility") hidden = event.hidden;
    hear?.(event);
  };
  return { counted, page };
}

// witness: packages/client-runtime/src/zerops/knowledge/signals.ts | const looked = !state.hidden && !state.looking; → const looked = !state.hidden;
it("CDS-LOOKED: Coming back to the tab is one look even when the window's focus comes back with it, and focusing the window again after leaving it is another; breaks: every tab switch reads the open Mate files twice", ({
  onTestFinished,
}) => {
  const { counted, page } = lookingTab(onTestFinished);

  page({ type: "blur", left: true });
  page({ type: "visibility", hidden: true });
  page({ type: "visibility", hidden: false });
  page({ type: "focus" });
  expect(counted.looks).toBe(1);
  page({ type: "blur", left: true });
  page({ type: "focus" });
  expect(counted.looks).toBe(2);
});

// witness: packages/client-runtime/src/zerops/knowledge/signals.ts | looking: event.left ? false : state.looking, → looking: false,
it("CDS-LOOKFRAME: Focus moving into a frame of the page and back is no look, while focus leaving the page and coming back is; breaks: every click back from the preview reads the whole Files listing again", ({
  onTestFinished,
}) => {
  const { counted, page } = lookingTab(onTestFinished);

  page({ type: "blur", left: false });
  page({ type: "focus" });
  expect(counted.looks).toBe(0);
  page({ type: "blur", left: true });
  page({ type: "focus" });
  expect(counted.looks).toBe(1);
});
