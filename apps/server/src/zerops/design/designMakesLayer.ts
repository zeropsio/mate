/**
 * The Mate's makes on a key as one service (`DesignMakes`): the designs' RPCs, HQ's `made`
 * delivery and every thread's `make_media` read the same list. Outside a Zerops container there is
 * no HQ to ask: every make says so and the list stays empty.
 */
import { DesignError } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { MateEngine } from "../../engine/MateEngine.ts";
import { ServerConfig } from "../../config.ts";
import { ThreadToolPolicyRegistry } from "../../spi/threadToolPolicy.ts";
import { ZeropsMateKey } from "../ZeropsMateKey.ts";
import { ZeropsMateState } from "../ZeropsMateState.ts";
import { Designs } from "./Designs.ts";
import { type DesignMakesShape, makeDesignMakes } from "./designMakes.ts";
import { makeMadeHq } from "./madeHq.ts";
import { makeMediaTool } from "./makeMediaVerb.ts";

export class DesignMakes extends Context.Service<DesignMakes, DesignMakesShape>()(
  "t3/zerops/design/DesignMakes",
) {}

const AWAY = new DesignError({
  failure: "not_now",
  message: "Pictures and videos are made on a Mate in Zerops.",
});

const away: DesignMakesShape = {
  offer: () => Effect.fail(AWAY),
  make: () => Effect.fail(AWAY),
  agentMake: () => Effect.fail(AWAY),
  making: () => Stream.make([]),
  read: () => Effect.void,
  placed: () => Effect.void,
  delivered: () => Effect.succeed(false),
  restore: Effect.succeed(true),
};

/** HQ's list is read again at start until it answers: a Mate up before HQ still finds its makes. */
const RESTORE_AGAIN = { schedule: Schedule.exponential("5 seconds"), times: 6 } as const;

export const layer = Layer.effect(
  DesignMakes,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    if (config.zerops === undefined) return DesignMakes.of(away);
    const random = yield* SecureRandom.SecureRandom;
    const newId = random.uuidV4().pipe(Effect.orDie);
    const mateState = yield* ZeropsMateState;
    const makes = yield* makeDesignMakes({
      hq: yield* makeMadeHq({ hqOrigin: config.zerops.hqOrigin, mateKey: yield* ZeropsMateKey }),
      designs: yield* Designs,
      mate: Effect.map(mateState.current, (state) => ({ name: state?.name ?? "Mate" })),
      newId,
    });
    yield* Effect.forkScoped(
      makes.restore.pipe(
        Effect.flatMap((done) => (done ? Effect.void : Effect.fail("silent" as const))),
        Effect.retry(RESTORE_AGAIN),
        Effect.ignore,
      ),
    );
    // Every person's thread may make one, beside `queue_after_this`.
    const engine = yield* MateEngine;
    const policies = yield* ThreadToolPolicyRegistry;
    yield* policies.verbs.install({
      toolsFor: (thread) => [makeMediaTool({ makes, engine, newId, threadId: thread.threadId })],
    });
    return DesignMakes.of(makes);
  }),
);
