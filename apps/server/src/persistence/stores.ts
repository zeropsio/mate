/**
 * The stores of the Mate's database: with the engine's (engine/stores.ts) and the crew's and the
 * work's (zerops/zeropsFeedsLayer.ts), all that is given its SQL client.
 */
import * as Layer from "effect/Layer";

import * as AuthSessions from "./AuthSessions.ts";
import {
  ProjectionProjectReadsLive,
  ProjectionProjectRepositoryLive,
} from "./Layers/ProjectionProjects.ts";
import * as ProviderSessionRuntime from "./ProviderSessionRuntime.ts";
import * as StandUps from "./StandUps.ts";
import * as Transaction from "./Transaction.ts";
import * as ZeropsThreadLifecycle from "./ZeropsThreadLifecycle.ts";

export const layer = Layer.mergeAll(
  AuthSessions.layer,
  ProjectionProjectReadsLive,
  ProjectionProjectRepositoryLive,
  ProviderSessionRuntime.layer,
  StandUps.layer,
  Transaction.layer,
  ZeropsThreadLifecycle.layer,
);
