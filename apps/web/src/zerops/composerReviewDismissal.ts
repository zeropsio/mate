/** Account-local review dismissal preferences. No source text, face or verdict is stored. */
import { ForwardCompatibleRecord } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { storedValue } from "../lib/storedState";

const dismissals = storedValue(
  "mate:composer-review-dismissals",
  ForwardCompatibleRecord(Schema.String),
  {},
);

export function dismissedComposerReview(threadKey: string): string | undefined {
  return dismissals.read()[threadKey];
}

export function dismissComposerReview(threadKey: string, changeId: string): void {
  dismissals.write({ ...dismissals.read(), [threadKey]: changeId });
}
