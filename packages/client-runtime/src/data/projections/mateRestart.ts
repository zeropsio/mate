/**
 * How a Mate's restart by HQ stands: the one answer its row, card and menu render. HQ runs it as
 * `mate_restart` (`mate-hq spec/protocol.md` S13d) and shows it on the project in navigation, to
 * every device, while it runs and after a failure, until the next start on the project.
 *
 * Pure: no network (rule R1).
 *
 * @module data/projections/mateRestart
 */
import type { HqOperation } from "../../zerops/hq/client.ts";
import { hqOperationOf, type HqOperationStanding } from "./hqOperation.ts";

const MATE_RESTART = "mate_restart";

/** How the restart HQ shows on a project stands, for the person HQ read it for. */
export function mateRestartOf(project: {
  readonly hq?: { readonly operation?: HqOperation | undefined } | undefined;
}): HqOperationStanding {
  const restart = hqOperationOf(project.hq?.operation, MATE_RESTART);
  // HQ retains the last restart on the project. Its End press closes a waiting restart.
  return restart.kind === "failed" && restart.failure.code === "ended" ? { kind: "none" } : restart;
}
