import type { CodeStanding } from "@t3tools/client-runtime/zerops";

/**
 * How many of the applications HQ's structure lists (`appIds`) it holds with no Mate and nothing
 * open on them: exactly those Git lists as kept, whether their code or only their setup.
 */
export function noMateProjects(
  appIds: ReadonlyArray<string>,
  standingOf: (appId: string) => CodeStanding,
): number {
  return appIds.filter((appId) => standingOf(appId).kind === "kept").length;
}

/** What the Overview and the first run say of them; nothing where there is none. */
export function noMateLine(count: number): string | undefined {
  if (count === 0) return undefined;
  return count === 1 ? "1 project has no Mate" : `${String(count)} projects have no Mate`;
}
