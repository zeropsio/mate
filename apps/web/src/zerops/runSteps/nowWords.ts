/**
 * What a Mate does this moment, in words: thinking, writing, a step, an operation it waits on, or
 * a wait on the person. The run card's now line and a working Mate's menu and crew rows say it in
 * these one words.
 */
import { designLookOf, designLookWords } from "@t3tools/client-runtime/zerops/designLooks";
import {
  browserCheckCaption,
  browserPageWords,
  operationLineWords,
  type ZeropsOperation,
} from "@t3tools/client-runtime/zerops/model";

import type { StepKind, WorkStep } from "./steps";

export const THINKING_WORDS = "Thinking";
export const WRITING_WORDS = "Writing";

/** One call at work this moment: a step, a platform operation, or a wait on the person. */
export type CallNow =
  | { readonly kind: "step"; readonly step: WorkStep }
  | { readonly kind: "operation"; readonly operation: ZeropsOperation }
  | { readonly kind: "waiting"; readonly on: "answer" | "approval" };

/** Several steps of one kind at once, said by their kind: "Running 3 commands", "Reading 2 files". */
const SEVERAL: Partial<Record<StepKind, (count: number) => string>> = {
  command: (count) => `Running ${count} commands`,
  read: (count) => `Reading ${count} files`,
  edit: (count) => `Editing ${count} files`,
  search: (count) => `Running ${count} searches`,
  web: (count) => `Reading ${count} pages`,
  look: (count) => `Looking at ${count} pictures`,
};

/** Several steps at once, in words: by their kind when they share one. */
export function severalWords(steps: ReadonlyArray<WorkStep>): string {
  const kinds = new Set(steps.map((step) => step.kind));
  const [only] = kinds;
  const say = kinds.size === 1 && only !== undefined ? SEVERAL[only] : undefined;
  return say === undefined ? `Running ${steps.length} steps` : say(steps.length);
}

/** A step as the now line says it: its own words, else its command. */
export function stepNowWords(step: WorkStep): string {
  return step.words ?? step.code ?? "Running a command";
}

/** A platform operation as the now line says it: a check names its page. */
export function operationNowWords(operation: ZeropsOperation): string {
  if (operation.liveCallTitle !== undefined) return operation.liveCallTitle;
  if (operation.kind !== "browser") return operationLineWords(operation);
  // A look at one of the Mate's own designs is said as the screen it is.
  const look = designLookOf(operation.subject);
  return look === null
    ? `Checking ${browserPageWords(browserCheckCaption(operation))} in the browser`
    : `Looking at ${designLookWords(look)}`;
}

/**
 * A wait on the person, in words: their answer to its question, or their approval. `whose` names
 * them to a colleague who reads along and cannot give it; absent, it is the reader's own.
 */
export function waitingWords(on: "answer" | "approval", whose?: string): string {
  const theirs = whose === undefined ? "your" : `${whose}'s`;
  return on === "approval" ? `Waiting for ${theirs} approval` : `Waiting for ${theirs} answer`;
}

/** One call at work this moment, in words. */
export function callNowWords(line: CallNow): string {
  switch (line.kind) {
    case "step":
      return stepNowWords(line.step);
    case "operation":
      return operationNowWords(line.operation);
    case "waiting":
      return waitingWords(line.on);
  }
}
