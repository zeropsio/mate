import Sidebar from "~/components/Sidebar";

import { defineFlow } from "./mount";
import { overviewFixtures } from "./overview.fixtures";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  withConnectedMates,
  zeropsProject,
} from "./project-page.fixtures";
import states from "./sidebar-waits.states";
import { minutesAgo } from "./time.fixtures";

/**
 * Wren, at rest, holds three tasks its person took: two it answered without a change, and one
 * whose brief still waits behind the turn under way, which waits on nobody.
 */
const wren = matePlacement("tea", "wren", "Tea - Wren");
const answered = withConnectedMates(
  {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: "/zerops" },
    evidence: projectEvidence({
      apps: [projectApp("tea", "Tea", { projectIds: ["wren"] })],
      placements: [
        {
          ...wren,
          mate: {
            ...wren.mate,
            taken: [
              {
                id: "steep",
                title: "Explain how long each tea steeps",
                takenAt: minutesAgo(50),
                startedAt: minutesAgo(48),
              },
              {
                id: "stock",
                title: "Which blends run out this week?",
                takenAt: minutesAgo(30),
                startedAt: minutesAgo(29),
              },
              {
                id: "label",
                title: "Reword the gift card label",
                takenAt: minutesAgo(5),
                startedAt: null,
              },
            ],
          },
          person: {
            mine: true,
            ownerUserId: "studio-viewer",
            waitsOnViewer: true,
            unseen: null,
            entry: "operates",
          },
        },
      ],
      projects: [zeropsProject("wren", "Tea - Wren", ["mate"])],
      commits: [projectDetail("tea", [])],
    }),
  },
  [{ id: "wren", name: "Wren", appId: "tea", appName: "Tea" }],
);

export default defineFlow(states, {
  view: Sidebar,
  frame: "menu",
  states: {
    // The overview's Mate lines, so Needs you says each Mate's changes as its card does.
    "mate-lines": { ...overviewFixtures["mate-lines"], props: {} },
    answered: { ...answered, props: {} },
  },
});
