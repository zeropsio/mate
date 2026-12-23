/**
 * Whether a request came from inside the container itself: zcp, or an agent's browser there.
 * nginx stamps the forwarding headers on everything it relays, and a browser page sends `origin`,
 * so only a direct loopback call without them counts.
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { HttpServerRequest } from "effect/http";

export function isLocalRequest(
  address: string | undefined,
  headers: Readonly<Record<string, string | undefined>>,
): boolean {
  return (
    (address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1") &&
    headers["x-forwarded-for"] === undefined &&
    headers["x-real-ip"] === undefined &&
    headers.origin === undefined
  );
}

export const localRequest = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  return isLocalRequest(Option.getOrUndefined(request.remoteAddress), request.headers);
});
