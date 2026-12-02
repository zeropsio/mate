import { expect, it } from "vite-plus/test";

import type { ZeropsProject } from "./api/project.ts";
import { activityRanking, type CanonicalGroupTreeView } from "./groupTree.ts";
import type { ZeropsGroupPendingMember } from "./groups.ts";

interface Mate {
  readonly project: ZeropsProject;
  /** When it last did something, wall ms. */
  readonly workedAt: number | undefined;
}

const mate = (id: string, workedAt: number | undefined): Mate => ({
  project: { id, name: id, status: "ACTIVE" },
  workedAt,
});

const group = (
  groupId: string,
  mates: ReadonlyArray<Mate>,
  pending: ReadonlyArray<ZeropsGroupPendingMember> = [],
): CanonicalGroupTreeView<Mate>["groups"][number] => ({
  group: {
    groupId,
    name: groupId,
    nameSource: "hq",
    environments: [],
    pending,
    production: undefined,
  },
  environments: mates.map((item) => ({
    kind: "project" as const,
    project: item.project,
    role: "dev" as const,
    item,
  })),
});

const treeOf = (making: ZeropsGroupPendingMember): CanonicalGroupTreeView<Mate> => ({
  groups: [
    group("recent", [mate("recent-mate", 200)]),
    group("making", [mate("quiet-mate", 20)], [making]),
    group("older", [mate("older-mate", 100)]),
  ],
  ungrouped: [],
  empty: false,
});

// witness: packages/client-runtime/src/zerops/groupTree.ts | if (member.failed !== true) note(group.groupId, member.startedAt); → note(group.groupId, member.startedAt);
it("ZV495: Under Last activity a project stands at the moment a Mate of it started coming up, before that Mate did any work, and falls back to its Mates' own work once that making failed; breaks: a project being made sinks below quieter ones until its Mate is set up", () => {
  const coming: ZeropsGroupPendingMember = {
    projectId: "new-mate",
    kind: "mate",
    name: "New",
    startedAt: 300,
  };
  const workedAt = (item: Mate) => item.workedAt;

  expect(activityRanking(treeOf(coming), workedAt)).toEqual(["making", "recent", "older"]);
  expect(activityRanking(treeOf({ ...coming, failed: true }), workedAt)).toEqual([
    "recent",
    "older",
    "making",
  ]);
});
