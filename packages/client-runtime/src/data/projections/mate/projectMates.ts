import type { MenuTree } from "../menuTree.ts";
import type { ProjectMate } from "./index.ts";

/**
 * `project.mates`: the application's Mates as HQ lists them, each with HQ's automated mark; none
 * while HQ's list is unread, and an empty list for an application HQ lists but draws no group for.
 */
export function projectMatesOf(
  tree: Pick<MenuTree, "state" | "groups" | "undrawn">,
  groupId: string,
): ReadonlyArray<ProjectMate> | undefined {
  if (tree.state !== "known") return undefined;
  const group = tree.groups.find((candidate) => candidate.id === groupId);
  if (group === undefined) return tree.undrawn.includes(groupId) ? [] : undefined;
  return group.members.filter((member): member is ProjectMate => member.kind === "mate");
}
