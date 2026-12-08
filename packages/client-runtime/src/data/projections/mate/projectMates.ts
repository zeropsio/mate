import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { menuTree, type MenuMate, type MenuTree } from "../menuTree.ts";

/** One of a project's Mates as HQ lists it, a Mate still being made included. */
export interface ProjectMate extends MenuMate {
  /** `mate.automated`: HQ's mark on a placed Mate, its birth's plan while it is being made. */
  readonly automated: boolean;
}

export interface ProjectMatesKey {
  readonly orgId: string;
  /** HQ's application id. */
  readonly groupId: string;
}

/**
 * `project.mates`: the application's Mates in HQ's order, each marked automated or not; none
 * while HQ's list is unread, and an empty list for an application HQ lists but draws no group for.
 */
export function projectMatesOf(
  tree: Pick<MenuTree, "state" | "groups" | "undrawn">,
  groupId: string,
): ReadonlyArray<ProjectMate> | undefined {
  if (tree.state !== "known") return undefined;
  const group = tree.groups.find((candidate) => candidate.id === groupId);
  if (group === undefined) return tree.undrawn.includes(groupId) ? [] : undefined;
  return group.members.flatMap((member) =>
    member.kind === "mate"
      ? [
          {
            ...member,
            automated: (member.placement?.mate?.automated ?? member.intent?.automated) === true,
          },
        ]
      : [],
  );
}

export const projectMates: Projection<ProjectMatesKey, ReadonlyArray<ProjectMate> | undefined> = {
  name: "projectMates",
  keyOf: ({ orgId, groupId }) => `${orgId}/${groupId}`,
  derive: (read, { orgId, groupId }) => projectMatesOf(menuTree.derive(read, orgId), groupId),
  equals: sameValue,
};
