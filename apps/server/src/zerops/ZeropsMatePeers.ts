/**
 * ZeropsMatePeers — the Mates this Mate may name with `@` beyond its person's own, as HQ answers
 * now (Karel 12-21 22:13): `GET {hqOrigin}/api/mate/peers` under the Mate's own key, since HQ
 * reads this Mate's people only by it. Asked once per web read (a conversation opened, its `@` menu opened), never on a timer; HQ silent (no
 * key, no answer in {@link PEERS_WAIT}, anything but a `200`, an answer of an HQ before the
 * setting) reads `silent`, and the menu offers the person's own Mates only.
 *
 * @module ZeropsMatePeers
 */
import {
  ZeropsMatePeer,
  ZeropsMatePeerUnreached,
  type ZeropsMatePeersResult,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";

import * as ServerConfig from "../config.ts";
import { ZeropsMateKey } from "./ZeropsMateKey.ts";

/** How long one ask waits on HQ: the `@` menu shows the person's own Mates meanwhile. */
const PEERS_WAIT = Duration.seconds(5);

const SILENT: ZeropsMatePeersResult = { read: "silent" };

/** HQ's `200` body; an entry this server cannot read is left out, never the whole answer. */
const PeersAnswer = Schema.Struct({
  mates: Schema.Array(Schema.Unknown),
  unreached: Schema.Array(Schema.Unknown),
});
const decodeAnswer = Schema.decodeUnknownOption(PeersAnswer);
const decodeMate = Schema.decodeUnknownOption(ZeropsMatePeer);
const decodeUnreached = Schema.decodeUnknownOption(ZeropsMatePeerUnreached);

/** HQ's answer as this server reads it: unreadable entries dropped, an unreadable body silent. */
export function readPeersAnswer(body: unknown): ZeropsMatePeersResult {
  return Option.match(decodeAnswer(body), {
    onNone: () => SILENT,
    onSome: (answer) => ({
      read: "answered",
      mates: answer.mates.flatMap((entry) => Option.toArray(decodeMate(entry))),
      unreached: answer.unreached.flatMap((entry) => Option.toArray(decodeUnreached(entry))),
    }),
  });
}

export class ZeropsMatePeers extends Context.Service<
  ZeropsMatePeers,
  { readonly peers: Effect.Effect<ZeropsMatePeersResult> }
>()("t3/zerops/ZeropsMatePeers") {}

export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const httpClient = yield* HttpClient.HttpClient;
  const peers = Effect.gen(function* () {
    const environment = config.zerops;
    if (environment === undefined) return SILENT;
    const key = yield* mateKey.read;
    if (key === undefined) return SILENT;
    return yield* httpClient
      .get(`${environment.hqOrigin}/api/mate/peers`, {
        headers: { authorization: `Project ${key}`, accept: "application/json" },
      })
      .pipe(
        Effect.flatMap((response) =>
          response.status !== 200
            ? Effect.logWarning("zerops mate peers: HQ refused", { status: response.status }).pipe(
                Effect.as(SILENT),
              )
            : Effect.map(response.json, readPeersAnswer),
        ),
        Effect.catch(() =>
          Effect.logWarning("zerops mate peers: HQ unreachable").pipe(Effect.as(SILENT)),
        ),
        Effect.timeoutOrElse({
          duration: PEERS_WAIT,
          orElse: () =>
            Effect.logWarning("zerops mate peers: HQ did not answer in time").pipe(
              Effect.as(SILENT),
            ),
        }),
        Effect.withSpan("ZeropsMatePeers.peers"),
      );
  });
  return ZeropsMatePeers.of({ peers });
});

export const layer = Layer.effect(ZeropsMatePeers, make);
