import type { EnvironmentId } from "@t3tools/contracts";
import type { HqMateAdmission } from "@t3tools/shared/hqStream";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { AsyncResult, Atom } from "effect/reactivity";

import { EnvironmentRegistry } from "../connection/registry.ts";
import type { PreparedConnection } from "../connection/model.ts";
import { EnvironmentSupervisor } from "../connection/supervisor.ts";
import { followStreamInEnvironment } from "./runtime.ts";

/** Connection preparation is transport state, separate from published source facts. */
export function createPreparedConnectionAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const preparedConnectionAtom = Atom.family((environmentId: EnvironmentId) =>
    runtime.atom(
      followStreamInEnvironment(
        environmentId,
        Stream.unwrap(
          Effect.map(EnvironmentSupervisor, (supervisor) =>
            SubscriptionRef.changes(supervisor.prepared),
          ),
        ),
      ),
      { initialValue: Option.none<PreparedConnection>() },
    ),
  );
  const preparedConnectionValueAtom = Atom.family((environmentId: EnvironmentId) =>
    Atom.make((get) =>
      Option.getOrElse(AsyncResult.value(get(preparedConnectionAtom(environmentId))), () =>
        Option.none<PreparedConnection>(),
      ),
    ),
  );
  const mateEntryAtom = Atom.family((environmentId: EnvironmentId) =>
    runtime.atom(
      followStreamInEnvironment(
        environmentId,
        Stream.unwrap(
          Effect.map(EnvironmentSupervisor, (supervisor) =>
            SubscriptionRef.changes(supervisor.session).pipe(
              Stream.switchMap(
                (session) => Option.getOrUndefined(session)?.mateEntry ?? Stream.succeed(undefined),
              ),
            ),
          ),
        ),
      ),
      { initialValue: undefined as HqMateAdmission | undefined },
    ),
  );
  return { preparedConnectionAtom, preparedConnectionValueAtom, mateEntryAtom };
}
