/**
 * A project's Automation as one row on its overview card, in the situations of its drawing: the
 * menu's samples (`automationSampleEvidence`) with each project's Board read, so its card paints.
 */
import type { ZeropsProjectsPage } from "~/components/zerops/ZeropsProjectsPage";
import type { ComponentProps } from "react";

import {
  AUTOMATION_APP,
  automationSampleEvidence,
  type AutomationSample,
} from "./menu-automation.fixtures";
import type { EvidenceFixture } from "./mount";
import { boardTasks } from "./overview-day.fixtures";
import { projectDetail } from "./project-page.fixtures";

type OverviewProps = ComponentProps<typeof ZeropsProjectsPage>;

function card(facts: AutomationSample): EvidenceFixture<OverviewProps> {
  const evidence = automationSampleEvidence(facts);
  const account = evidence.account!;
  return {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: "/zerops" },
    evidence: {
      ...evidence,
      account: {
        ...account,
        commits: [
          ...account.commits,
          ...[AUTOMATION_APP, "sprig"].flatMap((appId) => [
            boardTasks(appId, []),
            projectDetail(appId, []),
          ]),
        ],
      },
    },
  };
}

export const overviewAutomationFixtures = {
  running: card({ situation: "running" }),
  none: card({ situation: "none" }),
  partly: card({ situation: "partly" }),
  nokey: card({ situation: "nokey" }),
  budget: card({ situation: "budget" }),
  nomates: card({ situation: "nomates" }),
  asks: card({ situation: "running", asks: true }),
  idle: card({ situation: "idle" }),
  nowork: card({ situation: "nowork" }),
  member: card({ situation: "member" }),
  two: card({ situation: "running", people: ["Amos", "Bea"] }),
  only: card({ situation: "running", people: [] }),
  long: card({
    situation: "budget",
    name: "Greenhouse plant shop with weekly deliveries across the region",
  }),
};
