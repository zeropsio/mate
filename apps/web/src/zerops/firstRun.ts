/**
 * The sidebar and Overview start the first run together when HQ confirms that the menu is empty.
 */
import { useAtomValue } from "@effect/atom-react";
import type { MenuTree } from "@t3tools/client-runtime/data";

import { useCreations } from "./creations";
import { menuTreeAtom } from "./menuRows";
import { useZeropsSession } from "./ZeropsSessionProvider";

/** Whether the organization on show is at its first run for this person, from its inputs. */
export function accountFirstRun(input: {
  readonly menu: MenuTree;
  /** A birth this tab started in the organization is on its way (a New project). */
  readonly creating: boolean;
  /** The first-run screen stands for the organization now. */
  readonly standing: boolean;
}): boolean {
  // The wizard can open Overview before HQ lists the new project. Keep only the screen that started it.
  if (input.creating) return input.standing;
  return input.menu.contents === "empty";
}

/**
 * Whether the organization on show is at its first run for this person (`accountFirstRun`);
 * `standing`: the first-run screen stands for it now.
 */
export function useAccountFirstRun(standing = false): boolean {
  const { status, organizationStatus, activeOrganization } = useZeropsSession();
  const made = useCreations();
  const menu = useAtomValue(menuTreeAtom);
  if (status !== "signed-in" || organizationStatus !== "selected" || activeOrganization === null)
    return false;
  return accountFirstRun({
    menu,
    creating: made.some((birth) => birth.organizationId === activeOrganization.id),
    standing,
  });
}
