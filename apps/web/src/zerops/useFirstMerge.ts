/**
 * What a project with nothing merged does next, for the *Put live* window: the steps ahead
 * (`firstMerge.logic`) and the press that moves the first of them, to the change's review, to the
 * reader's Mate, or to adding one.
 */
import { ASK_TO_ADD_MATES, useAddMateDoor } from "./addMateDoor";
import { useAppWork } from "./useAppWork";
import { useFixMates } from "./fixMates";
import { firstMergeOf, firstMergePress, stepsAhead, type StepAhead } from "./firstMerge.logic";
import { useAddMate } from "./newMate";
import { useOpenReview } from "./review";
import { useOpenMate } from "./useOpenMate";

export interface FirstMergeDoor {
  readonly steps: ReadonlyArray<StepAhead>;
  /** None where the turn is somebody else's. */
  readonly press: { readonly label: string; readonly go: () => void } | undefined;
}

export function useFirstMerge(groupId: string): FirstMergeDoor | undefined {
  const work = useAppWork(groupId);
  const [mate] = useFixMates({ projectId: groupId, groupId });
  const openReview = useOpenReview();
  const openMate = useOpenMate();
  const addMate = useAddMate();
  const door = useAddMateDoor()(groupId);
  if (work.answer === undefined) return undefined;
  const { checked, making } = work.answer.phases;
  const first = firstMergeOf(
    [...checked, ...making].flatMap((key) => work.rows.get(key) ?? []),
    mate === undefined ? undefined : { name: mate.name, id: mate.mateProjectId },
    door.kind === "off" ? door.why : door.kind === "none" ? ASK_TO_ADD_MATES : undefined,
  );
  const label = firstMergePress(first);
  const go = () => {
    switch (first.kind) {
      case "ready": {
        const queue = first.changes.map(
          ({ number }) => ({ kind: "change", groupId, number }) as const,
        );
        const [target] = queue;
        if (target !== undefined) openReview(target, queue.length > 1 ? { queue } : undefined);
        return;
      }
      case "making":
        if (first.mate !== undefined) openMate({ projectId: first.mate });
        return;
      case "nothing":
        if (first.mate === undefined) addMate(groupId);
        else openMate({ projectId: first.mate.id });
        return;
      case "waits":
        return;
    }
  };
  return {
    steps: stepsAhead(first),
    press: label === undefined ? undefined : { label, go },
  };
}
