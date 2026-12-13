/**
 * A Zerops write as an operation's send: what its answer classifies as. A write whose answer may
 * have been lost — no answer, a dropped socket, a server error — may have applied: uncertain,
 * never sent again blindly. A write its admission refused before sending was not taken. A refusal
 * keeps what Zerops said.
 *
 * @module data/operations/executors/write
 */
import * as Effect from "effect/Effect";

import {
  ZeropsApiError,
  ZeropsTargetWriteRefused,
  ZeropsWriteNotSent,
} from "../../../zerops/errors.ts";
import { zeropsFault } from "../../adapters/zeropsWire.ts";
import type { SubmissionFault } from "../coordinator.ts";
import { failureWords } from "@t3tools/shared/failureWords";

function faultOf(cause: unknown, targetWrite: boolean): SubmissionFault {
  const message = failureWords(cause, String(cause));
  // Refused before it was sent: final until the person changes the input or tries again.
  if (cause instanceof ZeropsWriteNotSent)
    return { outcome: "definitive-refusal", message, writeNotSent: true };
  if (!(cause instanceof ZeropsApiError)) return { outcome: "uncertain-acceptance", message };
  if (
    cause.kind === "network" ||
    cause.kind === "uncertain" ||
    ((targetWrite || cause instanceof ZeropsTargetWriteRefused) &&
      (cause.status === 401 || cause.status === 429)) ||
    (cause.status !== null && cause.status >= 500)
  )
    return { outcome: "uncertain-acceptance", message };
  // What Zerops itself said, where it said anything; else the client's words for its status.
  return {
    ...zeropsFault(cause),
    message: cause.detail ?? message,
    ...(cause.code === null ? {} : { code: cause.code }),
    ...((targetWrite || cause instanceof ZeropsTargetWriteRefused) &&
    cause.status !== null &&
    cause.status >= 400 &&
    cause.status < 500 &&
    cause.status !== 401 &&
    cause.status !== 429
      ? { synchronousRefusal: true as const }
      : {}),
  };
}

/** One Zerops write, its failure classified. */
export const verb = <A>(call: () => Promise<A>, options?: { readonly targetWrite?: true }) =>
  Effect.tryPromise({ try: call, catch: (cause) => faultOf(cause, options?.targetWrite === true) });
