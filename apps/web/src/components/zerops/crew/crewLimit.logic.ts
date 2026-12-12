/**
 * A crewmate held by its plan's usage limit, the one place its answers come from: which logins
 * work can go on with now, how a held crewmate's work goes on (its usage-limit row's presses), and
 * which crewmate a proposal or a run's Start would send into a plan already used up, in the words
 * said before the press. The limit is the account's, as its provider reports its windows
 * (`usageLimitedUntil`), the same fact the model picker reads.
 */
import type { HourClock } from "@t3tools/shared/dateWords";
import {
  CREW_LIMIT_PRESS,
  crewLimitAgent,
  crewLimitWords,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewAttention, Crewmate, ServerProvider } from "@t3tools/contracts";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { usageLimitedUntil } from "@t3tools/shared/usageLimits";

import type { CrewAskCrewmate, CrewAskRunsOn } from "../../ask/crewAsk.logic";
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

/**
 * The first crewmate whose login's plan is used up, as Start says it: "Lead can't start: Claude
 * Code's plan is used up until Dec 16, 3:00 AM." A run started now would only meet that limit;
 * `null` while every login has room.
 */
export function crewPlanUsedUp(
  crewmates: ReadonlyArray<Pick<Crewmate, "displayName" | "login">>,
  providers: ReadonlyArray<Pick<ServerProvider, "instanceId" | "usageLimits">>,
  nowMs: number,
  clock: HourClock,
): string | null {
  for (const crewmate of crewmates) {
    const provider = providers.find((each) => each.instanceId === crewmate.login.id);
    const until = provider === undefined ? null : crewLoginLimitedUntil(provider, nowMs);
    if (until !== null)
      return `${crewmate.displayName} can't start: ${crewLimitWords(
        { resetsAt: until },
        crewLimitAgent({ login: crewmate.login.id }, crewmate.login),
        clock,
      )}.`;
  }
  return null;
}

/**
 * Each agent a crew card named whose plan is used up, once, with the crewmates who wanted it and
 * the login they start on instead (`null`: none can, and nothing starts).
 */
export function crewAskLimited(
  rows: ReadonlyArray<{ readonly crewmate: CrewAskCrewmate; readonly runsOn: CrewAskRunsOn }>,
): ReadonlyArray<{
  readonly agent: NonNullable<CrewAskRunsOn["limited"]>;
  readonly crewmates: ReadonlyArray<string>;
  readonly instead: string | null;
}> {
  const byAgent = new Map<
    string,
    { agent: NonNullable<CrewAskRunsOn["limited"]>; crewmates: string[]; instead: string | null }
  >();
  for (const { crewmate, runsOn } of rows) {
    if (runsOn.limited === null) continue;
    const entry = byAgent.get(runsOn.limited.driver) ?? {
      agent: runsOn.limited,
      crewmates: [],
      instead: runsOn.login?.label ?? null,
    };
    entry.crewmates.push(crewmate.name);
    byAgent.set(runsOn.limited.driver, entry);
  }
  return [...byAgent.values()];
}

/**
 * "Claude Code's plan is used up until Dec 16 3:00 AM, so Lead starts on Codex.", or with nothing
 * to start on instead, the limit alone: Create crew waits until it lifts.
 */
export function crewAskLimitedWords(
  limited: ReturnType<typeof crewAskLimited>[number],
  until: (iso: string) => string,
): string {
  const used = `${limited.agent.name}'s plan is used up until ${until(limited.agent.until)}`;
  if (limited.instead === null) return `${used}.`;
  const start = oneOrMany(limited.crewmates.length, "starts", "start");
  return `${used}, so ${listWords(limited.crewmates)} ${start} on ${limited.instead}.`;
}
