import type { PoolMate } from "~/components/zerops/projectAutomation/ProjectAutomation";

export const automatedMates = [
  {
    projectId: "mate-finch",
    name: "Finch",
    tint: "sky",
    shape: undefined,
    automation: { task: null },
  },
  {
    projectId: "mate-kite",
    name: "Kite",
    tint: "slate",
    shape: undefined,
    automation: { task: null },
  },
] satisfies ReadonlyArray<PoolMate>;

export const automatedSpend = new Map([["mate-finch", 12.25]]);
