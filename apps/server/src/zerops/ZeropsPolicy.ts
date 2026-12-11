/**
 * ZeropsPolicy - what T3 does with git that a Zerops project must not do,
 * decided in one place: **no automatic upstream refresh.** A status poll
 * triggers a background `fetch` per remote, which on Zerops is unwanted
 * network from N services at once against a PAT-backed origin mate does not
 * own. `GitCheckout` enforces it rather than defaulting it, because a
 * hand-written RPC can ask for anything a mere default would allow.
 *
 * Threads have no worktree mode anywhere: each runs in the project's checkout.
 * On Zerops the isolation unit is a service, not a directory, so a parallel
 * feature is a sibling dev service the agent provisions, or its own project.
 *
 * The policy reads the server config **optionally**. That keeps the decider's
 * requirement set unchanged (a pure command decider that suddenly needed a
 * config service would ripple through every caller and every existing test),
 * and it fails in the safe direction: no config in context means the upstream
 * policy, which is exactly what a unit test that provides nothing sees.
 *
 * @module ZeropsPolicy
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { ServerConfig } from "../config.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";

export interface ZeropsPolicy {
  /** May a status read fetch from the remote in the background? */
  readonly upstreamRefreshAllowed: boolean;
}

/** Everywhere that is not a Zerops container. */
const UPSTREAM_POLICY: ZeropsPolicy = {
  upstreamRefreshAllowed: true,
};

/** Inside a Zerops project container. */
const ZEROPS_POLICY: ZeropsPolicy = {
  upstreamRefreshAllowed: false,
};

/** The policy in force for this server. */
export const zeropsPolicy: Effect.Effect<ZeropsPolicy> = Effect.serviceOption(ServerConfig).pipe(
  Effect.map((config) =>
    Option.isSome(config) && isZeropsEnvironment(config.value) ? ZEROPS_POLICY : UPSTREAM_POLICY,
  ),
);
