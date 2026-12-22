/**
 * How a Mate's restart by HQ stands: the one answer its row, card and menu render. HQ runs it as
 * `mate_restart` (`mate-hq spec/protocol.md` S13d) and shows it on the project in navigation, to
 * every device, while it runs and after a failure, until the next start on the project.
 *
 * Pure: no network (rule R1).
 *
 * @module data/projections/mateRestart
 */
import type { Instant } from "../../zerops/environments/exchange.ts";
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

const MATE_START = "mate_start";

/**
 * Whether a Mate is back while HQ still runs the restart or the start it asked for, given when HQ's
 * word on its link last turned live (`hqBackAt`): no line says it restarts any more. HQ ends the
 * operation seconds later, at its next look at Zerops; until then it holds only the verbs. The two
 * times are this device's and HQ's: a device's clock running behind says the word until then.
 */
export function mateBackBeforeHq(
  operation: HqOperation | undefined,
  backAt: () => Instant | null,
): boolean {
  if (operation?.kind !== MATE_RESTART && operation?.kind !== MATE_START) return false;
  if (hqOperationOf(operation, operation.kind).kind !== "going") return false;
  return (backAt()?.wall ?? 0) > Date.parse(operation.acceptedAt);
}
