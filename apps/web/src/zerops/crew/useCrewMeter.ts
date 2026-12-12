/**
 * What a crew's run costs, for every surface that says or asks about its limits: whether money
 * means anything for its logins (`crewMetered`), and the plan whose usage limits it (`crewPlanOf`),
 * both read off the Mate's provider instances. A crew not read yet is `unknown`.
 */
import { crewMetered, type CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { crewPlanWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  driverKindForAgent,
  type CrewLogin,
  type CrewSnapshot,
  type EnvironmentId,
  type ServerProvider,
} from "@t3tools/contracts";

import { useServerConfigs } from "~/state/entities";

/**
 * The plan the usage stop watches (`crewPlanWords`), by each crewmate's login: its agent as the
 * catalog lists it, else as the login names it.
 */
export function crewPlanOf(
  logins: ReadonlyArray<Pick<CrewLogin, "id" | "agent">>,
  providers: ReadonlyArray<Pick<ServerProvider, "instanceId" | "driver">> | undefined,
): string {
  return crewPlanWords(
    logins.map(
      (login) =>
        providers?.find((provider) => provider.instanceId === login.id)?.driver ??
        (login.agent === undefined ? undefined : driverKindForAgent(login.agent)),
    ),
  );
}

export interface CrewMeterRead {
  readonly meter: CrewMeter;
  /** The plan the usage stop watches: "your Claude plan", else "your AI subscription". */
  readonly plan: string;
}

export function useCrewMeter(
  environmentId: EnvironmentId,
  crew: Pick<CrewSnapshot, "crewmates"> | null,
): CrewMeterRead {
  return useCrewMeterOf(environmentId)(crew);
}

/** What any of the Mate's crews' runs cost, by its snapshot. */
export function useCrewMeterOf(
  environmentId: EnvironmentId,
): (crew: Pick<CrewSnapshot, "crewmates"> | null) => CrewMeterRead {
  const providers = useServerConfigs().get(environmentId)?.providers;
  return (crew) => crewMeterOf(crew, providers);
}

const crewMeterOf = (
  crew: Pick<CrewSnapshot, "crewmates"> | null,
  providers: ReadonlyArray<ServerProvider> | undefined,
): CrewMeterRead => {
  const logins = crew === null ? null : crew.crewmates.map((crewmate) => crewmate.login);
  return {
    meter:
      logins === null
        ? "unknown"
        : crewMetered(
            logins.map((login) => login.id),
            providers,
          ),
    plan: crewPlanOf(logins ?? [], providers),
  };
};
