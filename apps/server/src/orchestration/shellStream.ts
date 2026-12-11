import {
  OrchestrationGetSnapshotError,
  type OrchestrationShellStreamItem,
  type OrchestrationSubscribeShellInput,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { ProjectionSnapshotQueryShape } from "./Services/ProjectionSnapshotQuery.ts";

interface ShellStreamDeps {
  readonly projectionSnapshotQuery: ProjectionSnapshotQueryShape;
}

// The V1 shell takes no command and publishes no event, so a subscription is its snapshot
// (whatever cursor the client resumes from) and, when asked, the synchronized marker. The
// stream then stays open: the client treats a closed subscription as a lost connection.
export const makeShellStream =
  ({ projectionSnapshotQuery }: ShellStreamDeps) =>
  (
    input: OrchestrationSubscribeShellInput,
  ): Stream.Stream<OrchestrationShellStreamItem, OrchestrationGetSnapshotError> =>
    Stream.unwrap(
      projectionSnapshotQuery.getShellSnapshot().pipe(
        Effect.tapError((cause) =>
          Effect.logError("orchestration shell snapshot load failed", { cause }),
        ),
        Effect.mapError(
          (cause) =>
            new OrchestrationGetSnapshotError({
              message: "Failed to load orchestration shell snapshot",
              cause,
            }),
        ),
        Effect.map((snapshot) =>
          Stream.concat(
            Stream.fromIterable<OrchestrationShellStreamItem>([
              { kind: "snapshot", snapshot },
              ...(input.requestCompletionMarker === true
                ? [{ kind: "synchronized" as const }]
                : []),
            ]),
            Stream.never,
          ),
        ),
      ),
    );
