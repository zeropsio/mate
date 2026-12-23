/**
 * *Dismiss* and *Start over* on a creation HQ recorded: HQ's birth goes first, and the tab's row
 * once HQ answered. An answer that never came keeps the row, its press there to give again; a birth
 * HQ refuses to delete keeps its own row and Delete in the menu, so this tab's still goes.
 */
import type { OperationProgress } from "@t3tools/client-runtime/data";
import { failureWords } from "@t3tools/shared/failureWords";

import { writeTrouble } from "./zeropsWrite";

export async function letGoOfCreation(input: {
  readonly send: () => Promise<{
    readonly progress: OperationProgress;
    readonly evidence: string | null;
  }>;
  /** What the person is told of a birth that stays. */
  readonly say: (words: string) => void;
  readonly go: () => void;
}): Promise<void> {
  try {
    const { progress, evidence } = await input.send();
    const trouble = writeTrouble(progress, evidence);
    if (trouble !== null) input.say(trouble);
    if (trouble === null || progress.stage === "refused") input.go();
  } catch (cause) {
    input.say(failureWords(cause, "Nothing was sent. Try again."));
  }
}
