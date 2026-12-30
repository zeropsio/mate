/**
 * Whether an agent's account is at its usage limit, until when, and how a person reads it: the
 * composer's model control and its menu, the picker's agent rows, the agents' settings rows and the
 * limit pause's way on with another agent all read these answers. The fact is the account's plan,
 * as its provider reports its windows (`planLimitedUntil`); a conversation's pause, which lifts
 * when its work goes on with another agent, never stands in for it.
 *
 * @module agentUsageLimit
 */
import { agentIdForDriverKind, type ServerProvider } from "@t3tools/contracts";
import { formatResetsIn, remainingPercent, usageLimitedUntil } from "@t3tools/shared/usageLimits";
import { useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatUpcomingTimestamp } from "~/timestampFormat";
import { isProviderInstancePickerReady, type ProviderInstanceEntry } from "../../providerInstances";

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

/**
 * The windows of the agent's plan. A limit of one model (Claude's weekly of one model, its id
 * `seven_day_<model>`) is not the plan's: the agent's other models still answer, so it is listed
 * among all the windows but never says the agent is used up.
 */
function planWindows(limits: ServerProvider["usageLimits"]) {
  return (limits?.windows ?? []).filter((window) => !window.id.startsWith("seven_day_"));
}

/** Until when the agent's plan is used up; `null` while it has room. */
function planLimitedUntil(limits: ServerProvider["usageLimits"], now: number): string | null {
  return limits === undefined
    ? null
    : usageLimitedUntil({ ...limits, windows: planWindows(limits) }, now);
}

const WINDOW_WORDS = {
  session: "this session",
  weekly: "this week",
  monthly: "this month",
} as const;

/**
 * What is left of an agent's plan, by the window that runs out first, and when that same window
 * is back (`resets`, none once it is used up: its words say until when); none where it reports
 * none.
 */
export function agentPlanLeft({ usageLimits: limits }: AgentUsage, clock: AgentLimitClock) {
  const until = planLimitedUntil(limits, clock.now);
  const windows = limits?.windows ?? [];
  const tightest = planWindows(limits).toSorted(
    (a, b) => remainingPercent(a) - remainingPercent(b),
  )[0];
  if (tightest === undefined) return null;
  const left = remainingPercent(tightest);
  const when = tightest.kind === "other" ? tightest.label : WINDOW_WORDS[tightest.kind];
  return {
    left,
    words: until === null ? `${String(left)}% left ${when}` : `Used up until ${clock.until(until)}`,
    resets: until === null ? formatResetsIn(tightest, clock.now) : null,
    every: windows.map((window) => ({
      id: window.id,
      words: [
        `${window.label}: ${String(remainingPercent(window))}% left`,
        formatResetsIn(window, clock.now),
      ]
        .filter((part) => part !== null)
        .join(", "),
    })),
  };
}

/** Under this share left, what is left is said in amber: it runs out soon. */
export const PLAN_LOW_LEFT = 15;

/**
 * A limit of one model alone (`seven_day_<model>`, the model's name in its slug), once it runs
 * low: what is left of it this week, or until when it is used up. `null` while it has room, or
 * where the account names no such limit.
 */
export function modelLimitLeft(
  limits: ServerProvider["usageLimits"],
  slug: string,
  clock: AgentLimitClock,
): { readonly left: number; readonly words: string } | null {
  const own = limits?.windows.find(
    (window) => window.id.startsWith("seven_day_") && slug.includes(window.id.slice(10)),
  );
  if (own === undefined) return null;
  const left = remainingPercent(own);
  if (left > PLAN_LOW_LEFT) return null;
  return {
    left,
    words:
      left === 0 && own.resetsAt !== undefined
        ? `Used up until ${clock.until(own.resetsAt)}`
        : `${String(left)}% left this week`,
  };
}

/**
 * A conversation's usage limit in the reader's words, whose plan is used up — "Rosa can't start:
 * your Claude plan is used up", then until when — never the provider's own notice. A colleague
 * reading along (`watching`) reads it as the Mate's: the plan is its owner's, not theirs.
 */
export function planUsedUpWords(input: {
  readonly mateName: string;
  readonly provider: string;
  /** The limit refused the turn before it did anything. */
  readonly beforeStart: boolean;
  readonly watching: boolean;
}): string {
  const plan = input.provider === "coding agent" ? "coding agent's" : input.provider;
  return `${input.mateName} ${input.beforeStart ? "can't start" : "can't go on"}: ${input.watching ? "its" : "your"} ${plan} plan is used up`;
}

/** An agent at its usage limit, as every place that offers it says it. */
export function agentLimitTitle(
  agent: AgentUsage & { readonly name: string },
  clock: AgentLimitClock,
): string | null {
  const until = planLimitedUntil(agent.usageLimits, clock.now);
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
    const until = planLimitedUntil(provider.usageLimits, clock.now);
    if (agent !== undefined && until !== null && !limits.has(agent)) limits.set(agent, until);
  }
  if (pause !== undefined && !limits.has(pause.agent)) limits.set(pause.agent, pause.until);
  return Object.fromEntries(
    [...limits].map(([agent, until]) => [agent, `At its usage limit until ${clock.until(until)}`]),
  );
}

/**
 * The agent work a usage limit holds goes on with, on its default model: the first, in the
 * picker's order, that is not the one the conversation runs on, that the picker offers and the
 * reader can run, and whose own account is not at its limit too. None where no other agent would
 * answer: then the pause offers no such press.
 */
export function continueOnAgent(
  entries: ReadonlyArray<ProviderInstanceEntry>,
  current: string | null,
  runnable: (entry: ProviderInstanceEntry) => boolean,
  now: number,
) {
  for (const entry of entries) {
    if (entry.instanceId === current || !isProviderInstancePickerReady(entry) || !runnable(entry))
      continue;
    if (planLimitedUntil(entry.snapshot.usageLimits, now) !== null) continue;
    const model = (entry.models.find((each) => each.isDefault) ?? entry.models[0])?.slug;
    if (model !== undefined)
      return { instanceId: entry.instanceId, name: entry.displayName, model } as const;
  }
  return null;
}
