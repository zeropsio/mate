import type { AuthSessionId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { MateActing } from "../zerops/ZeropsHqLink.ts";
import type { ConnectionIdentity } from "../zerops/ZeropsConnections.ts";
import type { TerminalManager } from "./Manager.ts";

/**
 * The terminals a connection opened end, with what runs in them, once its person no longer operates
 * the Mate: HQ names another owner, or a later ticket only lets them watch. A key HQ refuses only
 * ends their view: the Mate is still theirs, and their programs go on. The rest is the socket's
 * end (`ws.ts`).
 */
export const terminalsEndWithOperator = (input: {
  readonly connection: Pick<ConnectionIdentity, "admissionLost">;
  readonly openedBy: AuthSessionId;
  readonly acting: Effect.Effect<MateActing>;
  /** Fires whenever `acting` may have moved (`mateActingChanges`). */
  readonly actingChanges: Stream.Stream<void>;
  readonly terminals: Pick<TerminalManager["Service"], "closeOpenedBy">;
}): Effect.Effect<void> => {
  const { admissionLost } = input.connection;
  const end = input.terminals.closeOpenedBy(input.openedBy);
  // Each time a ticket takes it: a person may be given the Mate and lose it again on one socket.
  const byTicket = admissionLost((next) => next.entry === "operates").pipe(
    Effect.andThen(end),
    Effect.andThen(admissionLost((next) => next.entry !== "operates")),
    Effect.forever,
  );
  const byOwner = input.actingChanges.pipe(
    Stream.mapEffect(() => input.acting),
    Stream.filter((actingNow) => actingNow === "reads-along"),
    Stream.runForEach(() => end),
  );
  return Effect.all([byTicket, byOwner], { concurrency: "unbounded", discard: true });
};
