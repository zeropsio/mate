/** Every store of the Mate's database: the one layer that is given its SQL client. */
import * as Layer from "effect/Layer";

import { ProjectionProjectReadsLive } from "./Layers/ProjectionProjects.ts";
import * as StandUps from "./StandUps.ts";
import * as Transaction from "./Transaction.ts";

export const layer = Layer.mergeAll(StandUps.layer, ProjectionProjectReadsLive, Transaction.layer);
