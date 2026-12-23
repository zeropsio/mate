/**
 * A design's history as its Mate reads it from the project: asked when a person looks at it, never
 * held. A state of it is whole, so it is drawn like the design itself; bringing one back is a write,
 * whose lost answer is said and never sent again.
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import {
  DesignError,
  EnvironmentAuthorizationError,
  WS_METHODS,
  type DesignBringBackInput,
  type DesignHistory,
  type DesignPast,
  type EnvironmentId,
} from "@t3tools/contracts";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { request } from "../../rpc/client.ts";
import { ANSWER_LOST, answerOf, linkUp, neverLeft } from "../../rpc/link.ts";
import type { MateDesignKey } from "../families/mateDesign.ts";
import { STREAM_POLICY } from "../streamMachine.ts";

const isSaid = Schema.is(Schema.Union([DesignError, EnvironmentAuthorizationError]));
/** Bringing back saves what stands first, then again: two pushes. */
const BRING_BACK_BOUND_MS = 150_000;

export function makeDesignHistoryReads(registry: EnvironmentRegistry["Service"]) {
  /** The Mate's own words for why not, or what is known of an answer that did not come. */
  const failed = (failure: unknown, lost: string) =>
    new Error(
      isSaid(failure) ? failure.message : neverLeft(failure) ? "The Mate is not connected." : lost,
    );
  /** A read whose link goes waits for the next and asks again: it opens once the Mate is back. */
  const read = async <A, E>(
    environmentId: EnvironmentId,
    asked: Effect.Effect<A, E>,
  ): Promise<A> => {
    for (;;) {
      const answer = await answerOf(asked);
      if (answer._tag === "Success") return answer.success;
      const gone = answer.failure === ANSWER_LOST || neverLeft(answer.failure);
      if (!gone || !(await Effect.runPromise(linkUp(registry, environmentId))))
        throw failed(answer.failure, "The Mate didn't answer.");
    }
  };
  return {
    history: ({ environmentId, path }: MateDesignKey): Promise<DesignHistory> =>
      read(
        environmentId as EnvironmentId,
        registry
          .run(environmentId as EnvironmentId, request(WS_METHODS.designsHistory, { path }))
          .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs)),
      ),
    past: ({ environmentId, path }: MateDesignKey, id: string): Promise<DesignPast> =>
      read(
        environmentId as EnvironmentId,
        registry
          .run(environmentId as EnvironmentId, request(WS_METHODS.designsPast, { path, id }))
          .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs)),
      ),
    bringBack: async (
      { environmentId, path }: MateDesignKey,
      input: Omit<DesignBringBackInput, "path">,
    ): Promise<void> => {
      const answer = await answerOf(
        registry
          .run(
            environmentId as EnvironmentId,
            request(WS_METHODS.designsBringBack, { path, ...input }),
          )
          .pipe(Effect.timeout(BRING_BACK_BOUND_MS)),
      );
      if (answer._tag === "Failure")
        throw failed(
          answer.failure,
          "The Mate's answer was lost: the design shows whether it was brought back.",
        );
    },
  };
}
