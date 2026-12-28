/**
 * The sidebar and Overview start the first run together when HQ confirms that the menu is empty.
 */
import { useAtomValue } from "@effect/atom-react";
import type { MenuMate, MenuTree } from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";
import { useCallback, useMemo } from "react";

import { useArchivedThreadSnapshots } from "../lib/archivedThreadsState";
import { useEnvironmentConversationsRead, useThreadShells } from "../state/entities";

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

/**
 * Whether a Mate is the first the person ever had in the organization on show: of the Mates HQ
 * lists, the one they made. No answer until HQ has listed them, and never a Chief, which HQ lists
 * apart.
 */
export function onlyMateMadeBy(
  menu: Pick<MenuTree, "state" | "groups" | "ungrouped">,
  person: string,
  projectId: string,
): boolean {
  if (menu.state !== "known") return false;
  const made = [...menu.groups.flatMap((group) => group.members), ...menu.ungrouped].filter(
    (member): member is MenuMate =>
      member.kind === "mate" && (member.placement?.mate?.madeBy ?? member.birth?.madeBy) === person,
  );
  return made.length === 1 && made[0]?.projectId === projectId;
}

/**
 * Whether a Mate is the first the person signed in made (`onlyMateMadeBy`) and nobody has written
 * to it; false until that is known. The chats a Mate lists leave out the archived ones, so its
 * archive is asked too, once everything else says it is new. `projectId`: undefined where no Mate
 * lives.
 */
export function useFirstMateUnasked(
  environmentId: EnvironmentId,
  projectId: string | undefined,
): boolean {
  const person = useZeropsSession().user?.id;
  const first = useAtomValue(
    menuTreeAtom,
    useCallback(
      (menu: MenuTree) =>
        person !== undefined && projectId !== undefined && onlyMateMadeBy(menu, person, projectId),
      [person, projectId],
    ),
  );
  const read = useEnvironmentConversationsRead(environmentId);
  const written = useThreadShells((shells) =>
    shells.some(
      (shell) => shell.environmentId === environmentId && shell.latestUserMessageAt !== null,
    ),
  );
  const unasked = first && read && !written;
  const asked = useMemo(() => (unasked ? [environmentId] : NONE), [environmentId, unasked]);
  const { snapshots } = useArchivedThreadSnapshots(asked, NONE);
  const archive = snapshots.find((entry) => entry.environmentId === environmentId);
  return unasked && archive?.snapshot.threads.length === 0;
}
const NONE: ReadonlyArray<EnvironmentId> = [];
