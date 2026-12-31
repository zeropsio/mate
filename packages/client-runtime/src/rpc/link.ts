/**
 * A Mate's link as a request to it meets it: whether a failed request never left this client, and
 * the wait for the link to be up.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { EnvironmentNotRegisteredError, type EnvironmentRegistry } from "../connection/registry.ts";
import { EnvironmentSupervisor } from "../connection/supervisor.ts";
import { EnvironmentRpcUnavailableError } from "./client.ts";

const isUnavailable = Schema.is(EnvironmentRpcUnavailableError);
const isUnregistered = Schema.is(EnvironmentNotRegisteredError);

/**
 * The link refused the request before it left: no session to the Mate, or no such Mate in this
 * account. The Mate cannot have received it, so it is unsent, never in doubt.
 */
export const neverLeft = (
  error: unknown,
): error is EnvironmentRpcUnavailableError | EnvironmentNotRegisteredError =>
  isUnavailable(error) || isUnregistered(error);

/**
 * The Mate knows no such request: it runs a version from before the request was made (the web is
 * newer than a Mate not yet updated). Its server answers in Effect RPC's own words, as a defect,
 * which reaches this client as those words or an error carrying them.
 */
export const unknownToMate = (error: unknown): boolean => {
  const said =
    typeof error === "string"
      ? error
      : typeof error === "object" && error !== null && "message" in error
        ? String(error.message)
        : "";
  return said.startsWith("Unknown request tag: ");
};

/** The link went under a request: whether the Mate got it, and what came of it, is not known. */
export const ANSWER_LOST = "answer-lost";

/**
 * How a request to a Mate ended, as a value. A link that goes interrupts what waits on it: that is
 * an answer lost, never an interruption for a person to read.
 */
export const answerOf = <A, E>(
  asked: Effect.Effect<A, E>,
): Promise<Result.Result<A, E | typeof ANSWER_LOST>> =>
  Effect.runPromise(
    Effect.result(asked).pipe(
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.succeed(Result.fail(ANSWER_LOST as typeof ANSWER_LOST))
          : Effect.failCause(cause),
      ),
    ),
  );

/**
 * Ends `true` once the Mate's link is up, on whichever supervisor the account holds for it then (a
 * replaced one included), or `false` once the account no longer holds the Mate.
 */
export const linkUp = (
  registry: Pick<EnvironmentRegistry["Service"], "entries" | "followStream">,
  environmentId: EnvironmentId,
): Effect.Effect<boolean> =>
  Effect.raceFirst(
    registry
      .followStream(
        environmentId,
        Stream.unwrap(
          Effect.map(EnvironmentSupervisor, (supervisor) =>
            SubscriptionRef.changes(supervisor.session),
          ),
        ),
      )
      .pipe(Stream.filter(Option.isSome), Stream.runHead, Effect.as(true)),
    SubscriptionRef.changes(registry.entries).pipe(
      Stream.filter((entries) => !entries.has(environmentId)),
      Stream.runHead,
      Effect.as(false),
    ),
  );
