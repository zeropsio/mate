/**
 * Whether a crew can keep a dollar budget (V1's rule): only when every crewmate's agent reports
 * what its turns cost (`threadProfile.reportsSpend`), since a run's spend would otherwise leave
 * that agent's turns out. The Mate refuses a run asked for a budget it cannot keep with these
 * words, and every surface that offers a budget reads the same verdict before the press.
 *
 * Pure: the agents arrive from the caller's catalog.
 */

/** What the rule reads of an agent: its name, and whether its turns report what they cost. */
export interface CrewSpendAgent {
  readonly displayName?: string | undefined;
  readonly threadProfile?: { readonly reportsSpend: boolean } | undefined;
}

/**
 * The first of `logins` whose agent doesn't report what it spends, by its agent's name (the login
 * where the agent has none); `null` when every one does. A login the catalog has no agent for
 * reports nothing.
 */
export function crewSilentSpender(
  logins: ReadonlyArray<string>,
  agentOf: (login: string) => CrewSpendAgent | undefined,
): string | null {
  for (const login of logins) {
    const agent = agentOf(login);
    if (agent?.threadProfile?.reportsSpend !== true) return agent?.displayName ?? login;
  }
  return null;
}

/** Why a crew can't keep a dollar budget, naming the agent that doesn't report its spend. */
export const crewNoBudgetWords = (agent: string): string =>
  `${agent} doesn't report what it spends, so this crew can't keep a budget`;
