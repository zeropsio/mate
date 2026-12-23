/**
 * zcp's steps that need the Mate's key (`zcp mate configure`), run once in a server run, at its
 * first key (`ZeropsMateKey.onFirstKey`). A Mate's container installs the whole Mate at its start
 * and is then only configured: a pooled Mate starts without its key and gets it when its owner
 * claims it, with no restart, so zcp's start-up ran those steps without it. A key HQ handed the
 * server starts nothing here: zcp reads the env store, which does not carry it yet.
 *
 * @module ZeropsMateConfigure
 */
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as BackgroundPolicy from "../background/BackgroundPolicy.ts";
import { ServerConfig } from "../config.ts";
import { ZeropsCli } from "./ZeropsCli.ts";
import { onFirstKey, ZeropsMateKey } from "./ZeropsMateKey.ts";

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    if ((yield* ServerConfig).zerops === undefined) return;
    const key = yield* ZeropsMateKey;
    const cli = yield* ZeropsCli;
    const background = yield* BackgroundPolicy.BackgroundPolicy;
    // zcp starts a process: it waits for the server to accept commands.
    yield* Effect.forkScoped(
      background.startupSettled.pipe(
        Effect.andThen(
          onFirstKey(
            key,
            cli.mateConfigure.pipe(
              Effect.timed,
              Effect.flatMap(([took]) =>
                Effect.logInfo("zerops mate: zcp configured it with its key", {
                  ms: Duration.toMillis(took),
                }),
              ),
              Effect.catch((error) =>
                Effect.logWarning("zerops mate: zcp could not configure it with its key", {
                  reason: error.message,
                }),
              ),
            ),
          ),
        ),
      ),
    );
  }),
);
