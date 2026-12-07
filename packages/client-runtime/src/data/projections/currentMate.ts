/**
 * The current Mate of a project: the one Mate a page outside its conversation still stands for, so
 * the way back to it stays one press (navigation invariant I2). Derived only from what the client
 * already holds; nothing new is stored.
 *
 * Pure: no store, no clock.
 */
import { parseScopedThreadKey } from "../../environment/scoped.ts";

/** One of the project's Mates, with the environment its conversations live in once it is known. */
export interface CurrentMateCandidate {
  readonly projectId: string;
  readonly environmentId: string | undefined;
}

/**
 * The viewer's only own Mate in a project, where they have exactly one: what a group's press opens
 * with it, and the current Mate where nothing else names one.
 */
export function onlyOwnMate(mine: ReadonlyArray<string>): string | undefined {
  return mine.length === 1 ? mine[0] : undefined;
}

/**
 * In order: the Mate a Mate page (its chat or its Mate settings) names; else the project's Mate
 * whose conversation this person opened last (`lastVisitedAtById`); else their only own Mate in it;
 * else none. Visits to conversations of other projects' Mates are not this project's.
 *
 * @param project the project's Mates
 * @param route the Mate the page names, undefined on any other page
 * @param visits this person's conversation visits, by scoped thread key (`lastVisitedAtById`)
 * @param mine the project's Mates that are the viewer's (`viewerMates`)
 */
export function currentMate(
  project: ReadonlyArray<CurrentMateCandidate>,
  route: string | undefined,
  visits: Readonly<Record<string, string>>,
  mine: ReadonlyArray<string>,
): string | undefined {
  if (route !== undefined) return route;
  return lastOpened(project, visits) ?? onlyOwnMate(mine);
}

function lastOpened(
  project: ReadonlyArray<CurrentMateCandidate>,
  visits: Readonly<Record<string, string>>,
): string | undefined {
  let last: { readonly projectId: string; readonly at: number } | undefined;
  for (const [key, visitedAt] of Object.entries(visits)) {
    const environmentId = parseScopedThreadKey(key)?.environmentId;
    if (environmentId === undefined) continue;
    const mate = project.find((each) => each.environmentId === environmentId);
    const at = Date.parse(visitedAt);
    if (mate === undefined || Number.isNaN(at)) continue;
    if (last === undefined || at > last.at) last = { projectId: mate.projectId, at };
  }
  return last?.projectId;
}
