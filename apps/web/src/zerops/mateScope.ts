/**
 * Whose Mates the left menu lists — *Mine* or *Everyone* — as this browser
 * remembers it, under the signed-in account's key, beside the project order
 * in the account menu. A per-viewer convenience: nothing is hidden from
 * anybody but the viewer who chose it.
 */
import * as Schema from "effect/Schema";

import { storedValue } from "../lib/storedState";

export const MATE_SCOPE_STORAGE_KEY = "mate:zerops:mate-scope";
export const MateScopeSchema = Schema.Literals(["everyone", "mine"]);
export type MateScope = typeof MateScopeSchema.Type;
const mateScopePreference = storedValue(MATE_SCOPE_STORAGE_KEY, MateScopeSchema, "everyone");

/** The two scopes, in the words the account menu offers them. */
export const MATE_SCOPE_CHOICES: ReadonlyArray<{
  readonly value: MateScope;
  readonly label: string;
}> = [
  { value: "mine", label: "Mine" },
  { value: "everyone", label: "Everyone" },
];

export function useMateScope(): readonly [MateScope, (next: MateScope) => void] {
  return mateScopePreference.useValue();
}

/**
 * Whether the menu lists a Mate: *Everyone* lists them all; *Mine* those HQ says are the
 * viewer's (`mine`, HQ's person facts), and any HQ says nothing of — and never hides the one whose
 * conversation is open.
 */
export function shownInScope(
  scope: MateScope,
  mine: boolean | undefined,
  active: boolean,
): boolean {
  if (scope === "everyone" || active) return true;
  return mine !== false;
}

/**
 * Whether the menu stands a project's row: *Everyone* stands them all, a project with no Mate too;
 * *Mine* only one holding a Mate it lists (`shownInScope`) or one the viewer is making in it, and
 * the one whose page is open.
 */
export function projectShownInScope(
  scope: MateScope,
  project: {
    /** Its Mates the menu lists, and those the viewer is making in it. */
    readonly mates: number;
    /** Its page is open. */
    readonly active: boolean;
  },
): boolean {
  return scope === "everyone" || project.active || project.mates > 0;
}
