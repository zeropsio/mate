/**
 * The crewmates a lead's chat offers after `@`: nobody is ever named by a handle the person has
 * to remember, so the menu finds them by handle or name.
 */
import type { Crewmate } from "@t3tools/contracts";

import type { ComposerCommandItem } from "../../chat/ComposerCommandMenu";

/**
 * The crewmates a typed `@` query names, by handle or name — what the lead's
 * chat offers after `@` (its composer's own menu).
 */
export function crewmateMenuItems(
  crewmates: ReadonlyArray<Crewmate>,
  query: string,
): ReadonlyArray<Extract<ComposerCommandItem, { type: "crewmate" }>> {
  const typed = query.toLowerCase();
  return crewmates
    .filter(
      (mate) => mate.handle.startsWith(typed) || mate.displayName.toLowerCase().startsWith(typed),
    )
    .map((mate) => ({
      id: `crewmate:${mate.handle}`,
      type: "crewmate",
      handle: mate.handle,
      tint: mate.tint,
      label: `@${mate.handle}`,
      description: mate.jobFirstLine,
    }));
}
