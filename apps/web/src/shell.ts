/** The app around the page, where there is one: the web's one reader of `window.mateShell`. */
import type { ShellBridge } from "@t3tools/contracts";

declare global {
  interface Window {
    readonly mateShell?: ShellBridge;
  }
}

export function shell(): ShellBridge {
  return window.mateShell ?? {};
}

/** Whether the page runs in Mate's own iPhone app. */
export function inShell(): boolean {
  return window.mateShell !== undefined;
}
