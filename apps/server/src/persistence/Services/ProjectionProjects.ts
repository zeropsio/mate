/**
 * ProjectionProjectRepository - Projection repository interface for projects.
 *
 * Owns persistence operations for project rows in the orchestration projection
 * read model.
 *
 * @module ProjectionProjectRepository
 */
import { IsoDateTime, ModelSelection, ProjectId, ProjectScript } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type { SqlError } from "effect/sql/SqlError";

import type { ProjectionRepositoryError } from "../Errors.ts";
import type { ProjectionState } from "./ProjectionState.ts";

export const ProjectionProject = Schema.Struct({
  projectId: ProjectId,
  title: Schema.String,
  workspaceRoot: Schema.String,
  defaultModelSelection: Schema.NullOr(ModelSelection),
  faviconPath: Schema.optional(Schema.NullOr(Schema.String)),
  scripts: Schema.Array(ProjectScript),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
  deletedAt: Schema.NullOr(IsoDateTime),
});
export type ProjectionProject = typeof ProjectionProject.Type;

export class ProjectionProjectReads extends Context.Service<
  ProjectionProjectReads,
  {
    readonly allByCreation: () => Effect.Effect<
      ReadonlyArray<ProjectionProject>,
      SqlError | Schema.SchemaError
    >;
    readonly projectorPositions: () => Effect.Effect<
      ReadonlyArray<ProjectionState>,
      SqlError | Schema.SchemaError
    >;
    readonly activeByCreation: () => Effect.Effect<
      ReadonlyArray<ProjectionProject>,
      SqlError | Schema.SchemaError
    >;
    readonly activeById: (
      projectId: ProjectId,
    ) => Effect.Effect<Option.Option<ProjectionProject>, SqlError | Schema.SchemaError>;
    /** A V1 thread can still refer to a deleted project. */
    readonly workspaceRoot: (
      projectId: string,
    ) => Effect.Effect<ReadonlyArray<{ readonly root: string }>, SqlError>;
  }
>()("t3/persistence/Services/ProjectionProjects/ProjectionProjectReads") {}

/**
 * ProjectionProjectRepositoryShape - Service API for projected project records.
 */
export interface ProjectionProjectRepositoryShape {
  /**
   * Insert or replace a projected project row.
   *
   * Upserts by `projectId` and persists scripts through JSON encoding.
   */
  readonly upsert: (row: ProjectionProject) => Effect.Effect<void, ProjectionRepositoryError>;
}

/**
 * ProjectionProjectRepository - Service tag for project projection persistence.
 */
export class ProjectionProjectRepository extends Context.Service<
  ProjectionProjectRepository,
  ProjectionProjectRepositoryShape
>()("t3/persistence/Services/ProjectionProjects/ProjectionProjectRepository") {}
