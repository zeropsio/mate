/**
 * What a subagent is called on every surface (the working card, a design's pointer): the title it
 * was started for, begun with a capital, else what it is for by role, else "A subagent".
 */
export function subagentName(title: string | null | undefined, role?: string | null): string {
  const said = title?.trim() ?? "";
  if (said.length > 0) return said.charAt(0).toUpperCase() + said.slice(1);
  return role ? `A ${role.replace(/[-_]/g, " ")} subagent` : "A subagent";
}
