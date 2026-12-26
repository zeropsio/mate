/**
 * crewDeployState — whether a self-deploy onto a crew host may still run, read
 * from the project's processes on the platform (`ZeropsRestartRead`). A deploy
 * call may return, or a restart cut it off, while its deploy runs; the host's
 * copies stay frozen until the platform says that the deploy ended.
 *
 * The platform's process list reaches crew through its own port,
 * {@link CrewPlatformProcesses}, which the wiring provides (`zeropsFeedsLayer`): a read, and
 * the moments worth one (a process Zerops pushed, a socket that (re)connected).
 *
 * @module crewDeployState
 */
import {
  processEnded,
  processRunning,
  processStatusOf,
} from "@t3tools/client-runtime/zerops/platformStatus";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";
import type * as Stream from "effect/Stream";

/** The project's processes as the platform lists them; `undefined` when it cannot say. */
export class CrewPlatformProcesses extends Context.Service<
  CrewPlatformProcesses,
  {
    readonly read: Effect.Effect<ReadonlyArray<unknown> | undefined>;
    /** Each process of the project Zerops pushes, and each (re)connect, from when this runs. */
    readonly moved: Effect.Effect<Stream.Stream<void>, never, Scope.Scope>;
  }
>()("t3/zerops/crew/crewDeployState/CrewPlatformProcesses") {}

/** `running`: a process on the service has not ended; `unknown`: the platform could not say. */
export type DeployState = "running" | "settled" | "unknown";

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

/** Whether one of `processes` touches the service (by id, else by name) and has not ended. */
export const deployStateOf = (
  processes: ReadonlyArray<unknown>,
  service: { readonly host: string; readonly serviceId: string | undefined },
): DeployState => {
  const touches = (process: Record<string, unknown>) => {
    const named = (value: unknown) => {
      const entry = record(value);
      return (
        (service.serviceId !== undefined && entry?.["id"] === service.serviceId) ||
        entry?.["name"] === service.host
      );
    };
    const services = process["serviceStacks"];
    return (
      (service.serviceId !== undefined && process["serviceStackId"] === service.serviceId) ||
      process["serviceStackName"] === service.host ||
      (Array.isArray(services) && services.some(named))
    );
  };
  let unread = false;
  for (const value of processes) {
    const process = record(value);
    if (process === undefined || !touches(process)) continue;
    const word = process["status"];
    const status = typeof word === "string" ? processStatusOf(word) : undefined;
    if (status !== undefined && processRunning(status)) return "running";
    // A word this build does not know is neither running nor ended: the platform could not say.
    if (status === undefined || !processEnded(status)) unread = true;
  }
  return unread ? "unknown" : "settled";
};
