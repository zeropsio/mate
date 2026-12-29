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
}): Effect.Effect<void> =>
  Stream.merge(
    Stream.fromEffect(input.connection.admissionLost((next) => next.entry === "operates")),
    input.actingChanges.pipe(
      Stream.mapEffect(() => input.acting),
      Stream.filter((actingNow) => actingNow === "reads-along"),
      Stream.map(() => undefined),
    ),
  ).pipe(Stream.runForEach(() => input.terminals.closeOpenedBy(input.openedBy)));
