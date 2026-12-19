/**
 * Authenticated Zerops `GET`s, the bound every Zerops call has, and the failures a call can have.
 *
 * Both doors — the one that proves a person and the loop that re-checks them —
 * talk to the same REST API with the same two kinds of credential (the
 * caller's presented token, the Mate's own key) and need the same three
 * verdicts out of a status code: not a credential, not allowed, not reachable.
 * Keeping that in one module is what lets each check read as its rule rather
 * than as error plumbing.
 *
 * Every call is bounded and names its op in its failure (the pattern "a call to Zerops"): Zerops
 * answers a clear request within 10 s (the slowest measured, a mint, took 5.1 s), and a caller
 * whose person waits passes less. A read is safe to send again, so one that is not answered, or
 * answered 5xx, is sent once more after a 1 s pause; a write (`zeropsApiWrite.ts`) never is.
 *
 * A token is a parameter and a request header. It is never stored, logged,
 * annotated onto a span, or carried in a failure payload.
 *
 * @module zeropsApiRead
 */
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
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

/** How long Zerops has to answer one call unless its caller passes less. */
export const ZEROPS_ANSWER_BOUND: Duration.Input = "10 seconds";
const READ_AGAIN_AFTER: Duration.Input = "1 second";

/**
 * What one call to Zerops is, worded as its failure names it: `the project read`,
 * `process <id> read`. A token never goes into it.
 */
export interface ZeropsCall {
  readonly op: string;
  /** At most {@link ZEROPS_ANSWER_BOUND}; a person's read passes less. */
  readonly bound?: Duration.Input;
}

const seconds = (bound: Duration.Input) => `${Duration.toSeconds(bound)} s`;

/**
 * One request sent once and bounded. A write's lost answer leaves its outcome unknown, so its
 * failure says so and leaves the next step to read the object's state rather than send it again.
 */
export const answered = <A, E, R>(
  call: ZeropsCall & { readonly writes: boolean },
  request: Effect.Effect<A, E, R>,
): Effect.Effect<A, ZeropsApiUnavailableError, R> => {
  const bound = call.bound ?? ZEROPS_ANSWER_BOUND;
  const unknown = call.writes
    ? " It may have been made: read its state before making it again."
    : "";
  return request.pipe(
    Effect.catchCause(() =>
      Effect.fail(unavailable(`Zerops could not be reached for ${call.op}.${unknown}`)),
    ),
    Effect.timeoutOrElse({
      duration: bound,
      orElse: () =>
        Effect.fail(
          unavailable(`Zerops did not answer ${call.op} within ${seconds(bound)}.${unknown}`),
        ),
    }),
  );
};

/**
 * One authenticated GET against the Zerops REST API. Transport failures and
 * malformed bodies collapse into {@link ZeropsApiUnavailableError}; the status
 * code is handed to the caller so each endpoint can read it its own way.
 */
export const zeropsGet = Effect.fn("Zerops.apiGet")(function* (
  input: ZeropsCall & {
    readonly url: string;
    readonly token: string;
  },
) {
  const httpClient = yield* HttpClient.HttpClient;
  const once = answered(
    { ...input, writes: false },
    httpClient.get(input.url, {
      headers: {
        authorization: `Bearer ${input.token}`,
        accept: "application/json",
      },
    }),
  );
  const first = yield* Effect.result(once);
  if (Result.isSuccess(first) && first.success.status < 500) return first.success;
  yield* Effect.sleep(READ_AGAIN_AFTER);
  return yield* once;
});

/** A response's JSON body, read within the call's bound. */
export const readJson = (response: HttpClientResponse.HttpClientResponse, call: ZeropsCall) => {
  const bound = call.bound ?? ZEROPS_ANSWER_BOUND;
  return response.json.pipe(
    Effect.catchCause(() =>
      Effect.fail(unavailable(`Zerops answered ${call.op} with a malformed body.`)),
    ),
    Effect.timeoutOrElse({
      duration: bound,
      orElse: () =>
        Effect.fail(
          unavailable(`Zerops did not finish answering ${call.op} within ${seconds(bound)}.`),
        ),
    }),
  );
};
