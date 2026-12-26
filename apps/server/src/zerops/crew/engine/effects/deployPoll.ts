/**
 * `crew.deployPoll` (replay-safe): whether a self-deploy onto a frozen host may
 * still run. An open deploy call onto the host is a deploy that runs, whatever the platform lists:
 * its process may not be there yet. With no call open the platform's process list says
 * (`CrewPlatformProcesses` and `deployStateOf`). `running` keeps the host frozen until the call
 * returns or a process Zerops pushes asks again; `settled` lets `crew.recover` bring its copies
 * back; `unknown` is never read as settled. A read writes nothing, so a re-run asks again.
 *
 * @module zerops/crew/engine/effects/deployPoll
 */
import * as Effect from "effect/Effect";
import type { ConversationId } from "@t3tools/contracts";

import { Conversations } from "../../../../engine/Conversations.ts";
import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { CrewPlatformProcesses, deployStateOf, type DeployState } from "../../crewDeployState.ts";
import { deployHostsOf } from "../decide.observed.ts";
import { CREW_EFFECT_KINDS, done, payloadOf } from "./shared.ts";

export interface DeployPollPayload {
  readonly host: string;
  /** The service's id, when the Mate knows it; otherwise the platform is read by name. */
  readonly serviceId?: string;
  /** The conversations whose deploy calls freeze the host. */
  readonly conversations: ReadonlyArray<ConversationId>;
}

export interface DeployPollValue {
  readonly state: DeployState;
}

export const makeDeployPoll = Effect.gen(function* () {
  const platform = yield* CrewPlatformProcesses;
  const conversations = yield* Conversations;

  /** Whether a deploy call onto `host` is open in one of `ids`; `unknown` when one was not read. */
  const callOnto = Effect.fnUntraced(function* (host: string, ids: ReadonlyArray<ConversationId>) {
    let answer: "open" | "none" | "unknown" = "none";
    for (const id of ids) {
      // A record holds an item only while it is open, and boot closes what a restart cut.
      const open = yield* conversations.state(id).pipe(
        Effect.map(({ items }) =>
          Object.values(items).some(({ body }) => deployHostsOf(body).includes(host)),
        ),
        Effect.catchCause((cause) =>
          Effect.logWarning("crew: a conversation's open calls were not read", cause),
        ),
      );
      if (open === true) return "open" as const;
      if (open === undefined) answer = "unknown";
    }
    return answer;
  });

  return {
    kind: CREW_EFFECT_KINDS.deployPoll,
    run: (row) =>
      Effect.gen(function* () {
        const payload = payloadOf<DeployPollPayload>(row);
        // The calls first: a call that returns after this read is told to the crew, which reads again.
        const call = yield* callOnto(payload.host, payload.conversations);
        if (call === "open") return done({ state: "running" } satisfies DeployPollValue);
        const processes = yield* platform.read;
        const listed: DeployState =
          processes === undefined
            ? "unknown"
            : deployStateOf(processes, { host: payload.host, serviceId: payload.serviceId });
        const state = call === "unknown" && listed === "settled" ? "unknown" : listed;
        return done({ state } satisfies DeployPollValue);
      }),
  } satisfies EffectHandler;
});
