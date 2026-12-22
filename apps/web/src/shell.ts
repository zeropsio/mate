/** The app around the page, where there is one: the web's one reader of `window.mateShell`. */
import type { ShellBridge } from "@t3tools/contracts";

import { isElectron } from "./env";

declare global {
  interface Window {
    readonly mateShell?: ShellBridge;
  }
}

export function shell(): ShellBridge {
  return window.mateShell ?? {};
}

/** Whether Mate runs as an app of its own, whose permissions the device's settings hold. */
export function inApp(): boolean {
  const { standalone } = navigator as { readonly standalone?: boolean };
  return isElectron || inShell() || standalone === true;
}

/** Whether the page runs in Mate's own iPhone app. */
export function inShell(): boolean {
  return window.mateShell !== undefined;
}
