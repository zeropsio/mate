/**
 * A project's Automation at a glance. Apart from what its pages read (`useProjectAutomation`), so the
 * menu's first screen carries none of their code.
 */
import { useAtomValue } from "@effect/atom-react";

import { appTasksWaitingAtom } from "~/state/zerops";
import { useAutomatedBudgetReached, useAutomatedKey } from "~/zerops/useAutomationSettings";

import { automationStanding } from "./automationStanding";

/**
 * How a project's Automation stands for its one row in the menu and on the overview card, from
 * what their lists already hold (its automated Mates, whether HQ's navigation names a source) and
 * what is read once for the account: the tasks waiting, the key and the month. Nothing is read for
 * the project itself.
 */
export function useAutomationGlance(
  groupId: string,
  facts: {
    /** Its automated Mates, those still being made included. */
    readonly mates: number;
    /** Whether one of them is still being made. */
    readonly coming: boolean;
    /** Whether any of them ever had a task. */
    readonly worked: boolean;
    /** HQ's navigation names a source that feeds it. */
    readonly fed: boolean;
  },
) {
  const waiting = useAtomValue(appTasksWaitingAtom(groupId));
  const key = useAutomatedKey();
  const budgetReached = useAutomatedBudgetReached();
  return {
    standing: automationStanding({
      mates: facts.mates,
      coming: facts.coming,
      worked: facts.worked,
      sources: facts.fed ? 1 : 0,
      disconnected: [],
      waiting,
      key,
      budgetReached,
    }),
    waiting,
  };
}
