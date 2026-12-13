import { askConfirm } from "~/confirmDialog";

let pendingConfirmations = 0;

/** Whether a terminal-close confirmation is currently waiting on the user. */
export function isTerminalCloseConfirmPending(): boolean {
  return pendingConfirmations > 0;
}

/**
 * Confirmation for individual terminal close actions: drawer buttons, panel
 * buttons, the `terminal.close` keybinding, and closing a terminal surface from
 * the tab strip. Auto-exit cleanup and bulk tab closes skip this path and close
 * directly.
 */
export async function confirmTerminalClose(
  labels: readonly [string, ...string[]],
): Promise<boolean> {
  pendingConfirmations += 1;
  try {
    return await askConfirm(
      labels.length === 1
        ? {
            title: `Close terminal "${labels[0]}"?`,
            description: "This stops the running process and clears its history.",
            confirm: "Close terminal",
            tone: "destructive",
          }
        : {
            title: `Close ${labels.length} terminals?`,
            description: `This stops their running processes and clears their histories: ${labels
              .map((label) => `"${label}"`)
              .join(", ")}.`,
            confirm: "Close terminals",
            tone: "destructive",
          },
    );
  } catch {
    return false;
  } finally {
    pendingConfirmations -= 1;
  }
}
