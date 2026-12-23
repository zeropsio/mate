/**
 * A new version of the Mac app itself, downloaded and waiting for a restart (`desktopBridge`). The
 * web in its window is never older than a tab's: that newness is `newVersion.ts`.
 */
import { useSyncExternalStore } from "react";

let ready: string | null = null;
const listeners = new Set<() => void>();

function hear(version: string | null): void {
  if (version === null || version === ready) return;
  ready = version;
  for (const listener of listeners) listener();
}

const bridge = typeof window === "undefined" ? undefined : window.desktopBridge;
bridge?.onUpdateReady(hear);
bridge?.readyUpdate().then(hear, () => undefined);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The version of the Mac app a restart brings; null when there is none, and in a browser. */
export function useReadyAppUpdate(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => ready,
    () => null,
  );
}

export const APP_UPDATE_WORDS = {
  name: "New version",
  press: "Restart to get the new Mate. Your Mates keep working.",
} as const;
