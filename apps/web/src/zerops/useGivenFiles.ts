/**
 * Files shared to the app and chosen for a Mate (`sharedFiles.ts`), taken by the composer of its
 * main conversation, or of its first one while nobody has written in it. The files wait for the Mate
 * itself: however its conversation comes on screen, already open, by its row or after its page
 * waited for it, they land there once.
 */
import { RegistryContext } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useContext, useEffect } from "react";

import { takeGivenFiles, useSharedFiles } from "../sharedFiles";
import { readThreadShells } from "../state/entities";
import { hqMainChatsAtom } from "../state/zerops";
import { matePrimaryThread } from "./matePageOpening";
import { useKnownMate } from "./useZeropsMates";

/** `lands`: the composer has a place for files now; until then they wait. */
export function useGivenFiles(
  environmentId: EnvironmentId,
  threadId: ThreadId | null,
  lands: boolean,
  land: (files: ReadonlyArray<File>) => void,
): void {
  const registry = useContext(RegistryContext);
  const projectId = useKnownMate(environmentId)?.projectId;
  const wait = useSharedFiles(({ given }) => given.some((one) => one.projectId === projectId));
  useEffect(() => {
    if (!wait || !lands || threadId === null || projectId === undefined) return;
    const main = matePrimaryThread(
      environmentId,
      readThreadShells(),
      registry.get(hqMainChatsAtom)[projectId]?.chat,
    );
    if (main !== null && main.threadId !== threadId) return;
    // A panel over the conversation stays: what is being written in it is kept nowhere else.
    land(takeGivenFiles(projectId));
  });
}
