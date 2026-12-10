import type { MenuGroup } from "@t3tools/client-runtime/data";

/** A Mate's settings: its row opened in the Mates tab. */
export function mateSettingsLocation(groupId: string, mate: string) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { tab: "mates", mate },
  } as const;
}

/**
 * A Mate's settings from where only its project is known (its chat): the Mates tab finds a Mate by
 * its menu key, so the project's Mate is looked up by its project; `null` while the project's
 * Mates do not list it.
 */
export function mateSettingsOf(
  groups: ReadonlyArray<MenuGroup>,
  groupId: string,
  projectId: string,
) {
  const member = groups
    .find((group) => group.id === groupId)
    ?.members.find((row) => row.kind === "mate" && row.projectId === projectId);
  return member === undefined ? null : mateSettingsLocation(groupId, member.key);
}
