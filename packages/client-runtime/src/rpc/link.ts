/**
 * A Mate's link as a request to it meets it: whether a failed request never left this client, and
 * the wait for the link to be up.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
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
