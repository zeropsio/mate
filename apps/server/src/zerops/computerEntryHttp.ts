import * as ByteSize from "effect/ByteSize";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import {
  HttpIncomingMessage,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";

import { readAsking } from "./computer/entry.ts";
import { ZeropsComputerEntry } from "./ZeropsComputerEntry.ts";

const BODY_MAX_BYTES = 4 * 1024;
const BODY_WAIT = Duration.seconds(3);
/** How many are read and answered at once; a computer asks every few seconds. */
const ASKING_MAX = 64;

const empty = (status: number) => HttpServerResponse.empty({ status });

/**
 * `POST /computer/ask` (`/mate/computer/ask` behind the container's nginx): a computer that is not in
 * the project's network yet asks to be let in, by the word from the line its person pasted. Public, and
 * it lets nobody in: it only puts the ask before the person, and answers with the way in once Zerops
 * lists the key, which is of no use without the key's other half.
 */
export const makeComputerEntryAnswer = () => {
  let answering = 0;
  return Effect.gen(function* () {
    const entry = yield* Effect.serviceOption(ZeropsComputerEntry);
    if (Option.isNone(entry)) return empty(404);
    if (answering >= ASKING_MAX) return empty(429);
    answering += 1;
    return yield* Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const body = yield* request.json.pipe(
        Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.bytes(BODY_MAX_BYTES)),
        Effect.timeout(BODY_WAIT),
        Effect.option,
      );
      const asking = Option.isNone(body) ? undefined : readAsking(body.value);
      if (asking === undefined) return empty(400);
      return HttpServerResponse.jsonUnsafe(yield* entry.value.answer(asking), {
        headers: { "cache-control": "no-store" },
      });
    }).pipe(Effect.ensuring(Effect.sync(() => (answering -= 1))));
  });
};

export const computerEntryRouteLayer = Layer.unwrap(
  Effect.sync(() => HttpRouter.add("POST", "/computer/ask", makeComputerEntryAnswer())),
);
