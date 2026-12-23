/**
 * The design door (`designDoor`) for one Mate, from what the client already holds: the Mate door's
 * reach, the Mate directory, the person's own Mates and whose Mate it is.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { zeropsMateAt } from "~/zerops/mateIdentities";
import { useMineMates } from "~/zerops/mateScope";
import { useMateReadOnly } from "~/zerops/useMateReadOnly";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";

import { designDoor, type DesignDoor, type DoorMate } from "./designDoor";

export function useDesignDoor(environmentId: EnvironmentId | null): DesignDoor {
  const readOnly = useMateReadOnly(environmentId);
  const directory = useZeropsMateDirectory();
  const mine = useMineMates();
  const at = environmentId === null ? null : zeropsMateAt(directory, environmentId);
  const mate = at?.kind === "mate" ? at.mate : null;
  const owner = useHqProjectPerson(mate?.projectId ?? "")?.owner?.called ?? null;
  return useMemo(() => {
    const own: DoorMate[] = [];
    for (const each of directory.values()) {
      if (each?.projectId === undefined || mine?.includes(each.projectId) !== true) continue;
      own.push({ projectId: each.projectId, name: each.name, groupId: each.groupId ?? null });
    }
    return designDoor({
      operates: !readOnly,
      here:
        mate?.projectId === undefined
          ? null
          : { projectId: mate.projectId, name: mate.name, groupId: mate.groupId ?? null },
      owner,
      own,
    });
  }, [directory, mate, mine, owner, readOnly]);
}
