/**
 * Files shared to the app and chosen for a Mate (`sharedFiles.ts`), taken by the composer of its
 * main conversation, or of its first one while nobody has written in it. The files wait for the Mate
 * itself: however its conversation comes on screen, already open, by its row or after its page
 * waited for it, they land there once.
 */
import { RegistryContext } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useCallback, useContext, useEffect, useEffectEvent, useRef } from "react";

import { takeGivenFiles, useSharedFiles } from "../sharedFiles";
import { readThreadShells } from "../state/entities";
import { hqMainChatsAtom } from "../state/zerops";
import { matePrimaryThread } from "./matePageOpening";
import { useKnownMate } from "./useZeropsMates";

export function useGivenFiles(
  environmentId: EnvironmentId,
  threadId: ThreadId | null,
  land: (files: ReadonlyArray<File>) => void,
): void {
  const registry = useContext(RegistryContext);
  const projectId = useKnownMate(environmentId)?.projectId;
  const wait = useSharedFiles(({ given }) => given.some((one) => one.projectId === projectId));
  useEffect(() => {
    if (!wait || threadId === null || projectId === undefined) return;
    const main = matePrimaryThread(
      environmentId,
      readThreadShells(),
      registry.get(hqMainChatsAtom)[projectId]?.chat,
    );
    if (main !== null && main.threadId !== threadId) return;
    land(takeGivenFiles(projectId));
  });
}

/**
 * What stands open over a message folds as shared files land in it, so they are seen; written in
 * since it opened, it stays, as its words are kept nowhere else. It takes the returned `onInput`.
 */
export function useFoldsForFiles(open: boolean, fold: () => void): () => void {
  const written = useRef(false);
  const landed = useEffectEvent(() => {
    if (open && !written.current) fold();
  });
  useEffect(() => {
    written.current = false;
  }, [open]);
  useEffect(
    () =>
      useSharedFiles.subscribe((now, before) => {
        if (now.landed > before.landed) landed();
      }),
    [],
  );
  return useCallback(() => {
    written.current = true;
  }, []);
}
