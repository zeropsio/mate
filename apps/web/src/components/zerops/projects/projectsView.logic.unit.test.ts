import { expect, it } from "vite-plus/test";

import { groupFlowInputOf } from "./projectsView.logic";

type Input = Parameters<typeof groupFlowInputOf>[0];

// witness: apps/web/src/components/zerops/projects/projectsView.logic.ts |       ) !== index →       ) !== index && false
it("ARR-DEVSTAGE-ONE-CARD: a Stage with its own Mate, listed as the Mate and again as the Stage HQ records, is one Mate of its project; breaks: the project's Mates show the Stage's Mate twice and count it twice", () => {
  const mate = { name: "Stage", waiting: false, talked: false };
  const facts = { hostnames: [], routes: [], pools: [] };
  const members = [
    { ...facts, projectId: "tim", mate: { ...mate, name: "Tim" } },
    { ...facts, projectId: "stage-mate", mate },
    { ...facts, projectId: "stage-mate", mate },
  ];
  const input = groupFlowInputOf({
    groupId: "app",
    members,
    flow: { mateTier: undefined },
    pending: [],
  } as unknown as Input);
  expect(input.mates.map(({ projectId }) => projectId)).toEqual(["tim", "stage-mate"]);
});
