/** A press's failure as the person reads it: the source's own words, or none where no answer came. */
import * as Schema from "effect/Schema";

import { MateFeedReadFailed } from "./mateFeedReads.ts";

const isMateFeedReadFailed = Schema.is(MateFeedReadFailed);

/** Failures that carry no answer: the connection or the Mate went, or time ran out. */
const CUT_TAGS: ReadonlySet<string> = new Set([
  "RpcClientError",
  "EnvironmentRpcUnavailableError",
  "EnvironmentNotRegisteredError",
  "TimeoutError",
  "TimeoutException",
]);

/**
 * A failed press's cause (an atom command's squashed failure) in its source's own words: a
 * refusal's, a read's the feed refused, an answer's the client could not decode. `null` where
 * nobody answered the press, so a surface says that and never a refusal nobody gave.
 */
export function pressFailureWords(cause: unknown): string | null {
  if (isMateFeedReadFailed(cause)) return cause.cut ? null : cause.message;
  if (typeof cause !== "object" || cause === null) return null;
  const { _tag, detail, message } = cause as {
    _tag?: unknown;
    detail?: unknown;
    message?: unknown;
  };
  if (typeof _tag === "string" && CUT_TAGS.has(_tag)) return null;
  if (typeof detail === "string" && detail.trim() !== "") return detail;
  if (typeof message === "string" && message.trim() !== "") return message;
  return null;
}
