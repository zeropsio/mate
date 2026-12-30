/**
 * A Mate connection lives as long as HQ's grant (`grantSeconds`, wire-grant) unless the browser
 * presents a fresh ticket on it (`zerops.grant.extend`). This schedule extends it at 40 % of the
 * last grant: HQ asked with `extend: true`, its ticket presented through the Mate's RPC, whose
 * answer is the next grant. A ticket HQ left the Mate unanswered about decided nothing, so a fresh
 * one is asked like after HQ's own transient failure, past the grant's end too: the Mate may keep the
 * connection while HQ is silent, and ends it itself. A person HQ refuses a ticket is refused where
 * the Mate does not hear it, so there the connection ends itself at its grant's end. One extension at a time, nothing kept beyond the
 * connection's scope.
 */
import { type EnvironmentId, WS_METHODS } from "@t3tools/contracts";
import type { HqMateAdmission } from "@t3tools/shared/hqStream";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";

import type { ConnectionGrant } from "../connection/model.ts";
import { reconnectWaitMs } from "../connection/reconnectSchedule.logic.ts";
import type { WsRpcProtocolClient } from "./protocol.ts";

/**
 * The share of a grant after which the browser extends it. The rest, 540 s of 900 s, is for asking
 * again while HQ or Zerops does not answer.
 */
const EXTEND_AT = 0.4;

/** The least wait before the next ask, after an ask that itself took the ladder's step or longer. */
const ASK_AGAIN_MIN_MS = 2_000;

/** A grant in force: since when (ms) and for how many seconds. */
interface GrantInForce {
  readonly since: number;
  readonly seconds: number;
}

/**
 * How long to wait (ms) before the next ask for an extension of `grant`, at `now`, after `failures`
 * transient failures since it began: 40 % into the grant, then the reconnect ladder's steps, each
 * counted from the start of the ask that failed (`askedAt`): one may hang longer than a step.
 */
function nextExtensionWaitMs(
  grant: GrantInForce,
  failures: number,
  askedAt: number,
  now: number,
): number {
  return failures === 0
    ? Math.max(0, grant.since + grant.seconds * 1000 * EXTEND_AT - now)
    : Math.max(ASK_AGAIN_MIN_MS, askedAt + reconnectWaitMs(failures, true) - now);
}

/**
 * Extends the connection's grant before each one runs out, until HQ or the Mate refuses. Runs in the connection's scope and ends with it.
 */
export const extendGrant = Effect.fnUntraced(function* (input: {
  readonly environmentId: EnvironmentId;
  readonly grant: ConnectionGrant;
  readonly client: WsRpcProtocolClient;
  readonly onAdmission?: (entry: HqMateAdmission) => Effect.Effect<void>;
  /** Ends the connection: HQ refused its person a ticket and its grant is over. */
  readonly end: Effect.Effect<unknown>;
}) {
  let grant: GrantInForce = { since: yield* Clock.currentTimeMillis, seconds: input.grant.seconds };
  let failures = 0;
  let askedAt = grant.since;
  for (;;) {
    yield* Effect.sleep(
      nextExtensionWaitMs(grant, failures, askedAt, yield* Clock.currentTimeMillis),
    );
    // The Mate counts the new grant from when it asks HQ about the ticket, after this ask began:
    // this ask's start is the conservative beginning of it.
    askedAt = yield* Clock.currentTimeMillis;
    const asked = yield* Effect.result(input.grant.ask);
    if (Result.isFailure(asked)) {
      if (asked.failure._tag === "ConnectionBlockedError") {
        const left = grant.since + grant.seconds * 1000 - (yield* Clock.currentTimeMillis);
        yield* Effect.sleep(Math.max(0, left));
        yield* input.end;
        return;
      }
      failures += 1;
      continue;
    }
    const extended = yield* Effect.result(
      input.client[WS_METHODS.zeropsExtendGrant]({ ticket: asked.success.ticket }),
    );
    // `ZeropsGrantExtensionError` leaves only a reconnect with a new ticket, `EnvironmentAuthorizationError`
    // is a Mate with nothing to extend, and a transport failure is the connection ending.
    if (Result.isFailure(extended)) {
      if (extended.failure._tag !== "ZeropsGrantExtensionUnansweredError") return;
      failures += 1;
      continue;
    }
    yield* input.onAdmission?.(asked.success.entry) ?? Effect.void;
    grant = { since: askedAt, seconds: extended.success.grantSeconds };
    failures = 0;
    yield* Effect.logInfo("Mate connection grant extended.", {
      environmentId: input.environmentId,
      grantSeconds: grant.seconds,
    });
  }
});
