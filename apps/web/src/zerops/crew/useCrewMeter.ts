/**
 * What limits a crew's run, for every surface that says where it stops: whether its logins are on
 * a plan (`crewMetered`), and the plan whose usage limits it (`crewPlanOf`), both read off the
 * Mate's provider instances. A crew not read yet is `unknown`.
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
 * The plan the usage stop watches (`crewPlanWords`), by the crewmates' logins whose agent reports
 * its plan's usage: the run's figure is the fullest of those alone (the engine's `fullestUsage`),
 * so a crewmate on an agent that reports none does not unname it. Each login's agent is as the
 * catalog lists it, else as the login names it; with no login reporting yet, all of them. A run that
 * says whose window its figure is (`usageLogin`) names that login's plan alone.
 */
function crewPlanOf(
  logins: ReadonlyArray<Pick<CrewLogin, "id" | "agent">>,
  counted: string | undefined,
  providers:
    | ReadonlyArray<Pick<ServerProvider, "instanceId" | "driver" | "usageLimits">>
    | undefined,
): string {
  const of = logins.filter((login) => counted === undefined || login.id === counted);
  const read = of.map((login) => {
    const provider = providers?.find((each) => each.instanceId === login.id);
    return {
      driver:
        provider?.driver ??
        (login.agent === undefined ? undefined : driverKindForAgent(login.agent)),
      reports: (provider?.usageLimits?.windows.length ?? 0) > 0,
    };
  });
  const reporting = read.filter((login) => login.reports);
  return crewPlanWords((reporting.length > 0 ? reporting : read).map((login) => login.driver));
}

type MeteredCrew = Pick<CrewSnapshot, "crewmates" | "run">;

export interface CrewMeterRead {
  readonly meter: CrewMeter;
  /** The plan the usage stop watches: "your Claude plan", else "your AI subscription". */
  readonly plan: string;
}

export function useCrewMeter(
  environmentId: EnvironmentId,
  crew: MeteredCrew | null,
): CrewMeterRead {
  return useCrewMeterOf(environmentId)(crew);
}

/** What any of the Mate's crews' runs cost, by its snapshot. */
export function useCrewMeterOf(
  environmentId: EnvironmentId,
): (crew: MeteredCrew | null) => CrewMeterRead {
  const providers = useServerConfigs().get(environmentId)?.providers;
  return (crew) => crewMeterOf(crew, providers);
}

const crewMeterOf = (
  crew: MeteredCrew | null,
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
    plan: crewPlanOf(logins ?? [], crew?.run?.usageLogin, providers),
  };
};
