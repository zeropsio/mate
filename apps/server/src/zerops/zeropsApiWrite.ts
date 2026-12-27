/**
 * Authenticated JSON `POST`s (writes, mints and searches) and `DELETE`s against the Zerops REST
 * API, sharing {@link ./zeropsApiRead.ts}'s bound and failure vocabulary. Neither is ever sent
 * twice: a POST that starts a process would start a second one, and a lost answer is read back
 * from the object's state by the caller's next step.
 *
 * A token is a parameter and a request header. It is never stored, logged,
 * annotated onto a span, or carried in a failure payload.
 *
 * @module zeropsApiWrite
 */
import * as Effect from "effect/Effect";
import { HttpClient, HttpClientRequest } from "effect/http";

import { answered, unavailable, type ZeropsCall } from "./zeropsApiRead.ts";

/**
 * One authenticated POST with a JSON body against the Zerops REST API.
 * Transport failures, a body that cannot be JSON-encoded, and an answer not
 * given within the bound all collapse into {@link ZeropsApiUnavailableError} —
 * the status code is handed to the caller so each endpoint can read it its own way.
 */
export const zeropsPost = Effect.fn("Zerops.apiPost")(function* (
  input: ZeropsCall & {
    readonly url: string;
    readonly token: string;
    readonly body: unknown;
    /** False for a mint or a search, whose lost answer changed nothing. */
    readonly writes: boolean;
  },
) {
  const httpClient = yield* HttpClient.HttpClient;
  const request = yield* HttpClientRequest.post(input.url, {
    headers: {
      authorization: `Bearer ${input.token}`,
      accept: "application/json",
    },
  }).pipe(
    HttpClientRequest.bodyJson(input.body),
    Effect.catchCause(() =>
      Effect.fail(unavailable(`The body of ${input.op} could not be encoded.`)),
    ),
  );
  return yield* answered(input, httpClient.execute(request));
});

/**
 * One authenticated DELETE against the Zerops REST API, bounded and named the
 * same as {@link zeropsPost}.
 */
export const zeropsDelete = Effect.fn("Zerops.apiDelete")(function* (
  input: ZeropsCall & {
    readonly url: string;
    readonly token: string;
    /** For the few that name in a body what they delete. */
    readonly body?: unknown;
  },
) {
  const httpClient = yield* HttpClient.HttpClient;
  const request = HttpClientRequest.delete(input.url, {
    headers: {
      authorization: `Bearer ${input.token}`,
      accept: "application/json",
    },
  });
  return yield* answered(
    { ...input, writes: true },
    httpClient.execute(
      input.body === undefined ? request : HttpClientRequest.bodyJsonUnsafe(request, input.body),
    ),
  );
});
