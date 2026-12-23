/**
 * The Mates HQ no longer lets the person open: one it let them open before and now does not, or
 * no longer lists to them. A conversation left or read ahead has no link of its own to hear a
 * refusal from, so its words leave memory on this. HQ away takes nothing: only its own next word
 * does.
 *
 * @module data/accountRuntime/takenRights
 */
import { Atom, type AtomRegistry } from "effect/reactivity";

import { mateEntryVisibility } from "../../zerops/mateAccess.ts";
import { sameValue } from "../projections/equal.ts";
import {
  shownHqMateIdentitiesAtom,
  shownHqNavigationAtom,
  shownHqPersonFactsAtom,
} from "../reads.ts";

/** The environment of each Mate the person may open, by project; null while HQ has not said. */
interface RightsFrame {
  readonly orgId: string | null;
  readonly open: Readonly<Record<string, string>> | null;
}

const shownRightsAtom = Atom.make((get): RightsFrame => {
  const { orgId, read } = get(shownHqNavigationAtom);
  if (orgId === null || read !== "read") return { orgId, open: null };
  const facts = get(shownHqPersonFactsAtom);
  const open: Record<string, string> = {};
  for (const [projectId, { environmentId }] of Object.entries(get(shownHqMateIdentitiesAtom))) {
    if (environmentId === undefined) continue;
    if (mateEntryVisibility(facts[projectId]?.entry) !== "listed") open[projectId] = environmentId;
  }
  return { orgId, open };
}).pipe(Atom.withEquality(sameValue), Atom.withLabel("account:shown-rights"));

/** Hears each Mate the person may no longer open, by its environment; the result stops hearing. */
export function followTakenRights(
  registry: AtomRegistry.AtomRegistry,
  onTaken: (environmentId: string) => void,
): () => void {
  let held: RightsFrame = { orgId: null, open: null };
  return registry.subscribe(
    shownRightsAtom,
    (frame) => {
      if (frame.open === null) return;
      const before = held.orgId === frame.orgId ? (held.open ?? {}) : {};
      held = frame;
      const open = new Set(Object.values(frame.open));
      for (const environmentId of Object.values(before))
        if (!open.has(environmentId)) onTaken(environmentId);
    },
    { immediate: true },
  );
}
