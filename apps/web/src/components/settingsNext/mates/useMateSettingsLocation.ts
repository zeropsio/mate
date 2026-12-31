import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { menuTreeAtom } from "~/zerops/menuRows";
import { useZeropsMate } from "~/zerops/useZeropsMates";

import { mateEntriesOf, mateSettingsLocation, mateSettingsOf } from "./mates.logic";

/**
 * The menu's key of a project's Mate, which its settings page is addressed by; `null` where its
 * project's Mates do not list it. A key, so a reader draws again only when it changes.
 */
const mateSettingsKey = Atom.family((at: string) =>
  Atom.make((get) => {
    const [groupId = "", projectId = ""] = at.split("\u0000");
    return mateSettingsOf(get(menuTreeAtom).groups, groupId, projectId)?.search.mate ?? null;
  }),
);
const NO_SETTINGS = Atom.make<string | null>(null);

/**
 * A Mate's settings page from where only its project is known (its chat, its bar): `null` while
 * the project's Mates do not list it.
 */
export function useMateSettingsLocation(
  groupId: string | null | undefined,
  projectId: string | null | undefined,
) {
  const key = useAtomValue(
    groupId == null || projectId == null
      ? NO_SETTINGS
      : mateSettingsKey(`${groupId}\u0000${projectId}`),
  );
  return groupId == null || key === null ? null : mateSettingsLocation(groupId, key);
}

/** The same from a Mate's environment: `null` too while its Mate is not known. */
export function useMateSettingsHere(environmentId: EnvironmentId) {
  const at = useZeropsMate(environmentId);
  const { groupId, projectId } = at.kind === "mate" ? at.mate : {};
  return useMateSettingsLocation(groupId, projectId);
}

/**
 * Who came into the server of the Mate in a project, from its project alone: nothing while the
 * Mates are read, `null` where they do not list it to this reader.
 */
export function useMateEntriesLocation(projectId: string) {
  const tree = useAtomValue(menuTreeAtom);
  return tree.state === "loading" ? undefined : mateEntriesOf(tree.groups, projectId);
}
