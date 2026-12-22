/**
 * What the engine's refusal of a send says of the message: a press too late to go on with the run
 * that broke off (Try again, Continue after a restart), as a run already went on with it or newer
 * work came after it, so sending it again could only be refused again. And whether the engine
 * answered at all.
 *
 * @module zerops/sendRefusal
 */
import { engineGaveNoAnswer, engineRefusalCode } from "@t3tools/client-runtime/data";

const TOO_LATE: ReadonlySet<string> = new Set(["run-continued", "nothing-to-continue"]);

/** Whether a send's failure is the engine refusing a press too late to go on with its run. */
export function continueTooLate(failure: unknown): boolean {
  const code = engineRefusalCode(failure);
  return code !== null && TOO_LATE.has(code);
}

/** Whether a send failed with no answer: sent again with its own ids, the Mate takes it once. */
export function sendUnanswered(failure: unknown): boolean {
  return engineGaveNoAnswer(failure);
}
