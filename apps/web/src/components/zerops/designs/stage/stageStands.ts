/**
 * The pages that stand on the stage now, as the stage itself says after each drawing: a live
 * page that stands seen over its picture, or a page whose picture the stage draws. What lies on a
 * page (its layout grid, its guides, the outline under the pointer) shows only where the page
 * does, and in the same frame it comes in: its drawer listens here and draws at once.
 */
import { useSyncExternalStore } from "react";

interface Stands {
  now: ReadonlySet<string>;
  readonly heard: Set<() => void>;
}

const made = new WeakMap<object, Stands>();
const standsOf = (store: object): Stands => {
  let stands = made.get(store);
  if (!stands) made.set(store, (stands = { now: new Set(), heard: new Set() }));
  return stands;
};

/** What stands on the stage of a design's session now. */
export const pagesStanding = (store: object): ReadonlySet<string> => standsOf(store).now;

/** The stage's own word, after it drew: told to every listener when it changed. */
export function standOnStage(store: object, now: ReadonlySet<string>) {
  const stands = standsOf(store);
  if (now.size === stands.now.size && [...now].every((screen) => stands.now.has(screen))) return;
  stands.now = now;
  for (const hear of stands.heard) hear();
}

/** Hears the stage's word; answers how to stop. */
export function hearStage(store: object, hear: () => void): () => void {
  const stands = standsOf(store);
  stands.heard.add(hear);
  return () => stands.heard.delete(hear);
}

/** Whether `screen` stands on the stage now, for a mark that lies on it (React's hold of it). */
export function usePageStands(store: object, screen: string | null): boolean {
  return useSyncExternalStore(
    (hear) => hearStage(store, hear),
    () => screen !== null && pagesStanding(store).has(screen),
  );
}
