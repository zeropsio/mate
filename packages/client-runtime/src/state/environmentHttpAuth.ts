import * as Effect from "effect/Effect";
import { FetchHttpClient } from "effect/http";

import type { PreparedHttpAuthorization } from "../connection/model.ts";

interface EnvironmentHttpAuthHeaders {
  readonly authorization?: string;
}

/**
 * Primary environments use a same-origin cookie. Remote connections carry a bearer and omit
 * ambient cookies from their cross-origin requests.
 */
export const withEnvironmentCredentials = <A, E, R>(
  authorization: PreparedHttpAuthorization | null,
  request: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> =>
  request.pipe(
    Effect.provideService(FetchHttpClient.RequestInit, {
      credentials: authorization === null ? "same-origin" : "omit",
    }),
  );

export const buildEnvironmentAuthHeaders = (
  authorization: PreparedHttpAuthorization | null,
): EnvironmentHttpAuthHeaders =>
  authorization === null ? {} : { authorization: `Bearer ${authorization.token}` };
