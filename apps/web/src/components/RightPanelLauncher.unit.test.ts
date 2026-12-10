import {
  deriveAgentPanelModel,
  foldSubagentActivities,
} from "@t3tools/client-runtime/state/subagentRuntime";
import { EventId, type OrchestrationThreadActivity } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  launcherActions,
  resolveRightPanelAvailability,
  type RightPanelAvailabilityInput,
} from "../rightPanelKinds";

const mate: RightPanelAvailabilityInput = {
  projectOpen: true,
  gitRepo: true,
  serverThread: true,
  zeropsProject: "available",
  crewStatus: null,
};

const pages = (input: RightPanelAvailabilityInput) =>
  launcherActions(resolveRightPanelAvailability(input)).map(({ kind }) => kind);

const finishedHelper: OrchestrationThreadActivity = {
  id: EventId.make("helper-finished"),
  tone: "info",
  kind: "task.completed",
  summary: "Checked the build",
  turnId: null,
  payload: { taskId: "helper", agentKind: "agent", status: "completed" },
  createdAt: "2026-12-07T12:00:00.000Z",
};

// witness: apps/web/src/rightPanelKinds.ts | input.chief === true || input.hasHelpers === true → input.chief === true || input.hasHelpers !== true
it("RPB6: A Mate's side panel offers Helpers once this conversation has had a helper, including when it has finished; breaks: the menu offers an empty page or loses the way back to a finished helper.", () => {
  const pagesForHistory = (activities: readonly OrchestrationThreadActivity[]) => {
    const roster = deriveAgentPanelModel({ agents: foldSubagentActivities(activities) });
    return pages({ ...mate, hasHelpers: roster.hasAgents });
  };

  expect(pagesForHistory([])).not.toContain("agents");
  expect(pagesForHistory([finishedHelper])).toContain("agents");
});

// witness: apps/web/src/rightPanelKinds.ts | return RIGHT_PANEL_KINDS.filter(rightPanelKindHasLauncher) → return [...RIGHT_PANEL_KINDS].sort().filter(rightPanelKindHasLauncher)
it("RPB7: The Mate's Helpers, Crew and Express pages occupy the end of its launcher when offered, and the Chief's launcher reads Overview, Terminal, Tools, Helpers; breaks: the arrival of an optional page moves a steady page.", () => {
  const steady = pages(mate);
  const workPages = ["browser", "mac", "git", "files", "data", "terminal"];
  expect(steady.filter((kind) => workPages.includes(kind))).toEqual(workPages);
  expect(pages({ ...mate, hasHelpers: true, crewStatus: "none", express: true })).toEqual([
    ...steady,
    "agents",
    "crew",
    "express",
  ]);
  expect(pages({ ...mate, chief: true })).toEqual(["overview", "terminal", "mcp", "agents"]);
});
