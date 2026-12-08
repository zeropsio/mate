import { expect, it } from "vite-plus/test";

import { appAccessProjects } from "./projects/accessView";

// witness: apps/web/src/components/zerops/projects/accessView.ts |     ...input.mates.map(({ projectId, name }) => ({ →     ...input.mates.slice(0, 1).map(({ projectId, name }) => ({
it("MN539: A devstage Mate has its column in the access view: every Mate the Mate door lists for an application is a Mate column, whatever kind HQ places it as, and its stages and productions are places; breaks: a devstage Mate's people are counted as a place's, or a Mate drops out of Who has access", () => {
  const view = appAccessProjects({
    mates: [
      { projectId: "rune", name: "Rune" },
      { projectId: "dev", name: "Dev" },
    ],
    places: [
      { projectId: "rune", kind: "mate" },
      { projectId: "dev", kind: "devstage" },
      { projectId: "stage", kind: "stage", name: "Stage" },
      { projectId: "prod", kind: "production" },
    ],
  });
  expect(view.map(({ projectId, mate }) => [projectId, mate])).toEqual([
    ["rune", true],
    ["dev", true],
    ["stage", false],
    ["prod", false],
  ]);
});
