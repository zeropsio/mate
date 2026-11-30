/**
 * When the open account's page asks which build is live (`appShell/appShellClient.ts`): as the tab
 * is shown or comes back, and as HQ's link returns after a loss (`hqLink`), the moment a release
 * most often follows. A signed-out tab asks nothing.
 */
import { shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import type { PlatformSignal, PlatformSignals } from "@t3tools/client-runtime/zerops/knowledge";
import type { AtomRegistry } from "effect/reactivity";

import { askLiveBuild, followLiveBuild } from "../appShell/appShellClient";
import { hearLiveBuild } from "../lib/newVersion";

const tabReturned = (signal: PlatformSignal): boolean =>
  signal.type === "restored" ||
  (signal.type === "visibility" && !signal.hidden) ||
  (signal.type === "wake" && signal.cause === "resume");

/** Asks on the account's events until the returned function unbinds it. */
export function bindAccountLiveBuild(
  signals: PlatformSignals,
  registry: AtomRegistry.AtomRegistry,
): () => void {
  let hqLost = false;
  const releases = [
    followLiveBuild(hearLiveBuild),
    signals.listen((signal) => {
      if (tabReturned(signal)) askLiveBuild();
    }),
    registry.subscribe(
      shownHqNavigationAtom,
      ({ link }) => {
        const returned = hqLost && link.kind === "live";
        // A link that never answered here was not lost: another organization's begins as one.
        hqLost = link.kind !== "live" && link.since !== null;
        if (returned) askLiveBuild();
      },
      { immediate: true },
    ),
  ];
  return () => {
    for (const release of releases) release();
  };
}
