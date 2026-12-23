/**
 * A Mate's designs as the side panel's Design tab shows them: still being read, the list with the
 * places a new design can go, or why it could not be read.
 */
import type { DesignList, DesignSummary } from "@t3tools/contracts";

import type { FailureReason, Known } from "./knowledge/index.ts";

export type DesignListView =
  | { readonly state: "reading" }
  | {
      readonly state: "known";
      readonly designs: ReadonlyArray<DesignSummary>;
      /** The working copies a new design may go in, as its path begins: `app`, `""` the Mate's own. */
      readonly copies: ReadonlyArray<string>;
      /** The guide's whole address, for the agent in the container (`<design_context>`). */
      readonly guide: string;
    }
  | { readonly state: "failed"; readonly message: string };

const READING: DesignListView = { state: "reading" };

const failureMessage = (failure: FailureReason): string =>
  failure.kind === "refused"
    ? failure.words
    : failure.kind === "offline"
      ? "You're offline."
      : "The Mate didn't answer.";

export function designListView(read: Known<DesignList>): DesignListView {
  if (read.state === "known") {
    const { designs, copies, guide } = read.value;
    return { state: "known", designs, copies, guide };
  }
  if (read.state === "failed") return { state: "failed", message: failureMessage(read.failure) };
  return READING;
}
