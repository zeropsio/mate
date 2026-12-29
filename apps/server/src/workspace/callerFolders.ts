import type { MateReach } from "@t3tools/shared/mateReach";
import * as Effect from "effect/Effect";

import type { ReviewService } from "../review/ReviewService.ts";

/** Whether the caller of a read may name this folder or file; asked at each call. */
export type OpensFolder = (path: string) => Effect.Effect<boolean>;

/**
 * Which folders of the Mate a caller reads through its web: whoever operates the Mate any folder,
 * everybody else the project's (its workspace and its worktrees, `ReviewService.workspaceBound`,
 * where a link leads to deciding). A path that cannot be resolved is not the project's.
 */
export const callerFolders =
  (
    reach: Effect.Effect<MateReach>,
    review: Pick<ReviewService["Service"], "workspaceBound">,
  ): OpensFolder =>
  (path) =>
    Effect.flatMap(reach, ({ operate }) =>
      operate
        ? Effect.succeed(true)
        : Effect.orElseSucceed(review.workspaceBound(path), () => false),
    );
