/**
 * Authenticated Zerops `GET`s and the failures a read can have.
 *
 * Both doors — the one that proves a person and the loop that re-checks them —
 * talk to the same REST API with the same two kinds of credential (the
 * caller's presented token, the Mate's own key) and need the same three
 * verdicts out of a status code: not a credential, not allowed, not reachable.
 * Keeping that in one module is what lets each check read as its rule rather
 * than as error plumbing.
 *
 * A token is a parameter and a request header. It is never stored, logged,
 * annotated onto a span, or carried in a failure payload.
 *
 * @module zeropsApiRead
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientResponse } from "effect/http";

/** The platform could not be reached, or answered something unusable. */
export class ZeropsApiUnavailableError extends Schema.TaggedError<ZeropsApiUnavailableError>()(
  "ZeropsApiUnavailableError",
  {
    reason: Schema.String,
  },
) {}

export const unavailable = (reason: string): ZeropsApiUnavailableError =>
  new ZeropsApiUnavailableError({ reason });

/**
 * One authenticated GET against the Zerops REST API. Transport failures and
 * malformed bodies collapse into {@link ZeropsApiUnavailableError}; the status
 * code is handed to the caller so each endpoint can read it its own way.
 */
export const zeropsGet = Effect.fn("Zerops.apiGet")(function* (input: {
  readonly url: string;
  readonly token: string;
}) {
  const httpClient = yield* HttpClient.HttpClient;
  return yield* httpClient
    .get(input.url, {
      headers: {
        authorization: `Bearer ${input.token}`,
        accept: "application/json",
      },
    })
    .pipe(
      Effect.catchCause(() => Effect.fail(unavailable("The Zerops API could not be reached."))),
    );
});

export const readJson = (response: HttpClientResponse.HttpClientResponse) =>
  response.json.pipe(
    Effect.catchCause(() => Effect.fail(unavailable("The Zerops API returned a malformed body."))),
  );
