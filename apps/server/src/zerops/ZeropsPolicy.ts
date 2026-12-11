/**
 * ZeropsPolicy - the two things T3 does with git that a Zerops project must
 * not do, decided in one place.
 *
 * 1. **No worktrees**, on Zerops or anywhere else: no server creates one
 *    since the upstream git flow went. The isolation unit on Zerops is a service, not a
 *    directory: a dev service has one `/var/www`, one process, one subdomain
 *    and one database, and a second checkout of its code is a checkout nobody
 *    serves. A parallel feature is a sibling dev service the agent provisions,
 *    or its own project. So `worktreePath` stays null and the project's
 *    default thread env mode stays `local`.
 * 2. **No automatic upstream refresh.** A status poll triggers a background
 *    `fetch` per remote, which on Zerops is unwanted network from N services
 *    at once against a PAT-backed origin mate does not own.
 *
 * Each rule is *enforced* rather than defaulted - at the decider for the
 * worktree state, in `GitCheckout` for the upstream refresh - because a
 * `.t3/project` file in a repository or a hand-written RPC can set anything a
 * mere default would allow.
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
  /** May a thread run in its own git worktree? */
  readonly worktreesAllowed: boolean;
  /** May a status read fetch from the remote in the background? */
  readonly upstreamRefreshAllowed: boolean;
}

/**
 * Everywhere that is not a Zerops container. No server creates a worktree since the upstream
 * git flow went, so no server offers one.
 */
const UPSTREAM_POLICY: ZeropsPolicy = {
  worktreesAllowed: false,
  upstreamRefreshAllowed: true,
};

/** Inside a Zerops project container. */
const ZEROPS_POLICY: ZeropsPolicy = {
  worktreesAllowed: false,
  upstreamRefreshAllowed: false,
};

/** The policy in force for this server. */
export const zeropsPolicy: Effect.Effect<ZeropsPolicy> = Effect.serviceOption(ServerConfig).pipe(
  Effect.map((config) =>
    Option.isSome(config) && isZeropsEnvironment(config.value) ? ZEROPS_POLICY : UPSTREAM_POLICY,
  ),
);
