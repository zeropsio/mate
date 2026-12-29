import type { HqOperation } from "../../zerops/hq/client.ts";
import { hqOperationOf, type HqOperationStanding } from "./hqOperation.ts";

export interface MateProjectChange {
  readonly kind: "mate_stop" | "mate_start" | "mate_rename";
  readonly standing: HqOperationStanding;
  readonly open: boolean;
}

/**
 * The kinds HQ ends when their maker deletes the Mate while they wait (`Yields` in mate-hq's
 * `internal/operation/kinds.go`). A hand-over yields too, but any Owner or Admin may continue it,
 * so its Continue does not identify the maker.
 */
const ENDED_BY_DELETION: ReadonlySet<string> = new Set([
  "project_move",
  "mate_rename",
  "mate_restart",
  "mate_stop",
  "mate_start",
  "service_restarts",
]);

/** Whether HQ refuses to delete the Mate because of the operation it shows on the Mate's project. */
export function holdsMateDeletion(operation: HqOperation | undefined): boolean {
  if (operation === undefined) return false;
  const standing = hqOperationOf(operation, operation.kind);
  if (standing.kind === "going") return true;
  return standing.kind === "waiting" && !(standing.yours && ENDED_BY_DELETION.has(operation.kind));
}

/** The change HQ shows on the Mate's project, including waits and failures after admission. */
export function mateProjectChangeOf(
  operation: HqOperation | undefined,
): MateProjectChange | undefined {
  if (
    operation?.kind !== "mate_stop" &&
    operation?.kind !== "mate_start" &&
    operation?.kind !== "mate_rename"
  )
    return undefined;
  const standing = hqOperationOf(operation, operation.kind);
  return {
    kind: operation.kind,
    standing,
    open: standing.kind === "going" || standing.kind === "waiting",
  };
}
