import * as Layer from "effect/Layer";

import { ProjectionProjectReadsLive } from "../persistence/Layers/ProjectionProjects.ts";
import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";

export const sqliteWithProjectReads = (filename: string) =>
  ProjectionProjectReadsLive.pipe(Layer.provideMerge(NodeSqliteClient.layer({ filename })));
