/**
 * Whether the rulers (⇧R) and the layout guides (⌃G) show: the person's own, kept with their
 * account; where none is open to keep it (a page without one), for as long as the page stands.
 */
import { useSyncExternalStore } from "react";

import { layoutGuidesShownPreference, rulersShownPreference } from "../../designPreferences";

type Preference = typeof rulersShownPreference;

function shownSwitch(preference: Preference) {
  let unkept: boolean | null = null;
  const heard = new Set<() => void>();
  const read = () => unkept ?? preference.read();
  const toggle = () => {
    const next = !read();
    preference.write(next);
    unkept = preference.read() === next ? null : next;
    for (const listener of heard) listener();
  };
  const subscribe = (listener: () => void) => {
    heard.add(listener);
    return () => heard.delete(listener);
  };
  return { read, toggle, subscribe, unkept: () => unkept };
}

export const rulersShown = shownSwitch(rulersShownPreference);
export const layoutGuidesShown = shownSwitch(layoutGuidesShownPreference);

/** Whether the rulers show now, heard as it changes. */
export function useRulersShown(): boolean {
  const [kept] = rulersShownPreference.useValue();
  return useSyncExternalStore(rulersShown.subscribe, rulersShown.unkept) ?? kept;
}

/** Whether the guides and layout grids show now, heard as it changes. */
export function useLayoutGuidesShown(): boolean {
  const [kept] = layoutGuidesShownPreference.useValue();
  return useSyncExternalStore(layoutGuidesShown.subscribe, layoutGuidesShown.unkept) ?? kept;
}
