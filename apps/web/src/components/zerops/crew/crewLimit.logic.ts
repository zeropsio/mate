/**
 * Crewmates a login holds, the one place its answers come from: which logins work can go on with
 * now, how held work goes on (its login's usage-limit row's presses), and
 * which crewmate a proposal or a run's Start would send into a plan already used up, in the words
 * said before the press. The limit is the account's, as its provider reports its windows
 * (`usageLimitedUntil`), the same fact the model picker reads.
 */
import type { CrewAskCrewmate } from "@t3tools/shared/agentCards";
import type { HourClock } from "@t3tools/shared/dateWords";
import {
  CREW_LIMIT_PRESS,
  crewLimitAgent,
  crewLimitWords,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  CrewAttention,
  CrewCommand,
  Crewmate,
  CrewRun,
  ServerProvider,
} from "@t3tools/contracts";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { usageLimitedUntil } from "@t3tools/shared/usageLimits";

import type { CrewAskRunsOn } from "../../ask/crewAsk.logic";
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
  const open = new Set<string>(
    providers
      .filter(
        (provider) =>
          runnable(provider.instanceId) && crewLoginLimitedUntil(provider, nowMs) === null,
      )
      .map((provider) => provider.instanceId),
  );
  return crewLoginOptions(providers, false).filter((login) => open.has(login.id));
}

type Seat = Pick<Crewmate, "handle" | "displayName" | "kind" | "login">;

/**
 * How the work a usage-limit row holds can go on, from the logins open now. The row is its
 * login's, and holds every crewmate on it (`limit.handles`; an older server's row, its `handle`
 * alone). Each crewmate moves to the first other login it may run on, another account of its own
 * agent before another agent (`moves`: a lead's must host the crew tools, and a login this crew
 * holds too is no way on); its own login goes on once its
 * plan has room again (`again`, where its plan refused a turn), or past the run's usage stop
 * (`pastStop`, where it reached that stop). Never the same agent while its plan is used up. `null`
 * for a row that is no usage limit.
 */
export function crewLimitWays(
  row: Pick<CrewAttention, "kind" | "handle" | "limit">,
  crew: {
    readonly crewmates: ReadonlyArray<Seat>;
    readonly attention: ReadonlyArray<CrewAttention>;
  },
  open: ReadonlyArray<CrewOpenLogin>,
): {
  readonly login: string;
  readonly mates: ReadonlyArray<Seat>;
  readonly moves: ReadonlyArray<{ readonly mate: Seat; readonly to: CrewOpenLogin }>;
  readonly again: boolean;
  readonly pastStop: boolean;
} | null {
  const limit = row.limit;
  if (row.kind !== "usage-limit" || limit === undefined) return null;
  const handles = limit.handles ?? (row.handle === null ? [] : [row.handle]);
  const mates = crew.crewmates.filter((mate) => handles.includes(mate.handle));
  if (mates.length === 0) return null;
  const held = new Set(
    crew.attention.flatMap((each) =>
      each.kind === "usage-limit" && each.limit !== undefined ? [each.limit.login] : [],
    ),
  );
  return {
    login: limit.login,
    mates,
    moves: mates.flatMap((mate) => {
      const others = open.filter(
        (login) =>
          login.id !== limit.login && !held.has(login.id) && (mate.kind !== "lead" || login.tools),
      );
      const to = others.find((login) => login.agent === mate.login.agent) ?? others[0];
      return to === undefined ? [] : [{ mate, to }];
    }),
    again: limit.stop === undefined && open.some((login) => login.id === limit.login),
    pastStop: limit.stop !== undefined,
  };
}

/**
 * A usage-limit row's presses, in order: past the run's usage stop on its own agent, whose plan
 * still has room (Keep going); its crewmates moved to other agents, all in one press; its own agent
 * again where its plan has room again.
 */
export function crewLimitPresses(
  row: Pick<CrewAttention, "kind" | "handle" | "limit">,
  crew: {
    readonly crewmates: ReadonlyArray<Seat>;
    readonly attention: ReadonlyArray<CrewAttention>;
    readonly run: Pick<CrewRun, "id"> | null;
  },
  open: ReadonlyArray<CrewOpenLogin>,
): ReadonlyArray<{
  readonly label: string;
  readonly line: string;
  readonly command: CrewCommand;
}> {
  const ways = crewLimitWays(row, crew, open);
  if (ways === null) return [];
  const { login, mates, moves } = ways;
  const [first, ...alongside] = moves;
  const agent = crewLimitAgent({ login }, mates[0]?.login);
  const targets = new Set(moves.map((move) => move.to.id));
  return [
    ...(ways.pastStop && crew.run !== null
      ? [
          {
            label: CREW_LIMIT_PRESS.keepGoing,
            line: CREW_LIMIT_PRESS.keepGoingLine(agent),
            command: { _tag: "passStop", runId: crew.run.id, login },
          } as const,
        ]
      : []),
    ...(first === undefined
      ? []
      : [
          {
            label:
              targets.size === 1 ? CREW_LIMIT_PRESS.on(first.to.label) : CREW_LIMIT_PRESS.onOthers,
            line: CREW_LIMIT_PRESS.onLine(
              moves.map((move) => ({ name: move.mate.displayName, agent: move.to.label })),
            ),
            command: {
              _tag: "continueOn",
              handle: first.mate.handle,
              login: first.to.id,
              ...(alongside.length === 0
                ? {}
                : {
                    alongside: alongside.map((move) => ({
                      handle: move.mate.handle,
                      login: move.to.id,
                    })),
                  }),
            },
          } as const,
        ]),
    ...(ways.again && mates[0] !== undefined
      ? [
          {
            label: CREW_LIMIT_PRESS.again,
            line: CREW_LIMIT_PRESS.againLine(
              mates.map((mate) => mate.displayName),
              agent,
            ),
            command: {
              _tag: "continueOn",
              handle: mates[0].handle,
              login,
              ...(mates.length === 1
                ? {}
                : { alongside: mates.slice(1).map((mate) => ({ handle: mate.handle, login })) }),
            },
          } as const,
        ]
      : []),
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
