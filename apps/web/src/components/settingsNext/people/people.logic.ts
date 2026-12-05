import { reachedProjectCount, type TeamReach } from "~/components/settings/teamSettings.logic";

export function memberProjectCount(reach: TeamReach | null): number | "all" | null {
  if (reach === null) return null;
  return reach.kind === "everything" ? "all" : reachedProjectCount(reach);
}

export function memberProjectLine(reach: TeamReach | null): string | null {
  const count = memberProjectCount(reach);
  if (count === null) return null;
  if (count === "all") return "Every project";
  return count === 1 ? "1 project" : `${count} projects`;
}
