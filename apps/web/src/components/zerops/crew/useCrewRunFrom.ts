/**
 * Whom a run started away from a card reports to as it ends.
 *
 * @module components/zerops/crew/useCrewRunFrom
 */
import type { EnvironmentId } from "@t3tools/contracts";

import { crewRunFromMain } from "./CrewRunDialog.logic";
import { useMateMainConversation } from "~/zerops/useBoardTasks";

/** The Mate's main conversation; none while it has none, and the report then goes nowhere. */
export const useCrewRunFrom = (environmentId: EnvironmentId) =>
  crewRunFromMain(useMateMainConversation(environmentId));
