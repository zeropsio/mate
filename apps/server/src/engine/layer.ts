/**
 * The `MateEngine` layer: its store and migrations on the server's SQLite, its actors, outbox,
 * live plane and pump.
 *
 * @module engine/layer
 */
import * as Effect from "effect/Effect";

import { conversationDomain } from "./conversationDomain.ts";
import { liveEngineLayer } from "./live.ts";
import { OwnerDomains } from "./owners.ts";
import { prefold } from "./store/prefold.ts";

export const engineLayer = liveEngineLayer();

/** The agent's `queue_after_this`, served to every person's thread (`requeueVerb.ts`). */
export { installRequeueVerb } from "./requeueVerb.ts";

/** The engine's migration chain on the shared file: the update snapshot names it by its tuple. */
export { ENGINE_MIGRATIONS_TABLE, KNOWN_ENGINE_MIGRATION_ID } from "./store/migrations.ts";

/**
 * `mate prefold`'s fold (`store/prefold.ts`) on the SQLite it is given: every owner kind
 * `OwnerDomains` names, then the conversation, which takes every id no other claims.
 */
export const prefoldEngine = Effect.gen(function* () {
  const registered = yield* OwnerDomains;
  return yield* prefold([...registered, conversationDomain]);
});
