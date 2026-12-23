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
import { neverLeft } from "../../rpc/link.ts";
import type { MateDesignKey } from "../families/mateDesign.ts";
import { STREAM_POLICY } from "../streamMachine.ts";

const isSaid = Schema.is(Schema.Union([DesignError, EnvironmentAuthorizationError]));
/** Bringing back saves what stands first, then again: two pushes. */
const BRING_BACK_BOUND_MS = 150_000;

export function makeDesignHistoryReads(registry: EnvironmentRegistry["Service"]) {
  /** The answer, or the Mate's own words for why not; `lost` for one that did not come. */
  const answered = async <A, E>(asked: Effect.Effect<A, E>, lost: string): Promise<A> => {
    const answer = await Effect.runPromise(Effect.result(asked));
    if (answer._tag === "Success") return answer.success;
    if (isSaid(answer.failure)) throw new Error(answer.failure.message);
    throw new Error(neverLeft(answer.failure) ? "The Mate is not connected." : lost);
  };
  return {
    history: ({ environmentId, path }: MateDesignKey): Promise<DesignHistory> =>
      answered(
        registry
          .run(environmentId as EnvironmentId, request(WS_METHODS.designsHistory, { path }))
          .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs)),
        "The Mate didn't answer.",
      ),
    past: ({ environmentId, path }: MateDesignKey, id: string): Promise<DesignPast> =>
      answered(
        registry
          .run(environmentId as EnvironmentId, request(WS_METHODS.designsPast, { path, id }))
          .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs)),
        "The Mate didn't answer.",
      ),
    bringBack: async (
      { environmentId, path }: MateDesignKey,
      input: Omit<DesignBringBackInput, "path">,
    ): Promise<void> => {
      await answered(
        registry
          .run(
            environmentId as EnvironmentId,
            request(WS_METHODS.designsBringBack, { path, ...input }),
          )
          .pipe(Effect.timeout(BRING_BACK_BOUND_MS)),
        "The Mate's answer was lost: the design shows whether it was brought back.",
      );
    },
  };
}
