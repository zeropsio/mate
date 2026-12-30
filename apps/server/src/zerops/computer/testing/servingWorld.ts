/**
 * The engine world with the turns' record and the serving file written for real: `sent` and
 * `changed` each take one write of the record, so a test waits for the write and not for time.
 */
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ProviderInstanceId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Queue from "effect/Queue";
import { providerThreadOf } from "../../../engine/pump/TurnPump.ts";
import { makeEngineWorld, mate } from "../../../engine/testing/pump/engineWorld.ts";
import { retainServingAsker, servingFileOf, writeServing } from "../../../mateServing.ts";
import { makeTurnsAsked } from "../turnsAsked.ts";

export const servingWorld = (beforeRewrite = Effect.void) =>
  Effect.gen(function* () {
    const sent = yield* Queue.unbounded<void>();
    const changed = yield* Queue.unbounded<void>();
    const world = yield* makeEngineWorld({
      driver: "claudeAgent",
      turnsAsked: (dir) =>
        makeTurnsAsked(dir).pipe(
          Effect.provide(NodeServices.layer),
          Effect.map((writer) => ({
            ...writer,
            send: (...args) =>
              writer.send(...args).pipe(Effect.tap(() => Queue.offer(sent, undefined))),
            changed: (...args) =>
              writer.changed(...args).pipe(Effect.tap(() => Queue.offer(changed, undefined))),
          })),
        ),
      serving: (dir) => ({
        tell: ({ thread, ...served }) =>
          writeServing(dir, thread, served).pipe(Effect.provide(NodeServices.layer)),
        retain: (id, generation, asker, starting) =>
          Effect.gen(function* () {
            yield* beforeRewrite;
            yield* retainServingAsker(dir, providerThreadOf(id, generation), asker, starting);
          }).pipe(Effect.provide(NodeServices.layer)),
      }),
    });
    yield* world.boot;
    yield* (yield* world.engine).assignAgent(mate, {
      instanceId: ProviderInstanceId.make("claudeAgent"),
      driver: "claudeAgent",
      model: "test-model",
      profile: { kind: "mate" },
    });
    const fs = yield* FileSystem.FileSystem;
    const file = fs.readFileString(servingFileOf(world.dir, world.thread));
    return { world, file, sent: Queue.take(sent), changed: Queue.take(changed) };
  });
