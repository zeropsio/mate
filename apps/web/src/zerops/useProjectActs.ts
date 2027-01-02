/** What the reader may do to a project now, wherever its name stands; an act not theirs is none. */
import { useAddMateDoor } from "./addMateDoor";
import { useAddMate } from "./newMate";
import { useProjectPress } from "./useHqOffers";

export function useProjectActs(groupId: string): {
  /** Opens the New Mate dialog over the view on screen. */
  readonly addMate: (() => void) | undefined;
  readonly renames: boolean;
} {
  const addMate = useAddMate();
  const adds = useAddMateDoor()(groupId).kind === "offered";
  const renames = useProjectPress(groupId, "app_rename").kind === "offered";
  return { addMate: adds ? () => addMate(groupId) : undefined, renames };
}
