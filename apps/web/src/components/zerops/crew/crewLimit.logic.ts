/**
 * A crewmate held by its plan's usage limit, the one place its answers come from: which logins
 * work can go on with now, and how a held crewmate's work goes on (its usage-limit row's presses).
 * The limit is the account's, as its provider reports its windows (`usageLimitedUntil`), the same
 * fact the model picker reads.
 */
import { CREW_LIMIT_PRESS, crewLimitAgent } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewAttention, Crewmate, ServerProvider } from "@t3tools/contracts";
import { usageLimitedUntil } from "@t3tools/shared/usageLimits";

import { crewLoginOptions } from "./CrewEditors.logic";

/** A login work can go on with now: whether its agent hosts the crew tools a lead needs. */
export type CrewOpenLogin = ReturnType<typeof crewLoginOptions>[number];

/** When a login's plan lifts, while it is used up; `null` while it has room. */
export const crewLoginLimitedUntil = (
  provider: Pick<ServerProvider, "usageLimits">,
  nowMs: number,
): string | null => usageLimitedUntil(provider.usageLimits, nowMs);

/**
 * The logins work held by a usage limit can go on with now: the ones the reader may run, as the
 * model picker reads them (`runnable`), whose own plan has room, in the catalog's order.
 */
export function crewOpenLogins(
  providers: ReadonlyArray<ServerProvider>,
  runnable: (instanceId: ServerProvider["instanceId"]) => boolean,
  nowMs: number,
): ReadonlyArray<CrewOpenLogin> {
  return crewLoginOptions(
    providers.filter(
      (provider) =>
        runnable(provider.instanceId) && crewLoginLimitedUntil(provider, nowMs) === null,
    ),
    false,
  );
}

type Seat = Pick<Crewmate, "handle" | "displayName" | "kind" | "login">;

/**
 * How a crewmate's work held by its agent's usage limit can go on, from the logins open now: on
 * its own login once its plan has room again (`again`), and on the first other login it may run on
 * (`other`: a lead's must host the crew tools). Never the same agent while its plan is used up.
 * `null` for a row that is no crewmate's usage limit.
 */
export function crewLimitWays(
  row: Pick<CrewAttention, "kind" | "handle" | "limit">,
  crewmates: ReadonlyArray<Seat>,
  open: ReadonlyArray<CrewOpenLogin>,
): {
  readonly mate: Seat;
  readonly again: string | null;
  readonly other: CrewOpenLogin | null;
} | null {
  const limit = row.limit;
  const mate = crewmates.find((each) => each.handle === row.handle);
  if (row.kind !== "usage-limit" || limit === undefined || mate === undefined) return null;
  return {
    mate,
    again: open.some((login) => login.id === limit.login) ? limit.login : null,
    other:
      open.find((login) => login.id !== limit.login && (mate.kind !== "lead" || login.tools)) ??
      null,
  };
}

/** A usage-limit row's presses, in order: its own agent again where it has room, then another. */
export function crewLimitPresses(
  row: Pick<CrewAttention, "kind" | "handle" | "limit">,
  crewmates: ReadonlyArray<Seat>,
  open: ReadonlyArray<CrewOpenLogin>,
): ReadonlyArray<{
  readonly handle: string;
  readonly login: string;
  readonly label: string;
  readonly line: string;
}> {
  const ways = crewLimitWays(row, crewmates, open);
  if (ways === null) return [];
  const { mate, again, other } = ways;
  return [
    ...(again === null
      ? []
      : [
          {
            handle: mate.handle,
            login: again,
            label: CREW_LIMIT_PRESS.again,
            line: CREW_LIMIT_PRESS.againLine(
              mate.displayName,
              crewLimitAgent({ login: again }, mate.login),
            ),
          },
        ]),
    ...(other === null
      ? []
      : [
          {
            handle: mate.handle,
            login: other.id,
            label: CREW_LIMIT_PRESS.on(other.label),
            line: CREW_LIMIT_PRESS.onLine(mate.displayName, other.label),
          },
        ]),
  ];
}
