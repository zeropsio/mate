import { AutomationSettingsView } from "~/components/settingsNext/automation/AutomationSection";
import { ProjectAutomationView } from "~/components/zerops/projectAutomation/ProjectAutomation";
import type { SourceRow } from "~/components/zerops/projectAutomation/projectAutomation.logic";

import { defineFlow } from "./mount";
import { automatedMates, automatedSpend } from "./settings-automation.fixtures";
import states from "./settings-automation.states";

const github = {
  kind: "github",
  key: "github",
  title: "GitHub issues labelled",
  label: "mate",
  detail: "studio/orchard",
  meta: "1 waiting",
} satisfies SourceRow;

const sources = [
  github,
  {
    kind: "schedule",
    key: "weekly-summary",
    id: "weekly-summary",
    title: "Review incoming reports",
    detail: "Every Monday 09:00",
    meta: null,
  },
] satisfies ReadonlyArray<SourceRow>;

export default defineFlow(states, {
  view: AutomationSettingsView,
  frame: "page",
  states: {
    "budget-and-sources": {
      mates: automatedMates,
      complete: true,
      budgetLine: "$18.50 of $50 this month",
      spend: automatedSpend,
      sources: (
        <ProjectAutomationView sources={{ rows: sources, reading: false, withheld: false }} />
      ),
    },
    reader: {
      mates: automatedMates,
      complete: true,
      sources: (
        <ProjectAutomationView sources={{ rows: [github], reading: false, withheld: true }} />
      ),
    },
    reading: { mates: [], complete: false },
    empty: { mates: [], complete: true },
  },
});
