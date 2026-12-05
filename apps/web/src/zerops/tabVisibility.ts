import type { PlatformSignals } from "@t3tools/client-runtime/zerops/knowledge";
import { useSyncExternalStore } from "react";

/** Visibility for a single tab, including short tab switches between connection wakes. */
export function makeTabVisibility(signals: PlatformSignals) {
  const isShown = () => !signals.hidden();
  const subscribe = (hear: () => void) =>
    signals.listen((signal) => {
      if (signal.type === "visibility") hear();
    });

  /** Whether the tab is shown. A visible wait starts a new stretch on each return. */
  function useShown(): boolean {
    return useSyncExternalStore(subscribe, isShown, () => true);
  }

  /** A read due while hidden waits for the tab to be shown. The result stops that wait. */
  function runWhenShown(run: () => void): () => void {
    if (isShown()) {
      run();
      return () => undefined;
    }
    const stop = subscribe(() => {
      if (!isShown()) return;
      stop();
      run();
    });
    return stop;
  }

  return { isShown, subscribe, useShown, runWhenShown };
}
