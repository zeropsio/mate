/**
 * The application a Mate's Zerops project belongs to, and the Mate itself, ahead of HQ: as HQ's
 * navigation places it, or, until that is read, as this browser's last visit had it
 * (`zeropsMatesAtom`). HQ answers for the application asked, so a stale one shows nothing of it.
 */
import { useAtomValue } from "@effect/atom-react";

import type { ZeropsMateIdentity } from "./mateIdentities";
import { useMateRow } from "./useMateRow";
import { zeropsMatesAtom } from "./useZeropsMates";

/** The Mate of a project as the last visit had it, only while HQ has not placed that project. */
export function useMateAhead(projectId: string | undefined): ZeropsMateIdentity | undefined {
  const placed = useMateRow(projectId).mate;
  const ahead = useAtomValue(zeropsMatesAtom, (mates) =>
    placed || projectId === undefined
      ? null
      : ([...mates.values()].find((mate) => mate?.projectId === projectId) ?? null),
  );
  return ahead ?? undefined;
}

/** The project (group) a Mate's Zerops project belongs to (`mate.application`). */
export function useMateGroup(projectId: string | undefined) {
  const placed = useMateRow(projectId).application?.id;
  const ahead = useMateAhead(projectId)?.groupId;
  return { groupId: placed ?? ahead };
}
