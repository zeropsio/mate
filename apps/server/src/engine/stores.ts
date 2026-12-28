/**
 * The engine's stores: all of the engine that is given the database. A new store joins `onMigrated`.
 *
 * @module engine/stores
 */
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Transaction from "../persistence/Transaction.ts";
import { markLoaderReady, whileWatchdogExtends } from "../update/UpdateCandidate.ts";
import * as EffectOutbox from "./outbox/EffectOutbox.ts";
import * as ConversationRows from "./store/ConversationRows.ts";
import * as EngineStore from "./store/EngineStore.ts";
import * as Events from "./store/Events.ts";
import * as ItemContents from "./store/ItemContents.ts";
import * as Items from "./store/Items.ts";
import * as Requests from "./store/Requests.ts";
import * as Runs from "./store/Runs.ts";
import * as SentRuns from "./store/SentRuns.ts";
import * as V1History from "./store/V1History.ts";
import * as Wakes from "./store/Wakes.ts";
import * as WindowItems from "./store/WindowItems.ts";
import { runEngineMigrations } from "./store/migrations.ts";

export { bindProjection, ownerProjections } from "./owners.ts";

/** Over a file whose engine tables stand. */
export const onMigrated = Layer.mergeAll(EngineStore.layer, EffectOutbox.layer).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      ConversationRows.layer,
      Events.layer,
      ItemContents.layer,
      Items.layer,
      Requests.layer,
      Runs.layer,
      SentRuns.layer,
      V1History.layer,
      Wakes.layer,
      WindowItems.layer,
      Transaction.layer,
    ),
  ),
);

/** The engine cannot run on tables it could not migrate: the server stops there. */
export const layer = onMigrated.pipe(
  Layer.provideMerge(
    Layer.orDie(
      Layer.effectDiscard(
        whileWatchdogExtends(runEngineMigrations()).pipe(
          Effect.andThen(markLoaderReady("engine-migrations")),
        ),
      ),
    ),
  ),
);
