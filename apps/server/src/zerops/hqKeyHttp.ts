import * as ByteSize from "effect/ByteSize";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  HttpIncomingMessage,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import { ZeropsMateKey } from "./ZeropsMateKey.ts";
import { ZeropsTicketDoor } from "./ZeropsTicketDoor.ts";

const BODY_MAX_BYTES = 4 * 1024;
const BODY_WAIT = Duration.seconds(3);
/** How many hand-overs are read and checked at once; HQ sends a Mate one. */
const HAND_OVERS_MAX = 64;

const HandOver = Schema.Struct({ key: Schema.NonEmptyString, proof: Schema.NonEmptyString });

const empty = (status: number) => HttpServerResponse.empty({ status });

/**
 * `POST /hq-key` (`/mate/hq-key` behind the container's nginx): the key HQ made for this new Mate,
 * handed over before the container's variables carry it (mate-hq `spec/mate-link.md`, Key
 * hand-over). Public, by HQ's signed proof: `401` where it does not hold, whatever the Mate holds,
 * so a stranger never learns that; then `409` where the Mate holds a key, else `204`, and the link
 * dials HQ at once. The key is never logged or written to disk.
 */
export const makeHqKeyAnswer = () => {
  let answering = 0;
  return Effect.gen(function* () {
    const door = yield* Effect.serviceOption(ZeropsTicketDoor);
    const mateKey = yield* Effect.serviceOption(ZeropsMateKey);
    if (Option.isNone(door) || Option.isNone(mateKey)) return empty(404);
    if (answering >= HAND_OVERS_MAX) return empty(429);
    answering += 1;
    return yield* Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const handOver = yield* request.json.pipe(
        Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.bytes(BODY_MAX_BYTES)),
        Effect.flatMap(Schema.decodeUnknownEffect(HandOver)),
        Effect.timeout(BODY_WAIT),
        Effect.option,
      );
      if (Option.isNone(handOver)) return empty(400);
      if (!(yield* door.value.proofHolds(handOver.value))) {
        yield* Effect.logInfo("zerops hq key: refused, the proof does not hold");
        return empty(401);
      }
      if (!(yield* mateKey.value.take(handOver.value.key))) {
        yield* Effect.logInfo("zerops hq key: refused, the Mate holds a key");
        return empty(409);
      }
      yield* Effect.logInfo("zerops hq key: taken from HQ");
      return empty(204);
    }).pipe(Effect.ensuring(Effect.sync(() => (answering -= 1))));
  });
};

export const hqKeyRouteLayer = Layer.unwrap(
  Effect.sync(() => HttpRouter.add("POST", "/hq-key", makeHqKeyAnswer())),
);
