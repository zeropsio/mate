/**
 * Whether an agent's account is at its usage limit, until when, and how a person reads it: the
 * composer's model control and its menu, the picker's rail and the agents' settings rows read
 * these answers. The fact is the account's, as its
 * provider reports its windows (`usageLimitedUntil`); a conversation's pause, which lifts when its
 * work goes on with another agent, never stands in for it.
 *
 * @module agentUsageLimit
 */
import { agentIdForDriverKind, type ServerProvider } from "@t3tools/contracts";
import { usageLimitedUntil } from "@t3tools/shared/usageLimits";
import { useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatUpcomingTimestamp } from "~/timestampFormat";

/** The reader's clock for a limit: now, and a reset written as they read a coming moment. */
export interface AgentLimitClock {
  readonly now: number;
  readonly until: (iso: string) => string;
}

/** The reader's clock, one per time format: a usage limit's reset, in the reader's own time. */
export function useAgentLimitClock(): AgentLimitClock {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return useMemo(() => {
    const now = Date.now();
    return { now, until: (iso) => formatUpcomingTimestamp(iso, timestampFormat, now) };
  }, [timestampFormat]);
}

/** What an agent's provider reports of its account. */
type AgentUsage = Pick<ServerProvider, "usageLimits">;

/** An agent at its usage limit, as every place that offers it says it. */
export function agentLimitTitle(
  agent: AgentUsage & { readonly name: string },
  clock: AgentLimitClock,
): string | null {
  const until = usageLimitedUntil(agent.usageLimits, clock.now);
  return until === null ? null : `${agent.name} is at its usage limit until ${clock.until(until)}`;
}

/**
 * Each of a Mate's agents at its usage limit, by agent id, the line its settings row says it in:
 * as its provider reports its account, else as the Mate's pause names it (a refusal no window
 * shows).
 */
export function agentUsageLimitLines(
  providers: ReadonlyArray<AgentUsage & Pick<ServerProvider, "driver">>,
  pause: { readonly agent: string; readonly until: string } | undefined,
  clock: AgentLimitClock,
): Readonly<Record<string, string>> {
  const limits = new Map<string, string>();
  for (const provider of providers) {
    const agent = agentIdForDriverKind(provider.driver);
    const until = usageLimitedUntil(provider.usageLimits, clock.now);
    if (agent !== undefined && until !== null && !limits.has(agent)) limits.set(agent, until);
  }
  if (pause !== undefined && !limits.has(pause.agent)) limits.set(pause.agent, pause.until);
  return Object.fromEntries(
    [...limits].map(([agent, until]) => [agent, `At its usage limit until ${clock.until(until)}`]),
  );
}
