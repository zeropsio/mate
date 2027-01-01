/**
 * The one question of files shared to the app (`sharedFiles.ts`): which Mate gets them. The chosen
 * one opens, and its composer takes the files (`useGivenFiles`).
 */
import { useMemo, useState } from "react";

import { filesWait, giveWaitingFiles, sharedFilesWords, useSharedFiles } from "~/sharedFiles";
import { useReadOnlyMates } from "~/zerops/useMateReadOnly";
import { useMatesToGive } from "~/zerops/useMatesToGive";
import { useOpenMate } from "~/zerops/useOpenMate";

import { JumpBoxSharing } from "./JumpBox";
import { jumpIndexOfMates } from "./JumpBox.logic";
import { useMateFaceViews } from "./mateFaceLine";

export function SharedFilesBox() {
  const waiting = useSharedFiles((files) => files.waiting);
  const mates = useMatesToGive();
  const readOnlyMates = useReadOnlyMates();
  const faceOf = useMateFaceViews();
  const openMate = useOpenMate();
  const index = useMemo(
    () =>
      jumpIndexOfMates(
        mates.map(({ candidate, ...mate }) => {
          const reading =
            candidate &&
            faceOf({
              candidate,
              activity: mate.activity,
              coming: undefined,
              reviewWaits: false,
            });
          return { ...mate, face: reading?.view.face ?? "sleep", free: reading?.free === true };
        }),
      ),
    [faceOf, mates],
  );
  // Once they are given or dropped, the box fades out still saying what it asked.
  const words = waiting === null ? undefined : sharedFilesWords(waiting);
  const [sharing, setSharing] = useState(words ?? "");
  if (words !== undefined && words !== sharing) setSharing(words);
  return (
    <JumpBoxSharing
      mates={index}
      onChoose={(item) => {
        if (item.kind !== "write" || !filesWait()) return;
        const { projectId } = item.mate;
        // A Mate on its way off Zerops opens nowhere: the question stands.
        if (openMate({ projectId }) !== "going") giveWaitingFiles(projectId);
      }}
      readOnlyMates={readOnlyMates}
      sharing={sharing}
    />
  );
}
