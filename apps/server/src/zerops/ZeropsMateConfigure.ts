/**
 * zcp's steps that need the Mate's key (`zcp mate configure`), run once in a server run, at its
 * first key (`ZeropsMateKey.onFirstKey`). A Mate's container installs the whole Mate at its start
 * and is then only configured: a pooled Mate starts without its key and gets it when its owner
 * claims it, with no restart, so zcp's start-up ran those steps without it.
 *
 * @module ZeropsMateConfigure
 */
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ServerConfig } from "../config.ts";
import { ZeropsCli } from "./ZeropsCli.ts";
import { onFirstKey, ZeropsMateKey } from "./ZeropsMateKey.ts";

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    if ((yield* ServerConfig).zerops === undefined) return;
    const key = yield* ZeropsMateKey;
    const cli = yield* ZeropsCli;
    yield* Effect.forkScoped(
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
    );
  }),
);
