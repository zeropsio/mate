/** Change row copy and its key. */
import type { FlowPullRequest } from "@t3tools/client-runtime/zerops";

/** A change by its number in the application. */
export const lineChangeKey = (pull: Pick<FlowPullRequest, "number">) => `#${String(pull.number)}`;

/** A change's row line: whose, then its state — "Juno · Ready to merge"; its state alone unnamed. */
export function changeRowLine(mate: string | undefined, words: string): string {
  return mate === undefined ? words : `${mate} · ${words}`;
}
