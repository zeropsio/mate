/**
 * What a project whose app is not merged yet does next, for the *Put live* window: the steps ahead
 * (`firstMerge.logic`) and the press that moves the first of them, to the change's review, to the
 * reader's Mate, or to adding one.
 */
import { ASK_TO_ADD_MATES, useAddMateDoor } from "./addMateDoor";
import { useAppWork } from "./useAppWork";
import { projectNameInApp } from "@t3tools/client-runtime/zerops";
import { useFixMates } from "./fixMates";
import {
  appStillUnmerged,
  firstMergeOf,
  firstMergePress,
  stepsAhead,
  type StepAhead,
} from "./firstMerge.logic";
import { useAddMate } from "./newMate";
import { useProjectInventoryEntry } from "./projectsInventory";
import { useOpenReview } from "./review";
import { useAwaitsYourSignIn } from "./useAwaitsYourSignIn";
import { useNewMateGate } from "./useNewMateGates";
import { useOpenMate } from "./useOpenMate";

export interface FirstMergeDoor {
  readonly steps: ReadonlyArray<StepAhead>;
  /** None where the turn is somebody else's. */
  readonly press: { readonly label: string; readonly go: () => void } | undefined;
}

/** `held`: what the window holds of the release (`appStillUnmerged`); none where the app can go out. */
export function useFirstMerge(
  groupId: string,
  held: Omit<Parameters<typeof appStillUnmerged>[0], "first">,
): FirstMergeDoor | undefined {
  const work = useAppWork(groupId);
  const [mate] = useFixMates({ projectId: groupId, groupId });
  // A Mate of theirs that waits for its sign-in builds nothing yet, and no Mate joins before it.
  const entry = useProjectInventoryEntry(groupId);
  const awaitsYourSignIn = useAwaitsYourSignIn();
  const listed = (entry?.environments ?? []).flatMap(({ item }) =>
    item === undefined ? [] : [{ item }],
  );
  const waiting = listed.find(({ item }) => awaitsYourSignIn(item))?.item.project;
  const gate = useNewMateGate();
  const openReview = useOpenReview();
  const openMate = useOpenMate();
  const addMate = useAddMate();
  const door = useAddMateDoor()(groupId);
  if (work.answer === undefined) return undefined;
  const { checked, making } = work.answer.phases;
  const first = firstMergeOf(
    [...checked, ...making].flatMap((key) => work.rows.get(key) ?? []),
    mate !== undefined
      ? { name: mate.name, id: mate.mateProjectId }
      : waiting === undefined
        ? undefined
        : { name: projectNameInApp(waiting), id: waiting.id, signIn: true },
    door.kind === "off"
      ? door.why
      : door.kind === "none"
        ? ASK_TO_ADD_MATES
        : entry === undefined
          ? undefined
          : (gate({ group: entry.group, environments: listed }) ?? undefined),
  );
  if (!appStillUnmerged({ ...held, first })) return undefined;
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
