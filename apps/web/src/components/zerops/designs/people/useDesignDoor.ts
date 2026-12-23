/**
 * The design door (`designDoor`) for one Mate, from what the client already holds: the Mate door's
 * reach, the Mate directory and the person's own Mates.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { zeropsMateAt } from "~/zerops/mateIdentities";
import { useMineMates } from "~/zerops/mateScope";
import { useMateReadOnly } from "~/zerops/useMateReadOnly";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";

import { useDesignOn } from "../panel/useDesignOn";
import { designDoor, type DesignDoor, type DoorMate } from "./designDoor";

export function useDesignDoor(environmentId: EnvironmentId | null): DesignDoor {
  const readOnly = useMateReadOnly(environmentId);
  const directory = useZeropsMateDirectory();
  const mine = useMineMates();
  return useMemo(() => {
    const at = environmentId === null ? null : zeropsMateAt(directory, environmentId);
    const mate = at?.kind === "mate" ? at.mate : null;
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
          : {
              projectId: mate.projectId,
              name: mate.name,
              groupId: mate.groupId ?? null,
              project: mate.project ?? null,
            },
      own,
    });
  }, [directory, environmentId, mine, readOnly]);
}

/**
 * Whether a press may open a design named in this Mate's conversation: Design is on and the design
 * opens somewhere (here, or in the person's own Mate). Where it opens nowhere, its name and pictures
 * stand as they are.
 */
export function useDesignOpens(environmentId: EnvironmentId | null): boolean {
  const on = useDesignOn();
  return on && useDesignDoor(environmentId).kind !== "none";
}
