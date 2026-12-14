/**
 * Whose Mates the left menu lists — *Mine* or *All* — as this browser
 * remembers it, under the signed-in account's key, chosen on the switch under
 * the menu's head (`SidebarScopeSwitch`). A per-viewer convenience: nothing is
 * hidden from anybody but the viewer who chose it.
 */
import { mineMates } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import * as Schema from "effect/Schema";

import { storedValue } from "../lib/storedState";
import { useAccountOrgId, useProjection } from "./accountData";

export const MATE_SCOPE_STORAGE_KEY = "mate:zerops:mate-scope";
export const MateScopeSchema = Schema.Literals(["everyone", "mine"]);
export type MateScope = typeof MateScopeSchema.Type;
const mateScopePreference = storedValue(MATE_SCOPE_STORAGE_KEY, MateScopeSchema, "everyone");

/** The two scopes, in the words the menu's switch offers them. */
export const MATE_SCOPE_CHOICES: ReadonlyArray<{
  readonly value: MateScope;
  readonly label: string;
}> = [
  { value: "mine", label: "Mine" },
  { value: "everyone", label: "All" },
];

export function useMateScope(): readonly [MateScope, (next: MateScope) => void] {
  return mateScopePreference.useValue();
}

const MINE_UNREAD = Atom.make<ReadonlyArray<string> | undefined>(undefined);

/** The Mate door's mine view in the organization shown: unread (undefined) while HQ's person facts are. */
export function useMineMates(): ReadonlyArray<string> | undefined {
  return useProjection(mineMates, useAccountOrgId(), MINE_UNREAD);
}

/**
 * Whether the menu lists a Mate: *Everyone* lists them all; *Mine* those of the Mate door's mine
 * view (`mineMates`) — and never hides the one whose conversation is open. That view is unread only
 * while HQ's placements are, when the menu stands no Mate to judge.
 */
export function shownInScope(
  scope: MateScope,
  mine: ReadonlyArray<string> | undefined,
  projectId: string,
  active: boolean,
): boolean {
  return scope === "everyone" || active || mine?.includes(projectId) === true;
}

/**
 * Whether the menu and the overview's *Mine* stand a project: *Everyone* stands them all; *Mine*
 * one holding a Mate it lists (`shownInScope`) or one the viewer is making in it, one no Mate
 * holds at all — nobody's Mate is hidden there, and its production still runs (the owner,
 * 2026-12-12: "ti lidé by pořád nějak někde měli vidět, že ta produkce k tomu běží") — and the one
 * whose page is open.
 */
export function projectShownInScope(
  scope: MateScope,
  project: {
    /** Its Mates the menu lists, and those the viewer is making in it. */
    readonly mates: number;
    /** A Mate holds it, anyone's, or one is being made in it. */
    readonly held: boolean;
    /** Its page is open. */
    readonly active: boolean;
  },
): boolean {
  return scope === "everyone" || project.active || project.mates > 0 || !project.held;
}
