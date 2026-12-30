import type { VcsRepositoryDetectionError } from "@t3tools/contracts";
import type { MateReach } from "@t3tools/shared/mateReach";
import * as Effect from "effect/Effect";

import type { ReviewService } from "../review/ReviewService.ts";

/**
 * Whether the caller of a read may name this folder or file; asked at each call. A disk that did
 * not say where the path leads fails: the read is not made, and is not called outside the project.
 */
export type OpensFolder = (path: string) => Effect.Effect<boolean, VcsRepositoryDetectionError>;

/**
 * Which folders of the Mate a caller reads through its web: whoever operates the Mate any folder,
 * everybody else the project's (its workspace and its worktrees, `ReviewService.workspaceBound`,
 * where a link leads to deciding).
 */
export const callerFolders =
  (
    reach: Effect.Effect<MateReach>,
    review: Pick<ReviewService["Service"], "workspaceBound">,
  ): OpensFolder =>
  (path) =>
    Effect.flatMap(reach, ({ operate }) =>
      operate ? Effect.succeed(true) : review.workspaceBound(path),
    );
