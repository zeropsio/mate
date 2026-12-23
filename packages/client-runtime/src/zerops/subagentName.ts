/**
 * What a subagent is called on every surface (the working card, a design's pointer, the Subagents
 * page): the title it was started for as words (an agent's own `harbour_home` says "Harbour home"),
 * begun with a capital, else what it is for by role, else "A subagent".
 */
export function subagentName(title: string | null | undefined, role?: string | null): string {
  const trimmed = title?.trim() ?? "";
  // A name made as one token (`harbour_home`, `harbour-calendar`) is said as the words it joins.
  const said = /^[\p{L}\d]+(?:[_-][\p{L}\d]+)+$/u.test(trimmed)
    ? trimmed.replace(/[_-]+/gu, " ")
    : trimmed;
  if (said.length > 0) return said.charAt(0).toUpperCase() + said.slice(1);
  return role ? `A ${role.replace(/[-_]/g, " ")} subagent` : "A subagent";
}
